use std::fs;
use std::path::PathBuf;

use crate::collectors::Collector;
use crate::collectors::process::{is_numeric_pid_dir, parse_proc_status, read_cmdline};
use crate::config::FdConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_ROOT: &str = "/proc";
const FILE_NR_PATH: &str = "/proc/sys/fs/file-nr";

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FileNr {
    pub allocated: u64,
    pub unused: u64,
    pub max: u64,
    pub used: u64,
    pub usage_percent: f64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessFdInfo {
    pub pid: u32,
    pub name: String,
    pub cmdline: String,
    pub fd_count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FdScan {
    pub top_processes: Vec<ProcessFdInfo>,
    pub skipped_count: u64,
}

pub struct FdCollector {
    alarm: f64,
    resume: f64,
    top_n: usize,
    state: ThresholdStateMachine,
}

impl FdCollector {
    pub fn new(config: &FdConfig) -> Self {
        Self {
            alarm: config.alarm,
            resume: config.resume,
            top_n: normalize_top_n(config.top_n),
            state: ThresholdStateMachine::new(),
        }
    }
}

impl Collector for FdCollector {
    fn name(&self) -> &'static str {
        "fd"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let file_nr = read_file_nr()?;
        let scan = scan_process_fd_counts(self.top_n)?;
        let transition = self
            .state
            .update(file_nr.usage_percent, self.alarm, self.resume);
        Ok(vec![build_fd_event(
            file_nr,
            &scan,
            self.alarm,
            self.resume,
            transition,
        )])
    }
}

fn normalize_top_n(top_n: u64) -> usize {
    match usize::try_from(top_n) {
        Ok(value) if value > 0 => value,
        _ => 1,
    }
}

fn read_file_nr() -> Result<FileNr> {
    let content = fs::read_to_string(FILE_NR_PATH)?;
    parse_file_nr(&content)
}

pub fn parse_file_nr(input: &str) -> Result<FileNr> {
    let values = input
        .split_whitespace()
        .map(|part| {
            part.parse::<u64>().map_err(|err| {
                MonitorError::CollectorError(format!("invalid file-nr field '{part}': {err}"))
            })
        })
        .collect::<Result<Vec<_>>>()?;

    if values.len() < 3 {
        return Err(MonitorError::CollectorError(
            "file-nr must contain allocated unused max".to_string(),
        ));
    }

    let allocated = values[0];
    let unused = values[1];
    let max = values[2];
    let used = if allocated >= unused {
        allocated - unused
    } else {
        allocated
    };
    let usage_percent = if max > 0 {
        used as f64 / max as f64 * 100.0
    } else {
        0.0
    };

    Ok(FileNr {
        allocated,
        unused,
        max,
        used,
        usage_percent,
    })
}

pub fn scan_process_fd_counts(top_n: usize) -> Result<FdScan> {
    let mut fd_counts = Vec::new();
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
        let fd_dir = entry.path().join("fd");
        let fd_count = match count_fd_entries(fd_dir) {
            Ok(count) => count,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        let process_name = read_process_name(pid);
        fd_counts.push(ProcessFdInfo {
            pid,
            name: process_name,
            cmdline: read_cmdline(pid),
            fd_count,
        });
    }

    Ok(FdScan {
        top_processes: top_fd_processes(&fd_counts, top_n),
        skipped_count,
    })
}

fn count_fd_entries(path: PathBuf) -> Result<u64> {
    let entries = fs::read_dir(path)?;
    let mut count = 0u64;
    for entry in entries {
        if entry.is_ok() {
            count = count.saturating_add(1);
        }
    }
    Ok(count)
}

fn read_process_name(pid: u32) -> String {
    let path = PathBuf::from(PROC_ROOT)
        .join(pid.to_string())
        .join("status");
    match fs::read_to_string(path)
        .ok()
        .and_then(|status| parse_proc_status(&status).ok())
    {
        Some(status) => status.name,
        None => "unknown".to_string(),
    }
}

pub fn top_fd_processes(processes: &[ProcessFdInfo], top_n: usize) -> Vec<ProcessFdInfo> {
    let mut top = processes.to_vec();
    top.sort_by(|left, right| {
        right
            .fd_count
            .cmp(&left.fd_count)
            .then_with(|| left.pid.cmp(&right.pid))
    });
    top.truncate(top_n);
    top
}

fn build_fd_event(
    file_nr: FileNr,
    scan: &FdScan,
    alarm: f64,
    resume: f64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("fd_usage_high", Severity::Warning),
        ThresholdTransition::Recovery => ("fd_usage_recovered", Severity::Info),
        ThresholdTransition::None => ("fd_usage", Severity::Info),
    };
    let mut evidence = vec![
        "/proc/sys/fs/file-nr sampled".to_string(),
        format!("skipped pid count: {}", scan.skipped_count),
        format!("alarm threshold: {alarm:.2}%"),
        format!("resume threshold: {resume:.2}%"),
    ];
    evidence.extend(
        scan.top_processes
            .iter()
            .map(|process| format!("top fd process: {}", describe_fd_process(process))),
    );

    SystemEvent {
        id: format!("fd-{event_type}-{timestamp}"),
        source: "fd".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!(
            "System FD usage is {:.2}% ({}/{})",
            file_nr.usage_percent, file_nr.used, file_nr.max
        ),
        metrics: vec![
            MetricSnapshot::new("fd.used", file_nr.used as f64, "count", timestamp),
            MetricSnapshot::new("fd.allocated", file_nr.allocated as f64, "count", timestamp),
            MetricSnapshot::new("fd.unused", file_nr.unused as f64, "count", timestamp),
            MetricSnapshot::new("fd.max", file_nr.max as f64, "count", timestamp),
            MetricSnapshot::new("fd.usage", file_nr.usage_percent, "%", timestamp),
            MetricSnapshot::new(
                "process.skipped",
                scan.skipped_count as f64,
                "count",
                timestamp,
            ),
        ],
        evidence,
        timestamp,
    }
}

