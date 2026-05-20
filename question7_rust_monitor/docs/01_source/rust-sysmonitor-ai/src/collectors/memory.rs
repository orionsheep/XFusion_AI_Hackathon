use std::collections::VecDeque;
use std::fs;

use crate::collectors::Collector;
use crate::config::MemoryConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_MEMINFO: &str = "/proc/meminfo";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MemInfo {
    pub mem_total_kb: u64,
    pub mem_available_kb: u64,
    pub swap_total_kb: u64,
    pub swap_free_kb: u64,
}

pub struct MemoryCollector {
    alarm: f64,
    resume: f64,
    window: usize,
    samples: VecDeque<f64>,
    state: ThresholdStateMachine,
}

impl MemoryCollector {
    pub fn new(config: &MemoryConfig) -> Self {
        Self {
            alarm: config.alarm,
            resume: config.resume,
            window: normalize_window(config.window),
            samples: VecDeque::new(),
            state: ThresholdStateMachine::new(),
        }
    }
}

impl Collector for MemoryCollector {
    fn name(&self) -> &'static str {
        "memory"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let info = read_meminfo()?;
        let usage = calculate_memory_usage(&info)?;
        let swap_usage = calculate_swap_usage(&info);
        self.samples.push_back(usage);
        while self.samples.len() > self.window {
            let _ = self.samples.pop_front();
        }

        let avg_usage = average_usage(&self.samples);
        let transition = self.state.update(avg_usage, self.alarm, self.resume);
        Ok(vec![build_memory_event(
            info,
            usage,
            avg_usage,
            swap_usage,
            self.window,
            self.alarm,
            self.resume,
            transition,
        )])
    }
}

fn normalize_window(window: u64) -> usize {
    match usize::try_from(window) {
        Ok(value) if value > 0 => value,
        _ => 1,
    }
}

fn read_meminfo() -> Result<MemInfo> {
    let content = fs::read_to_string(PROC_MEMINFO)?;
    parse_meminfo(&content)
}

pub fn parse_meminfo(input: &str) -> Result<MemInfo> {
    let mut mem_total_kb = None;
    let mut mem_available_kb = None;
    let mut swap_total_kb = None;
    let mut swap_free_kb = None;

    for line in input.lines() {
        if let Some(value) = line.strip_prefix("MemTotal:") {
            mem_total_kb = Some(parse_kb_value("MemTotal", value)?);
        } else if let Some(value) = line.strip_prefix("MemAvailable:") {
            mem_available_kb = Some(parse_kb_value("MemAvailable", value)?);
        } else if let Some(value) = line.strip_prefix("SwapTotal:") {
            swap_total_kb = Some(parse_kb_value("SwapTotal", value)?);
        } else if let Some(value) = line.strip_prefix("SwapFree:") {
            swap_free_kb = Some(parse_kb_value("SwapFree", value)?);
        }
    }

    let mem_total_kb =
        mem_total_kb.ok_or_else(|| MonitorError::CollectorError("MemTotal missing".to_string()))?;
    if mem_total_kb == 0 {
        return Err(MonitorError::CollectorError(
            "MemTotal must be greater than 0".to_string(),
        ));
    }

    let mem_available_kb = mem_available_kb
        .ok_or_else(|| MonitorError::CollectorError("MemAvailable missing".to_string()))?;

    Ok(MemInfo {
        mem_total_kb,
        mem_available_kb,
        swap_total_kb: match swap_total_kb {
            Some(value) => value,
            None => 0,
        },
        swap_free_kb: match swap_free_kb {
            Some(value) => value,
            None => 0,
        },
    })
}

fn parse_kb_value(name: &str, value: &str) -> Result<u64> {
    let raw = value
        .split_whitespace()
        .next()
        .ok_or_else(|| MonitorError::CollectorError(format!("{name} value missing")))?;
    raw.parse::<u64>()
        .map_err(|err| MonitorError::CollectorError(format!("invalid {name} value '{raw}': {err}")))
}

