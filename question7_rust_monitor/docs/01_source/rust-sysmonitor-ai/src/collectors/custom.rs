use std::collections::{BTreeMap, HashMap};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use crate::collectors::Collector;
use crate::config::{CustomConfig, CustomItemConfig};
use crate::error::Result;
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const OUTPUT_SNIPPET_LIMIT: usize = 2_048;

#[derive(Debug, Clone, PartialEq)]
pub struct CustomRunResult {
    pub exit_code: Option<i32>,
    pub duration_ms: u128,
    pub timed_out: bool,
    pub stdout: String,
    pub stderr: String,
    pub spawn_error: Option<String>,
}

pub struct CustomCollector {
    items: Vec<CustomItemConfig>,
    states: HashMap<String, ThresholdStateMachine>,
}

impl CustomCollector {
    pub fn new(config: &CustomConfig) -> Self {
        let items = config
            .items
            .iter()
            .filter(|item| item.enabled)
            .cloned()
            .collect::<Vec<_>>();
        let states = items
            .iter()
            .map(|item| (item.name.clone(), ThresholdStateMachine::new()))
            .collect();
        Self { items, states }
    }
}

impl Collector for CustomCollector {
    fn name(&self) -> &'static str {
        "custom"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        if self.items.is_empty() {
            return Ok(vec![custom_no_items_event()]);
        }

        let mut events = Vec::new();
        for item in &self.items {
            let result = run_custom_item(item);
            let success = custom_run_is_success(item, &result);
            let transition = self.states.entry(item.name.clone()).or_default().update(
                if success { 0.0 } else { 1.0 },
                1.0,
                0.0,
            );
            events.push(build_custom_event(item, &result, success, transition));
        }
        Ok(events)
    }
}

pub fn run_custom_item(item: &CustomItemConfig) -> CustomRunResult {
    let started = Instant::now();
    let timeout = Duration::from_secs(item.timeout_secs);
    let mut child = match Command::new(&item.command)
        .args(&item.args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(err) => {
            return CustomRunResult {
                exit_code: None,
                duration_ms: started.elapsed().as_millis(),
                timed_out: false,
                stdout: String::new(),
                stderr: String::new(),
                spawn_error: Some(err.to_string()),
            };
        }
    };

    loop {
        match child.try_wait() {
            Ok(Some(_status)) => {
                return collect_child_output(child, started, false);
            }
            Ok(None) if started.elapsed() >= timeout => {
                let _kill_result = child.kill();
                return collect_child_output(child, started, true);
            }
            Ok(None) => thread::sleep(Duration::from_millis(10)),
            Err(err) => {
                return CustomRunResult {
                    exit_code: None,
                    duration_ms: started.elapsed().as_millis(),
                    timed_out: false,
                    stdout: String::new(),
                    stderr: String::new(),
                    spawn_error: Some(err.to_string()),
                };
            }
        }
    }
}

fn collect_child_output(
    child: std::process::Child,
    started: Instant,
    timed_out: bool,
) -> CustomRunResult {
    match child.wait_with_output() {
        Ok(output) => CustomRunResult {
            exit_code: output.status.code(),
            duration_ms: started.elapsed().as_millis(),
            timed_out,
            stdout: truncate_snippet(&output.stdout),
            stderr: truncate_snippet(&output.stderr),
            spawn_error: None,
        },
        Err(err) => CustomRunResult {
            exit_code: None,
            duration_ms: started.elapsed().as_millis(),
            timed_out,
            stdout: String::new(),
            stderr: String::new(),
            spawn_error: Some(err.to_string()),
        },
    }
}

fn custom_run_is_success(item: &CustomItemConfig, result: &CustomRunResult) -> bool {
    !result.timed_out
        && result.spawn_error.is_none()
        && result.exit_code == Some(item.expected_exit_code)
}