pub fn describe_fd_process(process: &ProcessFdInfo) -> String {
    let cmd = if process.cmdline.is_empty() {
        "<empty>".to_string()
    } else {
        process.cmdline.clone()
    };
    format!(
        "pid={} name={} fd_count={} cmd={}",
        process.pid, process.name, process.fd_count, cmd
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fd_info(pid: u32, fd_count: u64) -> ProcessFdInfo {
        ProcessFdInfo {
            pid,
            name: format!("proc-{pid}"),
            cmdline: format!("cmd-{pid}"),
            fd_count,
        }
    }

    #[test]
    fn parses_file_nr() {
        let parsed = parse_file_nr("1000 100 10000\n").expect("parse file-nr");
        assert_eq!(parsed.allocated, 1000);
        assert_eq!(parsed.unused, 100);
        assert_eq!(parsed.max, 10_000);
        assert_eq!(parsed.used, 900);
        assert!((parsed.usage_percent - 9.0).abs() < 0.001);
    }

    #[test]
    fn file_nr_with_zero_max_does_not_panic() {
        let parsed = parse_file_nr("1000 100 0\n").expect("parse file-nr");
        assert_eq!(parsed.used, 900);
        assert_eq!(parsed.usage_percent, 0.0);
    }

    #[test]
    fn rejects_invalid_file_nr() {
        assert!(parse_file_nr("1000 100\n").is_err());
        assert!(parse_file_nr("1000 x 10000\n").is_err());
    }

    #[test]
    fn sorts_top_fd_processes() {
        let processes = vec![fd_info(1, 3), fd_info(2, 9), fd_info(3, 5)];
        let top = top_fd_processes(&processes, 2);
        assert_eq!(top.len(), 2);
        assert_eq!(top[0].pid, 2);
        assert_eq!(top[1].pid, 3);
    }
}
