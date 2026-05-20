use std::collections::{BTreeMap, HashMap};
use std::ffi::CString;
use std::mem::MaybeUninit;
use std::os::unix::ffi::OsStrExt;
use std::path::Path;

use crate::collectors::Collector;
use crate::config::{DiskConfig, MountConfig};
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DiskUsage {
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub usage_percent: f64,
}

pub struct DiskCollector {
    mounts: Vec<MountConfig>,
    states: HashMap<String, ThresholdStateMachine>,
}

impl DiskCollector {
    pub fn new(config: &DiskConfig) -> Self {
        let states = config
            .mounts
            .iter()
            .map(|mount| (mount.path.clone(), ThresholdStateMachine::new()))
            .collect();
        Self {
            mounts: config.mounts.clone(),
            states,
        }
    }
}

impl Collector for DiskCollector {
    fn name(&self) -> &'static str {
        "disk"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let mut events = Vec::new();
        for mount in &self.mounts {
            match statvfs_disk_usage(&mount.path) {
                Ok(usage) => {
                    let transition = self.states.entry(mount.path.clone()).or_default().update(
                        usage.usage_percent,
                        mount.alarm,
                        mount.resume,
                    );
                    events.push(build_disk_event(mount, usage, transition));
                }
                Err(err) => events.push(build_disk_error_event(mount, &err)),
            }
        }
        Ok(events)
    }
}

fn statvfs_disk_usage(path: &str) -> Result<DiskUsage> {
    let raw = statvfs(path)?;
    let fragment_size = if raw.f_frsize == 0 {
        raw.f_bsize
    } else {
        raw.f_frsize
    };
    let total_bytes = multiply_to_u64(raw.f_blocks, fragment_size);
    let available_bytes = multiply_to_u64(raw.f_bavail, fragment_size);
    calculate_disk_usage(total_bytes, available_bytes)
}

fn statvfs(path: &str) -> Result<libc::statvfs> {
    let c_path = CString::new(Path::new(path).as_os_str().as_bytes()).map_err(|err| {
        MonitorError::CollectorError(format!("mount path contains interior NUL: {err}"))
    })?;
    let mut raw = MaybeUninit::<libc::statvfs>::uninit();
    let rc = unsafe { libc::statvfs(c_path.as_ptr(), raw.as_mut_ptr()) };
    if rc != 0 {
        return Err(MonitorError::IoError(std::io::Error::last_os_error()));
    }
    Ok(unsafe { raw.assume_init() })
}

fn multiply_to_u64(left: libc::fsblkcnt_t, right: libc::c_ulong) -> u64 {
    let value = u128::from(left).saturating_mul(u128::from(right));
    if value > u128::from(u64::MAX) {
        u64::MAX
    } else {
        value as u64
    }
}

pub fn calculate_disk_usage(total_bytes: u64, available_bytes: u64) -> Result<DiskUsage> {
    if total_bytes == 0 {
        return Err(MonitorError::CollectorError(
            "disk total bytes must be greater than 0".to_string(),
        ));
    }
    let used_bytes = total_bytes.saturating_sub(available_bytes);
    Ok(DiskUsage {
        total_bytes,
        available_bytes,
        used_bytes,
        usage_percent: (used_bytes as f64 / total_bytes as f64) * 100.0,
    })
}

fn build_disk_event(
    mount: &MountConfig,
    usage: DiskUsage,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("disk_usage_high", Severity::Warning),
        ThresholdTransition::Recovery => ("disk_usage_recovered", Severity::Info),
        ThresholdTransition::None => ("disk_usage", Severity::Info),
    };

    SystemEvent {
        id: format!("disk-{event_type}-{}-{timestamp}", mount.path),
        source: "disk".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!(
            "Disk usage for {} is {:.2}%",
            mount.path, usage.usage_percent
        ),
        metrics: vec![
            metric_with_mount(
                "disk.usage",
                usage.usage_percent,
                "%",
                timestamp,
                &mount.path,
            ),
            metric_with_mount(
                "disk.total_bytes",
                usage.total_bytes as f64,
                "bytes",
                timestamp,
                &mount.path,
            ),
            metric_with_mount(
                "disk.used_bytes",
                usage.used_bytes as f64,
                "bytes",
                timestamp,
                &mount.path,
            ),
            metric_with_mount(
                "disk.available_bytes",
                usage.available_bytes as f64,
                "bytes",
                timestamp,
                &mount.path,
            ),
        ],
        evidence: vec![
            "statvfs sampled".to_string(),
            format!("mount path: {}", mount.path),
            format!("alarm threshold: {:.2}%", mount.alarm),
            format!("resume threshold: {:.2}%", mount.resume),
        ],
        timestamp,
    }
}

fn build_disk_error_event(mount: &MountConfig, err: &MonitorError) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("disk-statvfs_error-{}-{timestamp}", mount.path),
        source: "disk".to_string(),
        event_type: "disk_statvfs_error".to_string(),
        severity: Severity::Warning,
        message: format!("Disk mount {} is not accessible: {err}", mount.path),
        metrics: Vec::new(),
        evidence: vec![
            "statvfs failed".to_string(),
            format!("mount path: {}", mount.path),
            format!("alarm threshold: {:.2}%", mount.alarm),
            format!("resume threshold: {:.2}%", mount.resume),
        ],
        timestamp,
    }
}

fn metric_with_mount(
    name: &str,
    value: f64,
    unit: &str,
    timestamp: u64,
    mount: &str,
) -> MetricSnapshot {
    let mut labels = BTreeMap::new();
    labels.insert("mount".to_string(), mount.to_string());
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

    #[test]
    fn calculates_disk_usage() {
        let usage = calculate_disk_usage(1_000, 250).expect("disk usage");
        assert_eq!(usage.total_bytes, 1_000);
        assert_eq!(usage.available_bytes, 250);
        assert_eq!(usage.used_bytes, 750);
        assert!((usage.usage_percent - 75.0).abs() < 0.001);
    }

    #[test]
    fn rejects_zero_disk_total() {
        assert!(calculate_disk_usage(0, 0).is_err());
    }
}
