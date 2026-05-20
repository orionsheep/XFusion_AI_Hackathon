use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::thread;
use std::time::{Duration, Instant};

use crate::collectors::Collector;
use crate::config::IoDelayConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

const PROC_DISKSTATS: &str = "/proc/diskstats";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiskStatSample {
    pub device: String,
    pub reads_completed: u64,
    pub writes_completed: u64,
    pub read_ms: u64,
    pub write_ms: u64,
    pub io_in_progress: u64,
    pub io_ms: u64,
    pub weighted_io_ms: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IoDelayMetrics {
    pub device: String,
    pub busy_percent: f64,
    pub ops_per_sec: f64,
    pub await_approx_ms: f64,
    pub io_in_progress: u64,
    pub read_write_ops_delta: u64,
}

pub struct IoDelayCollector {
    devices: HashSet<String>,
    busy_alarm: f64,
    busy_resume: f64,
    read_write_ops_alarm: u64,
    top_n: usize,
    previous: Option<(Instant, Vec<DiskStatSample>)>,
    states: HashMap<String, ThresholdStateMachine>,
}

impl IoDelayCollector {
    pub fn new(config: &IoDelayConfig) -> Self {
        Self {
            devices: config
                .devices
                .iter()
                .map(|device| device.trim().to_string())
                .filter(|device| !device.is_empty())
                .collect(),
            busy_alarm: config.busy_alarm,
            busy_resume: config.busy_resume,
            read_write_ops_alarm: config.read_write_ops_alarm,
            top_n: normalize_top_n(config.top_n),
            previous: None,
            states: HashMap::new(),
        }
    }
}

impl Collector for IoDelayCollector {
    fn name(&self) -> &'static str {
        "iodelay"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let previous = match self.previous.take() {
            Some(previous) => previous,
            None => {
                let samples = read_diskstats(&self.devices)?;
                let sampled_at = Instant::now();
                thread::sleep(Duration::from_secs(1));
                (sampled_at, samples)
            }
        };

        let current_samples = read_diskstats(&self.devices)?;
        let current_time = Instant::now();
        let elapsed = current_time.saturating_duration_since(previous.0);
        self.previous = Some((current_time, current_samples.clone()));

        let metrics = calculate_iodelay_metrics(&previous.1, &current_samples, elapsed);
        if metrics.is_empty() {
            return Ok(vec![iodelay_no_devices_event()]);
        }

        let mut sorted = metrics;
        sorted.sort_by(
            |left, right| match right.busy_percent.partial_cmp(&left.busy_percent) {
                Some(ordering) => ordering,
                None => std::cmp::Ordering::Equal,
            },
        );
        sorted.truncate(self.top_n);

        Ok(sorted
            .iter()
            .map(|metrics| {
                let transition = self
                    .states
                    .entry(metrics.device.clone())
                    .or_default()
                    .update(metrics.busy_percent, self.busy_alarm, self.busy_resume);
                build_iodelay_event(
                    metrics,
                    self.busy_alarm,
                    self.busy_resume,
                    self.read_write_ops_alarm,
                    transition,
                )
            })
            .collect())
    }
}

fn normalize_top_n(top_n: u64) -> usize {
    match usize::try_from(top_n) {
        Ok(value) if value > 0 => value,
        _ => 1,
    }
}

fn read_diskstats(devices: &HashSet<String>) -> Result<Vec<DiskStatSample>> {
    let content = fs::read_to_string(PROC_DISKSTATS)?;
    Ok(filter_diskstats(parse_diskstats(&content)?, devices))
}

pub fn parse_diskstats(input: &str) -> Result<Vec<DiskStatSample>> {
    let mut samples = Vec::new();
    for line in input.lines() {
        let fields = line.split_whitespace().collect::<Vec<_>>();
        if fields.len() < 14 {
            continue;
        }
        let device = fields[2].to_string();
        samples.push(DiskStatSample {
            device: device.clone(),
            reads_completed: parse_diskstat_u64(&device, "reads_completed", fields[3])?,
            read_ms: parse_diskstat_u64(&device, "read_ms", fields[6])?,
            writes_completed: parse_diskstat_u64(&device, "writes_completed", fields[7])?,
            write_ms: parse_diskstat_u64(&device, "write_ms", fields[10])?,
            io_in_progress: parse_diskstat_u64(&device, "io_in_progress", fields[11])?,
            io_ms: parse_diskstat_u64(&device, "io_ms", fields[12])?,
            weighted_io_ms: parse_diskstat_u64(&device, "weighted_io_ms", fields[13])?,
        });
    }
    if samples.is_empty() {
        return Err(MonitorError::CollectorError(
            "/proc/diskstats did not contain usable disk samples".to_string(),
        ));
    }
    Ok(samples)
}

