use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::PathBuf;

use crate::collectors::Collector;
use crate::config::{ProcessConfig, ProcessWatchConfig};
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_ROOT: &str = "/proc";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcInfo {
    pub pid: u32,
    pub ppid: Option<u32>,
    pub name: String,
    pub state: Option<String>,
    pub threads: u64,
    pub cmdline: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedProcStatus {
    pub name: String,
    pub state: Option<String>,
    pub ppid: Option<u32>,
    pub threads: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessScan {
    pub processes: Vec<ProcInfo>,
    pub skipped_count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessStats {
    pub process_count: u64,
    pub thread_count: u64,
    pub top_threads: Vec<ProcInfo>,
}

pub struct ProcessCollector {
    config: ProcessConfig,
    process_count_state: ThresholdStateMachine,
    thread_count_state: ThresholdStateMachine,
    watch_states: HashMap<String, ThresholdStateMachine>,
}

impl ProcessCollector {
    pub fn new(config: &ProcessConfig) -> Self {
        let watch_states = config
            .watch
            .iter()
            .map(|watch| (watch.name.clone(), ThresholdStateMachine::new()))
            .collect();
        Self {
            config: config.clone(),
            process_count_state: ThresholdStateMachine::new(),
            thread_count_state: ThresholdStateMachine::new(),
            watch_states,
        }
    }
}

impl Collector for ProcessCollector {
    fn name(&self) -> &'static str {
        "process"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let scan = scan_processes()?;
        let top_n = normalize_top_n(self.config.top_n);
        let stats = calculate_process_stats(&scan.processes, top_n);
        let mut events = vec![build_process_summary_event(
            &stats,
            scan.skipped_count,
            &self.config,
        )];

        let process_transition = self.process_count_state.update(
            stats.process_count as f64,
            self.config.process_count_alarm as f64,
            self.config.process_count_resume as f64,
        );
        if process_transition != ThresholdTransition::None {
            events.push(build_count_transition_event(
                "process_count",
                "process.count",
                stats.process_count,
                self.config.process_count_alarm,
                self.config.process_count_resume,
                process_transition,
            ));
        }

        let thread_transition = self.thread_count_state.update(
            stats.thread_count as f64,
            self.config.thread_count_alarm as f64,
            self.config.thread_count_resume as f64,
        );
        if thread_transition != ThresholdTransition::None {
            events.push(build_count_transition_event(
                "thread_count",
                "thread.count",
                stats.thread_count,
                self.config.thread_count_alarm,
                self.config.thread_count_resume,
                thread_transition,
            ));
        }

        for watch in &self.config.watch {
            if !watch.enabled {
                continue;
            }
            let matched = process_watch_matches(&scan.processes, watch);
            let transition = self
                .watch_states
                .entry(watch.name.clone())
                .or_default()
                .update(if matched { 0.0 } else { 1.0 }, 1.0, 0.0);
            match transition {
                ThresholdTransition::Alarm => {
                    events.push(build_process_watch_down_event(watch));
                }
                ThresholdTransition::Recovery => {
                    events.push(build_process_watch_recovered_event(watch));
                }
                ThresholdTransition::None => {}
            }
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

pub fn is_numeric_pid_dir(name: &str) -> bool {
    !name.is_empty() && name.chars().all(|ch| ch.is_ascii_digit())
}

pub fn parse_proc_status(input: &str) -> Result<ParsedProcStatus> {
    let mut name = "unknown".to_string();
    let mut state = None;
    let mut ppid = None;
    let mut threads = 1u64;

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
                ppid = Some(parse_status_u32("PPid", raw)?);
            }
        } else if let Some(value) = line.strip_prefix("Threads:") {
            let raw = value.trim();
            if !raw.is_empty() {
                threads = parse_status_u64("Threads", raw)?;
            }
        }
    }

    Ok(ParsedProcStatus {
        name,
        state,
        ppid,
        threads,
    })
}

fn parse_status_u32(name: &str, raw: &str) -> Result<u32> {
    raw.parse::<u32>()
        .map_err(|err| MonitorError::CollectorError(format!("invalid {name} value '{raw}': {err}")))
}

fn parse_status_u64(name: &str, raw: &str) -> Result<u64> {
    raw.parse::<u64>()
        .map_err(|err| MonitorError::CollectorError(format!("invalid {name} value '{raw}': {err}")))
}

pub fn cmdline_bytes_to_string(bytes: &[u8]) -> String {
    bytes
        .split(|byte| *byte == 0)
        .filter(|part| !part.is_empty())
        .map(|part| String::from_utf8_lossy(part).into_owned())
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn read_cmdline(pid: u32) -> String {
    let path = PathBuf::from(PROC_ROOT)
        .join(pid.to_string())
        .join("cmdline");
    match fs::read(path) {
        Ok(bytes) => cmdline_bytes_to_string(&bytes),
        Err(_) => String::new(),
    }
}

pub fn scan_processes() -> Result<ProcessScan> {
    let mut processes = Vec::new();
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

        let status_path = entry.path().join("status");
        let status = match fs::read_to_string(status_path) {
            Ok(status) => status,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        let parsed = match parse_proc_status(&status) {
            Ok(parsed) => parsed,
            Err(_) => {
                skipped_count = skipped_count.saturating_add(1);
                continue;
            }
        };
        processes.push(ProcInfo {
            pid,
            ppid: parsed.ppid,
            name: parsed.name,
            state: parsed.state,
            threads: parsed.threads,
            cmdline: read_cmdline(pid),
        });
    }

    Ok(ProcessScan {
        processes,
        skipped_count,
    })
}

pub fn calculate_process_stats(processes: &[ProcInfo], top_n: usize) -> ProcessStats {
    let mut top_threads = processes.to_vec();
    top_threads.sort_by(|left, right| {
        right
            .threads
            .cmp(&left.threads)
            .then_with(|| left.pid.cmp(&right.pid))
    });
    top_threads.truncate(top_n);

    ProcessStats {
        process_count: processes.len() as u64,
        thread_count: processes
            .iter()
            .map(|process| process.threads)
            .fold(0u64, u64::saturating_add),
        top_threads,
    }
}

pub fn process_watch_matches(processes: &[ProcInfo], watch: &ProcessWatchConfig) -> bool {
    processes
        .iter()
        .any(|process| process.cmdline.contains(&watch.match_cmdline))
}

fn build_process_summary_event(
    stats: &ProcessStats,
    skipped_count: u64,
    config: &ProcessConfig,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let mut evidence = vec![
        "/proc scanned".to_string(),
        format!("skipped pid count: {skipped_count}"),
        format!(
            "process alarm/resume threshold: {}/{}",
            config.process_count_alarm, config.process_count_resume
        ),
        format!(
            "thread alarm/resume threshold: {}/{}",
            config.thread_count_alarm, config.thread_count_resume
        ),
    ];
    evidence.extend(
        stats
            .top_threads
            .iter()
            .map(|process| format!("top thread process: {}", describe_process(process))),
    );

    SystemEvent {
        id: format!("process-process_summary-{timestamp}"),
        source: "process".to_string(),
        event_type: "process_summary".to_string(),
        severity: Severity::Info,
        message: format!(
            "Process count is {} and thread count is {}",
            stats.process_count, stats.thread_count
        ),
        metrics: vec![
            MetricSnapshot::new(
                "process.count",
                stats.process_count as f64,
                "count",
                timestamp,
            ),
            MetricSnapshot::new(
                "thread.count",
                stats.thread_count as f64,
                "count",
                timestamp,
            ),
            MetricSnapshot::new("process.skipped", skipped_count as f64, "count", timestamp),
        ],
        evidence,
        timestamp,
    }
}

fn build_count_transition_event(
    source_label: &str,
    metric_name: &str,
    count: u64,
    alarm: u64,
    resume: u64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity, label) = match (source_label, transition) {
        ("process_count", ThresholdTransition::Alarm) => {
            ("process_count_high", Severity::Warning, "Process count")
        }
        ("process_count", ThresholdTransition::Recovery) => {
            ("process_count_recovered", Severity::Info, "Process count")
        }
        ("thread_count", ThresholdTransition::Alarm) => {
            ("thread_count_high", Severity::Warning, "Thread count")
        }
        ("thread_count", ThresholdTransition::Recovery) => {
            ("thread_count_recovered", Severity::Info, "Thread count")
        }
        _ => ("process_count", Severity::Info, "Process count"),
    };

    SystemEvent {
        id: format!("process-{event_type}-{timestamp}"),
        source: "process".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!("{label} is {count}"),
        metrics: vec![MetricSnapshot::new(
            metric_name,
            count as f64,
            "count",
            timestamp,
        )],
        evidence: vec![
            "/proc scanned".to_string(),
            format!("alarm threshold: {alarm}"),
            format!("resume threshold: {resume}"),
        ],
        timestamp,
    }
}

fn build_process_watch_down_event(watch: &ProcessWatchConfig) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let severity = severity_from_config(&watch.severity);
    SystemEvent {
        id: format!("process-watch_down-{}-{timestamp}", watch.name),
        source: "process".to_string(),
        event_type: "process_watch_down".to_string(),
        severity,
        message: format!("Watched process {} is down", watch.name),
        metrics: vec![metric_with_watch(
            "process.watch.matched",
            0.0,
            "count",
            timestamp,
            &watch.name,
        )],
        evidence: process_watch_evidence(watch, "no matching process found"),
        timestamp,
    }
}

fn build_process_watch_recovered_event(watch: &ProcessWatchConfig) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("process-watch_recovered-{}-{timestamp}", watch.name),
        source: "process".to_string(),
        event_type: "process_watch_recovered".to_string(),
        severity: Severity::Info,
        message: format!("Watched process {} recovered", watch.name),
        metrics: vec![metric_with_watch(
            "process.watch.matched",
            1.0,
            "count",
            timestamp,
            &watch.name,
        )],
        evidence: process_watch_evidence(watch, "matching process found"),
        timestamp,
    }
}

