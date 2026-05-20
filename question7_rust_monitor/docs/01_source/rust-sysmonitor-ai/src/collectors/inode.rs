use std::collections::{BTreeMap, HashMap};
use std::ffi::CString;
use std::mem::MaybeUninit;
use std::os::unix::ffi::OsStrExt;
use std::path::Path;

use crate::collectors::Collector;
use crate::config::{DiskConfig, ThresholdCollectorConfig};
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{
    MetricSnapshot, Severity, SystemEvent, ThresholdStateMachine, ThresholdTransition,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct InodeUsage {
    pub total: u64,
    pub free: u64,
    pub used: u64,
    pub usage_percent: f64,
}

pub struct InodeCollector {
    mounts: Vec<String>,
    alarm: f64,
    resume: f64,
    states: HashMap<String, ThresholdStateMachine>,
}

impl InodeCollector {
    pub fn new(config: &ThresholdCollectorConfig, disk_config: &DiskConfig) -> Self {
        let mounts = disk_config
            .mounts
            .iter()
            .map(|mount| mount.path.clone())
            .collect::<Vec<_>>();
        let states = mounts
            .iter()
            .map(|mount| (mount.clone(), ThresholdStateMachine::new()))
            .collect();
        Self {
            mounts,
            alarm: config.alarm,
            resume: config.resume,
            states,
        }
    }
}

impl Collector for InodeCollector {
    fn name(&self) -> &'static str {
        "inode"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let mut events = Vec::new();
        for mount in &self.mounts {
            match statvfs_inode_usage(mount) {
                Ok(Some(usage)) => {
                    let transition = self.states.entry(mount.clone()).or_default().update(
                        usage.usage_percent,
                        self.alarm,
                        self.resume,
                    );
                    events.push(build_inode_event(
                        mount,
                        usage,
                        self.alarm,
                        self.resume,
                        transition,
                    ));
                }
                Ok(None) => events.push(build_inode_skipped_event(mount, self.alarm, self.resume)),
                Err(err) => events.push(build_inode_error_event(
                    mount,
                    self.alarm,
                    self.resume,
                    &err,
                )),
            }
        }
        Ok(events)
    }
}

fn statvfs_inode_usage(path: &str) -> Result<Option<InodeUsage>> {
    let raw = statvfs(path)?;
    Ok(calculate_inode_usage(
        raw.f_files as u64,
        raw.f_ffree as u64,
    ))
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

pub fn calculate_inode_usage(total: u64, free: u64) -> Option<InodeUsage> {
    if total == 0 {
        return None;
    }
    let used = total.saturating_sub(free);
    Some(InodeUsage {
        total,
        free,
        used,
        usage_percent: (used as f64 / total as f64) * 100.0,
    })
}

fn build_inode_event(
    mount: &str,
    usage: InodeUsage,
    alarm: f64,
    resume: f64,
    transition: ThresholdTransition,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let (event_type, severity) = match transition {
        ThresholdTransition::Alarm => ("inode_usage_high", Severity::Warning),
        ThresholdTransition::Recovery => ("inode_usage_recovered", Severity::Info),
        ThresholdTransition::None => ("inode_usage", Severity::Info),
    };

    SystemEvent {
        id: format!("inode-{event_type}-{mount}-{timestamp}"),
        source: "inode".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: format!("Inode usage for {mount} is {:.2}%", usage.usage_percent),
        metrics: vec![
            metric_with_mount("inode.usage", usage.usage_percent, "%", timestamp, mount),
            metric_with_mount("inode.total", usage.total as f64, "count", timestamp, mount),
            metric_with_mount("inode.used", usage.used as f64, "count", timestamp, mount),
            metric_with_mount("inode.free", usage.free as f64, "count", timestamp, mount),
        ],
        evidence: vec![
            "statvfs sampled".to_string(),
            format!("mount path: {mount}"),
            format!("alarm threshold: {alarm:.2}%"),
            format!("resume threshold: {resume:.2}%"),
        ],
        timestamp,
    }
}

fn build_inode_skipped_event(mount: &str, alarm: f64, resume: f64) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("inode-no_inode_total-{mount}-{timestamp}"),
        source: "inode".to_string(),
        event_type: "inode_usage_unavailable".to_string(),
        severity: Severity::Info,
        message: format!("Inode total for {mount} is zero; usage is unavailable"),
        metrics: Vec::new(),
        evidence: vec![
            "statvfs sampled".to_string(),
            format!("mount path: {mount}"),
            "f_files is zero".to_string(),
            format!("alarm threshold: {alarm:.2}%"),
            format!("resume threshold: {resume:.2}%"),
        ],
        timestamp,
    }
}

fn build_inode_error_event(
    mount: &str,
    alarm: f64,
    resume: f64,
    err: &MonitorError,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    SystemEvent {
        id: format!("inode-statvfs_error-{mount}-{timestamp}"),
        source: "inode".to_string(),
        event_type: "inode_statvfs_error".to_string(),
        severity: Severity::Warning,
        message: format!("Inode mount {mount} is not accessible: {err}"),
        metrics: Vec::new(),
        evidence: vec![
            "statvfs failed".to_string(),
            format!("mount path: {mount}"),
            format!("alarm threshold: {alarm:.2}%"),
            format!("resume threshold: {resume:.2}%"),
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
    fn calculates_inode_usage() {
        let usage = calculate_inode_usage(1_000, 250).expect("inode usage");
        assert_eq!(usage.total, 1_000);
        assert_eq!(usage.free, 250);
        assert_eq!(usage.used, 750);
        assert!((usage.usage_percent - 75.0).abs() < 0.001);
    }

    #[test]
    fn zero_total_inode_usage_is_unavailable() {
        assert!(calculate_inode_usage(0, 0).is_none());
    }
}