fn parse_diskstat_u64(device: &str, field: &str, value: &str) -> Result<u64> {
    value.parse::<u64>().map_err(|err| {
        MonitorError::CollectorError(format!("invalid diskstats {field} for {device}: {err}"))
    })
}

pub fn filter_diskstats(
    samples: Vec<DiskStatSample>,
    configured_devices: &HashSet<String>,
) -> Vec<DiskStatSample> {
    samples
        .into_iter()
        .filter(|sample| {
            if configured_devices.is_empty() {
                !is_default_skipped_device(&sample.device)
            } else {
                configured_devices.contains(&sample.device)
            }
        })
        .collect()
}

pub fn is_default_skipped_device(device: &str) -> bool {
    device.starts_with("loop") || device.starts_with("ram") || device.starts_with("sr")
}

pub fn calculate_iodelay_metrics(
    previous: &[DiskStatSample],
    current: &[DiskStatSample],
    elapsed: Duration,
) -> Vec<IoDelayMetrics> {
    let previous_by_device = previous
        .iter()
        .map(|sample| (sample.device.as_str(), sample))
        .collect::<HashMap<_, _>>();
    let elapsed_ms = elapsed.as_secs_f64() * 1_000.0;
    let elapsed_secs = elapsed.as_secs_f64();

    current
        .iter()
        .filter_map(|current| {
            let previous = previous_by_device.get(current.device.as_str())?;
            let read_delta = current
                .reads_completed
                .saturating_sub(previous.reads_completed);
            let write_delta = current
                .writes_completed
                .saturating_sub(previous.writes_completed);
            let read_write_ops_delta = read_delta.saturating_add(write_delta);
            let io_ms_delta = current.io_ms.saturating_sub(previous.io_ms);
            let service_ms_delta = current
                .read_ms
                .saturating_sub(previous.read_ms)
                .saturating_add(current.write_ms.saturating_sub(previous.write_ms));
            let busy_percent = if elapsed_ms > 0.0 {
                io_ms_delta as f64 / elapsed_ms * 100.0
            } else {
                0.0
            };
            let ops_per_sec = if elapsed_secs > 0.0 {
                read_write_ops_delta as f64 / elapsed_secs
            } else {
                0.0
            };
            let await_approx_ms = if read_write_ops_delta > 0 {
                service_ms_delta as f64 / read_write_ops_delta as f64
            } else {
                0.0
            };
            Some(IoDelayMetrics {
                device: current.device.clone(),
                busy_percent,
                ops_per_sec,
                await_approx_ms,
                io_in_progress: current.io_in_progress,
                read_write_ops_delta,
            })
        })
        .collect()
}

fn build_iodelay_event(
    metrics: &IoDelayMetrics,
    busy_alarm: f64,
    busy_resume: f64,
    read_write_ops_alarm: u64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let ops_alarmed = metrics.ops_per_sec >= read_write_ops_alarm as f64;
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("iodelay_high", Severity::Warning),
        ThresholdTransition::Recovery => ("iodelay_recovered", Severity::Info),
        ThresholdTransition::None if ops_alarmed => ("iodelay_high", Severity::Warning),
        ThresholdTransition::None => ("iodelay_summary", Severity::Info),
    };

    SystemEvent {
        id: format!("iodelay-{event_type}-{}-{timestamp}", metrics.device),
        source: "iodelay".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!(
            "I/O delay estimate for {}: busy {:.2}%, ops/s {:.2}, await {:.2} ms",
            metrics.device, metrics.busy_percent, metrics.ops_per_sec, metrics.await_approx_ms
        ),
        metrics: vec![
            metric_with_device(
                "iodelay.busy_percent",
                metrics.busy_percent,
                "%",
                timestamp,
                &metrics.device,
            ),
            metric_with_device(
                "iodelay.ops_per_sec",
                metrics.ops_per_sec,
                "ops/s",
                timestamp,
                &metrics.device,
            ),
            metric_with_device(
                "iodelay.await_approx_ms",
                metrics.await_approx_ms,
                "ms",
                timestamp,
                &metrics.device,
            ),
            metric_with_device(
                "iodelay.io_in_progress",
                metrics.io_in_progress as f64,
                "count",
                timestamp,
                &metrics.device,
            ),
        ],
        evidence: vec![
            "/proc/diskstats delta sampled".to_string(),
            format!("device={}", metrics.device),
            format!("busy alarm threshold: {busy_alarm:.2}%"),
            format!("busy resume threshold: {busy_resume:.2}%"),
            format!("read/write ops alarm threshold: {read_write_ops_alarm} ops/s"),
            format!("reads/writes delta: {}", metrics.read_write_ops_delta),
            "calculation method: delta(io_ms) / elapsed_ms, delta(read_ms + write_ms) / delta_ops"
                .to_string(),
        ],
        timestamp,
    }
}