pub fn calculate_memory_usage(info: &MemInfo) -> Result<f64> {
    if info.mem_total_kb == 0 {
        return Err(MonitorError::CollectorError(
            "MemTotal must be greater than 0".to_string(),
        ));
    }
    let used_kb = info.mem_total_kb.saturating_sub(info.mem_available_kb);
    Ok((used_kb as f64 / info.mem_total_kb as f64) * 100.0)
}

pub fn calculate_swap_usage(info: &MemInfo) -> f64 {
    if info.swap_total_kb == 0 {
        return 0.0;
    }
    let used_kb = info.swap_total_kb.saturating_sub(info.swap_free_kb);
    (used_kb as f64 / info.swap_total_kb as f64) * 100.0
}

fn average_usage(samples: &VecDeque<f64>) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    samples.iter().sum::<f64>() / samples.len() as f64
}

fn build_memory_event(
    info: MemInfo,
    usage: f64,
    avg_usage: f64,
    swap_usage: f64,
    window: usize,
    alarm: f64,
    resume: f64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let used_kb = info.mem_total_kb.saturating_sub(info.mem_available_kb);
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("memory_usage_high", Severity::Warning),
        ThresholdTransition::Recovery => ("memory_usage_recovered", Severity::Info),
        ThresholdTransition::None => ("memory_usage", Severity::Info),
    };

    SystemEvent {
        id: format!("memory-{event_type}-{timestamp}"),
        source: "memory".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!("Memory usage is {usage:.2}% and window average is {avg_usage:.2}%"),
        metrics: vec![
            MetricSnapshot::new("memory.usage", usage, "%", timestamp),
            MetricSnapshot::new("memory.avg_usage", avg_usage, "%", timestamp),
            MetricSnapshot::new("memory.used_kb", used_kb as f64, "KB", timestamp),
            MetricSnapshot::new("memory.total_kb", info.mem_total_kb as f64, "KB", timestamp),
            MetricSnapshot::new(
                "memory.available_kb",
                info.mem_available_kb as f64,
                "KB",
                timestamp,
            ),
            MetricSnapshot::new("swap.usage", swap_usage, "%", timestamp),
        ],
        evidence: vec![
            "/proc/meminfo sampled".to_string(),
            format!("MemTotal: {} KB", info.mem_total_kb),
            format!("MemAvailable: {} KB", info.mem_available_kb),
            format!("SwapTotal: {} KB", info.swap_total_kb),
            format!("SwapFree: {} KB", info.swap_free_kb),
            format!("window size: {window}"),
            format!("alarm threshold: {alarm:.2}%"),
            format!("resume threshold: {resume:.2}%"),
        ],
        timestamp,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MEMINFO: &str = "\
MemTotal:        1000000 kB
MemFree:          100000 kB
MemAvailable:     400000 kB
SwapTotal:        200000 kB
SwapFree:          50000 kB
";

    #[test]
    fn parses_meminfo() {
        let info = parse_meminfo(MEMINFO).expect("parse meminfo");
        assert_eq!(info.mem_total_kb, 1_000_000);
        assert_eq!(info.mem_available_kb, 400_000);
        assert_eq!(info.swap_total_kb, 200_000);
        assert_eq!(info.swap_free_kb, 50_000);
    }

    #[test]
    fn rejects_missing_required_meminfo_fields() {
        assert!(parse_meminfo("MemAvailable: 1 kB\n").is_err());
        assert!(parse_meminfo("MemTotal: 1 kB\n").is_err());
        assert!(parse_meminfo("MemTotal: 0 kB\nMemAvailable: 0 kB\n").is_err());
    }

    #[test]
    fn calculates_memory_and_swap_usage() {
        let info = parse_meminfo(MEMINFO).expect("parse meminfo");
        let memory_usage = calculate_memory_usage(&info).expect("memory usage");
        let swap_usage = calculate_swap_usage(&info);
        assert!((memory_usage - 60.0).abs() < 0.001);
        assert!((swap_usage - 75.0).abs() < 0.001);
    }

    #[test]
    fn zero_swap_total_returns_zero_swap_usage() {
        let info = MemInfo {
            mem_total_kb: 100,
            mem_available_kb: 50,
            swap_total_kb: 0,
            swap_free_kb: 0,
        };
        assert_eq!(calculate_swap_usage(&info), 0.0);
    }
}