fn process_watch_evidence(watch: &ProcessWatchConfig, status: &str) -> Vec<String> {
    let mut evidence = vec![
        format!("watch name: {}", watch.name),
        format!("match_cmdline: {}", watch.match_cmdline),
        status.to_string(),
    ];
    if !watch.service.trim().is_empty() {
        evidence.push(format!("service: {}", watch.service));
    }
    evidence
}

fn severity_from_config(value: &str) -> Severity {
    match value.trim().to_ascii_lowercase().as_str() {
        "critical" => Severity::Critical,
        "info" => Severity::Info,
        _ => Severity::Warning,
    }
}

fn metric_with_watch(
    name: &str,
    value: f64,
    unit: &str,
    timestamp: u64,
    watch_name: &str,
) -> MetricSnapshot {
    let mut labels = BTreeMap::new();
    labels.insert("watch".to_string(), watch_name.to_string());
    MetricSnapshot {
        name: name.to_string(),
        value,
        unit: unit.to_string(),
        labels,
        timestamp,
    }
}

pub fn describe_process(process: &ProcInfo) -> String {
    let cmd = if process.cmdline.is_empty() {
        "<empty>".to_string()
    } else {
        process.cmdline.clone()
    };
    format!(
        "pid={} name={} threads={} cmd={}",
        process.pid, process.name, process.threads, cmd
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn proc_info(pid: u32, threads: u64, cmdline: &str) -> ProcInfo {
        ProcInfo {
            pid,
            ppid: Some(1),
            name: format!("proc-{pid}"),
            state: Some("S (sleeping)".to_string()),
            threads,
            cmdline: cmdline.to_string(),
        }
    }

    #[test]
    fn detects_numeric_pid_dirs() {
        assert!(is_numeric_pid_dir("123"));
        assert!(!is_numeric_pid_dir("abc"));
        assert!(!is_numeric_pid_dir("12x"));
        assert!(!is_numeric_pid_dir(""));
    }

    #[test]
    fn parses_proc_status() {
        let parsed =
            parse_proc_status("Name:\tpython\nState:\tS (sleeping)\nPPid:\t1\nThreads:\t7\n")
                .expect("parse status");
        assert_eq!(parsed.name, "python");
        assert_eq!(parsed.state, Some("S (sleeping)".to_string()));
        assert_eq!(parsed.ppid, Some(1));
        assert_eq!(parsed.threads, 7);
    }

    #[test]
    fn parse_proc_status_defaults_missing_threads_and_name() {
        let parsed = parse_proc_status("State:\tR (running)\n").expect("parse status");
        assert_eq!(parsed.name, "unknown");
        assert_eq!(parsed.threads, 1);
        assert_eq!(parsed.state, Some("R (running)".to_string()));
    }

    #[test]
    fn parse_proc_status_rejects_invalid_numeric_fields() {
        assert!(parse_proc_status("PPid:\tabc\n").is_err());
        assert!(parse_proc_status("Threads:\tabc\n").is_err());
    }

    #[test]
    fn converts_cmdline_nul_bytes_to_spaces() {
        assert_eq!(
            cmdline_bytes_to_string(b"/bin/demo\0--flag\0value\0"),
            "/bin/demo --flag value"
        );
        assert_eq!(cmdline_bytes_to_string(b""), "");
    }

    #[test]
    fn calculates_process_and_thread_stats() {
        let processes = vec![
            proc_info(1, 3, "a"),
            proc_info(2, 12, "b"),
            proc_info(3, 5, "c"),
        ];
        let stats = calculate_process_stats(&processes, 2);
        assert_eq!(stats.process_count, 3);
        assert_eq!(stats.thread_count, 20);
        assert_eq!(stats.top_threads.len(), 2);
        assert_eq!(stats.top_threads[0].pid, 2);
        assert_eq!(stats.top_threads[1].pid, 3);
    }

    #[test]
    fn evaluates_process_watch() {
        let processes = vec![proc_info(1, 1, "/bin/sh demo-worker.sh")];
        let watch = ProcessWatchConfig {
            enabled: true,
            name: "demo-worker".to_string(),
            match_cmdline: "demo-worker.sh".to_string(),
            service: String::new(),
            severity: "Critical".to_string(),
        };
        assert!(process_watch_matches(&processes, &watch));

        let missing_watch = ProcessWatchConfig {
            match_cmdline: "missing".to_string(),
            ..watch
        };
        assert!(!process_watch_matches(&processes, &missing_watch));
    }
}