fn iodelay_no_devices_event() -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("iodelay-no_devices-{timestamp}"),
        source: "iodelay".to_string(),
        event_type: "iodelay_summary".to_string(),
        severity: Severity::Info,
        message: "No disk devices matched I/O delay configuration".to_string(),
        metrics: Vec::new(),
        evidence: vec!["/proc/diskstats sampled".to_string()],
        timestamp,
    }
}

fn metric_with_device(
    name: &str,
    value: f64,
    unit: &str,
    timestamp: u64,
    device: &str,
) -> MetricSnapshot {
    let mut labels = BTreeMap::new();
    labels.insert("device".to_string(), device.to_string());
    MetricSnapshot {
        name: name.to_string(),
        value,
        unit: unit.to_string(),
        labels,
        timestamp,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(
        device: &str,
        reads: u64,
        writes: u64,
        read_ms: u64,
        write_ms: u64,
        io_ms: u64,
    ) -> DiskStatSample {
        DiskStatSample {
            device: device.to_string(),
            reads_completed: reads,
            writes_completed: writes,
            read_ms,
            write_ms,
            io_in_progress: 0,
            io_ms,
            weighted_io_ms: io_ms,
        }
    }

    #[test]
    fn parses_diskstats() {
        let input = "   8       0 sda 10 0 100 20 30 0 200 40 0 50 60 0 0 0\n";
        let parsed = parse_diskstats(input).expect("parse diskstats");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].device, "sda");
        assert_eq!(parsed[0].reads_completed, 10);
        assert_eq!(parsed[0].writes_completed, 30);
        assert_eq!(parsed[0].read_ms, 20);
        assert_eq!(parsed[0].write_ms, 40);
        assert_eq!(parsed[0].io_ms, 50);
    }

    #[test]
    fn filters_loop_ram_and_sr_by_default() {
        let samples = vec![
            sample("loop0", 0, 0, 0, 0, 0),
            sample("ram0", 0, 0, 0, 0, 0),
            sample("sr0", 0, 0, 0, 0, 0),
            sample("sda", 0, 0, 0, 0, 0),
        ];
        let filtered = filter_diskstats(samples, &HashSet::new());
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].device, "sda");
    }

    #[test]
    fn calculates_busy_ops_and_await() {
        let previous = vec![sample("sda", 10, 10, 100, 100, 200)];
        let current = vec![sample("sda", 20, 30, 180, 220, 600)];
        let metrics = calculate_iodelay_metrics(&previous, &current, Duration::from_secs(2));
        assert_eq!(metrics.len(), 1);
        assert!((metrics[0].busy_percent - 20.0).abs() < 0.001);
        assert!((metrics[0].ops_per_sec - 15.0).abs() < 0.001);
        assert!((metrics[0].await_approx_ms - 6.666).abs() < 0.01);
    }

    #[test]
    fn iodelay_alarm_and_recovery_events_use_state_machine() {
        let mut state = ThresholdStateMachine::new();
        let high = state.update(90.0, 80.0, 60.0);
        assert_eq!(high, ThresholdTransition::Alarm);
        let recovered = state.update(55.0, 80.0, 60.0);
        assert_eq!(recovered, ThresholdTransition::Recovery);
    }
}
