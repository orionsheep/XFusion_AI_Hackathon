use std::fs;

use crate::collectors::Collector;
use crate::collectors::process::{is_numeric_pid_dir, read_cmdline};
use crate::config::ZombieConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_ROOT: &str = "/proc";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ZombieInfo {
    pub pid: u32,
    pub ppid: Option<u32>,
    pub name: String,
    pub cmdline: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedZombieStatus {
    pub name: String,
    pub ppid: Option<u32>,
    pub is_zombie: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ZombieScan {
    pub zombies: Vec<ZombieInfo>,
    pub skipped_count: u64,
}

pub struct ZombieCollector {
    alarm: u64,
    resume: u64,
    top_n: usize,
    state: ThresholdStateMachine,
}

impl ZombieCollector {
    pub fn new(config: &ZombieConfig) -> Self {
        Self {
            alarm: config.alarm,
            resume: config.resume,
            top_n: normalize_top_n(config.top_n),
            state: ThresholdStateMachine::new(),
        }
    }
}

impl Collector for ZombieCollector {
    fn name(&self) -> &'static str {
        "zombie"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let scan = scan_zombies(self.top_n)?;
        let zombie_count = scan.zombies.len() as u64;
        let mut events = vec![build_zombie_summary_event(
            zombie_count,
            &scan,
            self.alarm,
            self.resume,
        )];
        let transition =
            self.state
                .update(zombie_count as f64, self.alarm as f64, self.resume as f64);
        if transition != ThresholdTransition::None {
            events.push(build_zombie_transition_event(
                zombie_count,
                &scan,
                self.alarm,
                self.resume,
                transition,
            ));
        }
        Ok(events)
    }
}

fn normalize_top_n(top_n: u64) -> usize {
    match usize::try_from(top_n) {
        Ok(value) if value > 0 => value,
        _ => 1,
    }
}

pub fn parse_zombie_status(input: &str) -> Result<ParsedZombieStatus> {
    let mut name = "unknown".to_string();
    let mut ppid = None;
    let mut state = None;

    for line in input.lines() {
        if let Some(value) = line.strip_prefix("Name:") {
            let value = value.trim();
            if !value.is_empty() {
                name = value.to_string();
            }
        } else if let Some(value) = line.strip_prefix("State:") {
            let value = value.trim();
            if !value.is_empty() {
                state = Some(value.to_string());
            }
        } else if let Some(value) = line.strip_prefix("PPid:") {
            let raw = value.trim();
            if !raw.is_empty() {
                ppid = Some(raw.parse::<u32>().map_err(|err| {
                    MonitorError::CollectorError(format!("invalid PPid value '{raw}': {err}"))
                })?);
            }
        }
    }

    Ok(ParsedZombieStatus {
        name,
        ppid,
        is_zombie: match state.as_deref() {
            Some(value) => value.starts_with('Z'),
            None => false,
        },
    })
}

pub fn scan_zombies(top_n: usize) -> Result<ZombieScan> {
    let mut zombies = Vec::new();
    let mut skipped_count = 0u64;
    let entries = fs::read_dir(PROC_ROOT)?;

    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_numeric_pid_dir(&name) {
            continue;
        }
        let pid = match name.parse::<u32>() {
            Ok(pid) => pid,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        let status = match fs::read_to_string(entry.path().join("status")) {
            Ok(status) => status,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        let parsed = match parse_zombie_status(&status) {
            Ok(parsed) => parsed,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        if parsed.is_zombie {
            zombies.push(ZombieInfo {
                pid,
                ppid: parsed.ppid,
                name: parsed.name,
                cmdline: read_cmdline(pid),
            });
        }
    }

    zombies.sort_by(|left, right| left.pid.cmp(&right.pid));
    zombies.truncate(top_n);
    Ok(ZombieScan {
        zombies,
        skipped_count,
    })
}

pub fn top_zombies(zombies: &[ZombieInfo], top_n: usize) -> Vec<ZombieInfo> {
    let mut top = zombies.to_vec();
    top.sort_by(|left, right| left.pid.cmp(&right.pid));
    top.truncate(top_n);
    top
}

fn build_zombie_summary_event(
    zombie_count: u64,
    scan: &ZombieScan,
    alarm: u64,
    resume: u64,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("zombie-zombie_process_summary-{timestamp}"),
        source: "zombie".to_string(),
        event_type: "zombie_process_summary".to_string(),
        severity: Severity::Info,
        message: format!("Zombie process count is {zombie_count}"),
        metrics: zombie_metrics(zombie_count, scan.skipped_count, timestamp),
        evidence: zombie_evidence(scan, alarm, resume),
        timestamp,
    }
}

fn build_zombie_transition_event(
    zombie_count: u64,
    scan: &ZombieScan,
    alarm: u64,
    resume: u64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("zombie_process_high", Severity::Warning),
        ThresholdTransition::Recovery => ("zombie_process_recovered", Severity::Info),
        ThresholdTransition::None => ("zombie_process_summary", Severity::Info),
    };
    SystemEvent {
        id: format!("zombie-{event_type}-{timestamp}"),
        source: "zombie".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!("Zombie process count is {zombie_count}"),
        metrics: zombie_metrics(zombie_count, scan.skipped_count, timestamp),
        evidence: zombie_evidence(scan, alarm, resume),
        timestamp,
    }
}

fn zombie_metrics(zombie_count: u64, skipped_count: u64, timestamp: u64) -> Vec<MetricSnapshot> {
    vec![
        MetricSnapshot::new("zombie.count", zombie_count as f64, "count", timestamp),
        MetricSnapshot::new("process.skipped", skipped_count as f64, "count", timestamp),
    ]
}

fn zombie_evidence(scan: &ZombieScan, alarm: u64, resume: u64) -> Vec<String> {
    let mut evidence = vec![
        "/proc scanned for zombie processes".to_string(),
        format!("skipped pid count: {}", scan.skipped_count),
        format!("alarm threshold: {alarm}"),
        format!("resume threshold: {resume}"),
    ];
    evidence.extend(
        scan.zombies
            .iter()
            .map(|zombie| format!("zombie process: {}", describe_zombie(zombie))),
    );
    evidence
}

pub fn describe_zombie(zombie: &ZombieInfo) -> String {
    let cmd = if zombie.cmdline.is_empty() {
        "<empty>".to_string()
    } else {
        zombie.cmdline.clone()
    };
    match zombie.ppid {
        Some(ppid) => format!(
            "pid={} ppid={} name={} cmd={}",
            zombie.pid, ppid, zombie.name, cmd
        ),
        None => format!(
            "pid={} ppid=<unknown> name={} cmd={}",
            zombie.pid, zombie.name, cmd
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collectors::process::cmdline_bytes_to_string;

    fn zombie(pid: u32) -> ZombieInfo {
        ZombieInfo {
            pid,
            ppid: Some(1),
            name: format!("zombie-{pid}"),
            cmdline: String::new(),
        }
    }

    #[test]
    fn parses_zombie_status() {
        let parsed =
            parse_zombie_status("Name:\tz\nState:\tZ (zombie)\nPPid:\t42\n").expect("parse");
        assert_eq!(parsed.name, "z");
        assert_eq!(parsed.ppid, Some(42));
        assert!(parsed.is_zombie);
    }

    #[test]
    fn sleeping_status_is_not_zombie() {
        let parsed =
            parse_zombie_status("Name:\ts\nState:\tS (sleeping)\nPPid:\t1\n").expect("parse");
        assert_eq!(parsed.name, "s");
        assert_eq!(parsed.ppid, Some(1));
        assert!(!parsed.is_zombie);
    }

    #[test]
    fn rejects_invalid_zombie_ppid() {
        assert!(parse_zombie_status("PPid:\tabc\n").is_err());
    }

    #[test]
    fn sorts_and_limits_zombies() {
        let zombies = vec![zombie(3), zombie(1), zombie(2)];
        let top = top_zombies(&zombies, 2);
        assert_eq!(top.len(), 2);
        assert_eq!(top[0].pid, 1);
        assert_eq!(top[1].pid, 2);
    }

    #[test]
    fn converts_empty_zombie_cmdline() {
        assert_eq!(cmdline_bytes_to_string(b""), "");
    }
}
