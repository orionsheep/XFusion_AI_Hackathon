use std::fs;
use std::thread;
use std::time::Duration;

use crate::collectors::Collector;
use crate::config::ThresholdCollectorConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_STAT: &str = "/proc/stat";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CpuSample {
    pub total: u64,
    pub idle: u64,
}

pub struct CpuCollector {
    alarm: f64,
    resume: f64,
    state: ThresholdStateMachine,
    previous: Option<CpuSample>,
}

impl CpuCollector {
    pub fn new(config: &ThresholdCollectorConfig) -> Self {
        Self {
            alarm: config.alarm,
            resume: config.resume,
            state: ThresholdStateMachine::new(),
            previous: None,
        }
    }
}

impl Collector for CpuCollector {
    fn name(&self) -> &'static str {
        "cpu"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let previous = match self.previous {
            Some(sample) => sample,
            None => {
                let first = read_cpu_sample()?;
                thread::sleep(Duration::from_millis(500));
                first
            }
        };
        let current = read_cpu_sample()?;
        self.previous = Some(current);

        let usage = calculate_cpu_usage(previous, current)?;
        let transition = self.state.update(usage, self.alarm, self.resume);
        Ok(vec![build_cpu_event(
            usage,
            self.alarm,
            self.resume,
            transition,
        )])
    }
}

fn read_cpu_sample() -> Result<CpuSample> {
    let content = fs::read_to_string(PROC_STAT)?;
    parse_cpu_sample(&content)
}

pub fn parse_cpu_sample(input: &str) -> Result<CpuSample> {
    let first_line = input
        .lines()
        .find(|line| line.starts_with("cpu "))
        .ok_or_else(|| MonitorError::CollectorError("missing aggregate cpu line".to_string()))?;

    let mut fields = first_line.split_whitespace();
    let label = fields
        .next()
        .ok_or_else(|| MonitorError::CollectorError("missing cpu label".to_string()))?;
    if label != "cpu" {
        return Err(MonitorError::CollectorError(
            "first cpu stat line must start with cpu".to_string(),
        ));
    }

    let values = fields.map(parse_cpu_field).collect::<Result<Vec<u64>>>()?;
    if values.len() < 8 {
        return Err(MonitorError::CollectorError(
            "cpu stat line has fewer than 8 fields".to_string(),
        ));
    }

    let user = values[0];
    let nice = values[1];
    let system = values[2];
    let idle = values[3];
    let iowait = values[4];
    let irq = values[5];
    let softirq = values[6];
    let steal = values[7];

    let idle_all = idle.saturating_add(iowait);
    let non_idle = user
        .saturating_add(nice)
        .saturating_add(system)
        .saturating_add(irq)
        .saturating_add(softirq)
        .saturating_add(steal);

    Ok(CpuSample {
        total: idle_all.saturating_add(non_idle),
        idle: idle_all,
    })
}

fn parse_cpu_field(value: &str) -> Result<u64> {
    value.parse::<u64>().map_err(|err| {
        MonitorError::CollectorError(format!("invalid cpu stat field '{value}': {err}"))
    })
}

pub fn calculate_cpu_usage(previous: CpuSample, current: CpuSample) -> Result<f64> {
    let total_delta = current.total.saturating_sub(previous.total);
    if total_delta == 0 {
        return Ok(0.0);
    }
    let idle_delta = current.idle.saturating_sub(previous.idle);
    let busy_delta = total_delta.saturating_sub(idle_delta);
    Ok((busy_delta as f64 / total_delta as f64) * 100.0)
}

fn build_cpu_event(
    usage: f64,
    alarm: f64,
    resume: f64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("cpu_usage_high", Severity::Warning),
        ThresholdTransition::Recovery => ("cpu_usage_recovered", Severity::Info),
        ThresholdTransition::None => ("cpu_usage", Severity::Info),
    };

    SystemEvent {
        id: format!("cpu-{event_type}-{timestamp}"),
        source: "cpu".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!("CPU usage is {usage:.2}%"),
        metrics: vec![MetricSnapshot::new("cpu.usage", usage, "%", timestamp)],
        evidence: vec![
            "/proc/stat sampled".to_string(),
            format!("alarm threshold: {alarm:.2}%"),
            format!("resume threshold: {resume:.2}%"),
        ],
        timestamp,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cpu_sample() {
        let sample = parse_cpu_sample("cpu  4705 0 2250 105236 600 0 130 0 0 0\n")
            .expect("parse cpu sample");
        assert_eq!(sample.idle, 105_836);
        assert_eq!(sample.total, 112_921);
    }

    #[test]
    fn rejects_invalid_cpu_sample() {
        assert!(parse_cpu_sample("intr 1 2 3\n").is_err());
        assert!(parse_cpu_sample("cpu  1 2 x 4 5 6 7 8\n").is_err());
    }

    #[test]
    fn calculates_cpu_usage() {
        let previous = CpuSample {
            total: 100,
            idle: 60,
        };
        let current = CpuSample {
            total: 200,
            idle: 80,
        };
        let usage = calculate_cpu_usage(previous, current).expect("calculate usage");
        assert!((usage - 80.0).abs() < 0.001);
    }

    #[test]
    fn zero_total_delta_returns_zero_usage() {
        let sample = CpuSample {
            total: 100,
            idle: 60,
        };
        let usage = calculate_cpu_usage(sample, sample).expect("calculate usage");
        assert_eq!(usage, 0.0);
    }
}