fn build_custom_event(
    item: &CustomItemConfig,
    result: &CustomRunResult,
    success: bool,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Recovery => ("custom_monitor_recovered", Severity::Info),
        _ if result.timed_out => ("custom_monitor_timeout", Severity::Warning),
        _ if success => ("custom_monitor_ok", Severity::Info),
        _ => ("custom_monitor_failed", Severity::Warning),
    };
    let actual_exit_code = match result.exit_code {
        Some(code) => code,
        None => -1,
    };
    let timeout_value = if result.timed_out { 1.0 } else { 0.0 };
    let mut evidence = vec![
        format!("command={}", item.command),
        format!("args={}", item.args.join(" ")),
        format!("expected_exit_code={}", item.expected_exit_code),
        format!("actual_exit_code={actual_exit_code}"),
        format!("stdout={}", result.stdout),
        format!("stderr={}", result.stderr),
    ];
    if let Some(spawn_error) = &result.spawn_error {
        evidence.push(format!("spawn_error={spawn_error}"));
    }

    SystemEvent {
        id: format!("custom-{event_type}-{}-{timestamp}", item.name),
        source: "custom".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!(
            "Custom monitor {} completed with exit code {}",
            item.name, actual_exit_code
        ),
        metrics: vec![
            metric_with_item(
                "custom.exit_code",
                actual_exit_code as f64,
                "code",
                timestamp,
                &item.name,
            ),
            metric_with_item(
                "custom.duration_ms",
                result.duration_ms as f64,
                "ms",
                timestamp,
                &item.name,
            ),
            metric_with_item(
                "custom.timeout",
                timeout_value,
                "bool",
                timestamp,
                &item.name,
            ),
        ],
        evidence,
        timestamp,
    }
}

fn custom_no_items_event() -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("custom-no_items-{timestamp}"),
        source: "custom".to_string(),
        event_type: "custom_monitor_ok".to_string(),
        severity: Severity::Info,
        message: "No enabled custom monitor items are configured".to_string(),
        metrics: Vec::new(),
        evidence: vec!["custom.items is empty".to_string()],
        timestamp,
    }
}

fn metric_with_item(
    name: &str,
    value: f64,
    unit: &str,
    timestamp: u64,
    item: &str,
) -> MetricSnapshot {
    let mut labels = BTreeMap::new();
    labels.insert("item".to_string(), item.to_string());
    MetricSnapshot {
        name: name.to_string(),
        value,
        unit: unit.to_string(),
        labels,
        timestamp,
    }
}

fn truncate_snippet(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let mut snippet = text.chars().take(OUTPUT_SNIPPET_LIMIT).collect::<String>();
    if text.chars().count() > OUTPUT_SNIPPET_LIMIT {
        snippet.push_str("...<truncated>");
    }
    snippet
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(command: &str) -> CustomItemConfig {
        CustomItemConfig {
            name: "demo".to_string(),
            enabled: true,
            command: command.to_string(),
            args: Vec::new(),
            timeout_secs: 5,
            expected_exit_code: 0,
        }
    }

    #[test]
    fn true_command_returns_ok() {
        let config = CustomConfig {
            enabled: true,
            period_secs: 30,
            items: vec![item("/bin/true")],
        };
        let mut collector = CustomCollector::new(&config);
        let events = collector.collect().expect("collect custom events");
        assert_eq!(events[0].event_type, "custom_monitor_ok");
    }

    #[test]
    fn false_command_returns_failed() {
        let config = CustomConfig {
            enabled: true,
            period_secs: 30,
            items: vec![item("/bin/false")],
        };
        let mut collector = CustomCollector::new(&config);
        let events = collector.collect().expect("collect custom events");
        assert_eq!(events[0].event_type, "custom_monitor_failed");
    }

    #[test]
    fn truncates_stdout_and_stderr_snippets() {
        let bytes = vec![b'a'; OUTPUT_SNIPPET_LIMIT + 10];
        let snippet = truncate_snippet(&bytes);
        assert!(snippet.len() > OUTPUT_SNIPPET_LIMIT);
        assert!(snippet.ends_with("...<truncated>"));
    }
}
