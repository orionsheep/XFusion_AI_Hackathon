use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::PathBuf;

use crate::collectors::Collector;
use crate::config::NetworkConfig;
use crate::error::{MonitorError, Result};
use crate::event::alert::current_timestamp_secs;
use crate::event::{MetricSnapshot, Severity, SystemEvent};

const SYS_CLASS_NET: &str = "/sys/class/net";
const PROC_NET_DEV: &str = "/proc/net/dev";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetInterfaceInfo {
    pub name: String,
    pub operstate: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub addresses: Vec<String>,
    pub exists: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NetDevCounters {
    pub rx_bytes: u64,
    pub tx_bytes: u64,
}

pub struct NetworkCollector {
    watch_interfaces: Vec<String>,
    previous: Option<HashMap<String, NetInterfaceInfo>>,
}

impl NetworkCollector {
    pub fn new(config: &NetworkConfig) -> Self {
        Self {
            watch_interfaces: config.watch_interfaces.clone(),
            previous: None,
        }
    }
}

impl Collector for NetworkCollector {
    fn name(&self) -> &'static str {
        "network"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let current = scan_interfaces(&self.watch_interfaces)?;
        let events = build_network_events(self.previous.as_ref(), &current);
        self.previous = Some(current);
        Ok(events)
    }
}

pub fn parse_proc_net_dev(input: &str) -> Result<HashMap<String, NetDevCounters>> {
    let mut counters = HashMap::new();
    for line in input.lines().skip(2) {
        let Some((raw_name, raw_fields)) = line.split_once(':') else {
            continue;
        };
        let name = raw_name.trim();
        if name.is_empty() {
            continue;
        }
        let fields = raw_fields.split_whitespace().collect::<Vec<_>>();
        if fields.len() < 16 {
            return Err(MonitorError::CollectorError(format!(
                "/proc/net/dev line for {name} has fewer than 16 fields"
            )));
        }
        let rx_bytes = parse_net_dev_u64(name, "rx_bytes", fields[0])?;
        let tx_bytes = parse_net_dev_u64(name, "tx_bytes", fields[8])?;
        counters.insert(name.to_string(), NetDevCounters { rx_bytes, tx_bytes });
    }
    Ok(counters)
}

fn parse_net_dev_u64(iface: &str, field: &str, value: &str) -> Result<u64> {
    value.parse::<u64>().map_err(|err| {
        MonitorError::CollectorError(format!("invalid {field} for interface {iface}: {err}"))
    })
}

pub fn scan_interfaces(watch_interfaces: &[String]) -> Result<HashMap<String, NetInterfaceInfo>> {
    let net_dev = fs::read_to_string(PROC_NET_DEV)?;
    let counters = parse_proc_net_dev(&net_dev)?;
    let watch_set = watch_interfaces
        .iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .collect::<HashSet<_>>();
    let mut interfaces = HashMap::new();

    for entry in fs::read_dir(SYS_CLASS_NET)? {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if should_skip_interface(&name, &watch_set) {
            continue;
        }
        let operstate = read_operstate(&name);
        let counters = match counters.get(&name).copied() {
            Some(counters) => counters,
            None => NetDevCounters {
                rx_bytes: 0,
                tx_bytes: 0,
            },
        };
        interfaces.insert(
            name.clone(),
            NetInterfaceInfo {
                name,
                operstate,
                rx_bytes: counters.rx_bytes,
                tx_bytes: counters.tx_bytes,
                addresses: Vec::new(),
                exists: true,
            },
        );
    }

    Ok(interfaces)
}

fn should_skip_interface(name: &str, watch_set: &HashSet<String>) -> bool {
    if watch_set.is_empty() {
        name == "lo"
    } else {
        !watch_set.contains(name)
    }
}

fn read_operstate(name: &str) -> String {
    let path = PathBuf::from(SYS_CLASS_NET).join(name).join("operstate");
    match fs::read_to_string(path) {
        Ok(value) => value.trim().to_string(),
        Err(_) => "unknown".to_string(),
    }
}

pub fn build_network_events(
    previous: Option<&HashMap<String, NetInterfaceInfo>>,
    current: &HashMap<String, NetInterfaceInfo>,
) -> Vec<SystemEvent> {
    let mut events = Vec::new();
    if let Some(previous) = previous {
        for (name, iface) in current {
            match previous.get(name) {
                Some(old) if old.operstate != iface.operstate => {
                    events.push(network_state_event(old, iface));
                }
                None => events.push(network_added_event(iface)),
                _ => {}
            }
        }
        for (name, iface) in previous {
            if !current.contains_key(name) {
                events.push(network_removed_event(iface));
            }
        }
    }

    events.push(network_summary_event(current));
    events
}

fn network_summary_event(current: &HashMap<String, NetInterfaceInfo>) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let mut metrics = vec![MetricSnapshot::new(
        "network.interface_count",
        current.len() as f64,
        "count",
        timestamp,
    )];
    let mut evidence = vec!["/sys/class/net scanned".to_string()];

    for iface in sorted_interfaces(current) {
        metrics.push(metric_with_interface(
            "network.rx_bytes",
            iface.rx_bytes as f64,
            "bytes",
            timestamp,
            &iface.name,
        ));
        metrics.push(metric_with_interface(
            "network.tx_bytes",
            iface.tx_bytes as f64,
            "bytes",
            timestamp,
            &iface.name,
        ));
        evidence.push(format!(
            "interface={} operstate={} rx_bytes={} tx_bytes={}",
            iface.name, iface.operstate, iface.rx_bytes, iface.tx_bytes
        ));
    }

    SystemEvent {
        id: format!("network-network_interface_summary-{timestamp}"),
        source: "network".to_string(),
        event_type: "network_interface_summary".to_string(),
        severity: Severity::Info,
        message: format!("Network interface count is {}", current.len()),
        metrics,
        evidence,
        timestamp,
    }
}

fn network_added_event(iface: &NetInterfaceInfo) -> SystemEvent {
    network_change_event(
        "network_interface_added",
        Severity::Warning,
        &format!("Network interface {} was added", iface.name),
        iface,
        None,
    )
}

fn network_removed_event(iface: &NetInterfaceInfo) -> SystemEvent {
    network_change_event(
        "network_interface_removed",
        Severity::Warning,
        &format!("Network interface {} was removed", iface.name),
        iface,
        None,
    )
}

fn network_state_event(previous: &NetInterfaceInfo, current: &NetInterfaceInfo) -> SystemEvent {
    let event_type = if current.operstate == "up" {
        "network_interface_up"
    } else {
        "network_interface_down"
    };
    let severity = if current.operstate == "up" {
        Severity::Info
    } else {
        Severity::Warning
    };
    network_change_event(
        event_type,
        severity,
        &format!(
            "Network interface {} changed state from {} to {}",
            current.name, previous.operstate, current.operstate
        ),
        current,
        Some(previous),
    )
}

fn network_change_event(
    event_type: &str,
    severity: Severity,
    message: &str,
    iface: &NetInterfaceInfo,
    previous: Option<&NetInterfaceInfo>,
) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let mut evidence = vec![
        format!("interface={}", iface.name),
        format!("operstate={}", iface.operstate),
        format!("rx_bytes={}", iface.rx_bytes),
        format!("tx_bytes={}", iface.tx_bytes),
    ];
    if let Some(previous) = previous {
        evidence.push(format!("previous_operstate={}", previous.operstate));
    }

    SystemEvent {
        id: format!("network-{event_type}-{}-{timestamp}", iface.name),
        source: "network".to_string(),
        event_type: event_type.to_string(),
        severity,
        message: message.to_string(),
        metrics: vec![
            metric_with_interface(
                "network.rx_bytes",
                iface.rx_bytes as f64,
                "bytes",
                timestamp,
                &iface.name,
            ),
            metric_with_interface(
                "network.tx_bytes",
                iface.tx_bytes as f64,
                "bytes",
                timestamp,
                &iface.name,
            ),
        ],
        evidence,
        timestamp,
    }
}

fn metric_with_interface(
    name: &str,
    value: f64,
    unit: &str,
    timestamp: u64,
    iface: &str,
) -> MetricSnapshot {
    let mut labels = BTreeMap::new();
    labels.insert("interface".to_string(), iface.to_string());
    MetricSnapshot {
        name: name.to_string(),
        value,
        unit: unit.to_string(),
        labels,
        timestamp,
    }
}

fn sorted_interfaces(current: &HashMap<String, NetInterfaceInfo>) -> Vec<&NetInterfaceInfo> {
    let mut interfaces = current.values().collect::<Vec<_>>();
    interfaces.sort_by(|left, right| left.name.cmp(&right.name));
    interfaces
}

#[cfg(test)]
mod tests {
    use super::*;

    fn iface(name: &str, operstate: &str) -> NetInterfaceInfo {
        NetInterfaceInfo {
            name: name.to_string(),
            operstate: operstate.to_string(),
            rx_bytes: 100,
            tx_bytes: 200,
            addresses: Vec::new(),
            exists: true,
        }
    }

    #[test]
    fn parses_proc_net_dev() {
        let input = "\
Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
  eth0: 123 1 0 0 0 0 0 0 456 2 0 0 0 0 0 0
";
        let parsed = parse_proc_net_dev(input).expect("parse proc net dev");
        let eth0 = parsed.get("eth0").expect("eth0 counters");
        assert_eq!(eth0.rx_bytes, 123);
        assert_eq!(eth0.tx_bytes, 456);
    }

    #[test]
    fn detects_operstate_change() {
        let previous = HashMap::from([("eth0".to_string(), iface("eth0", "up"))]);
        let current = HashMap::from([("eth0".to_string(), iface("eth0", "down"))]);
        let events = build_network_events(Some(&previous), &current);
        assert!(
            events
                .iter()
                .any(|event| event.event_type == "network_interface_down")
        );
    }

    #[test]
    fn detects_interface_added_and_removed() {
        let previous = HashMap::from([("eth0".to_string(), iface("eth0", "up"))]);
        let current = HashMap::from([("ens1".to_string(), iface("ens1", "up"))]);
        let events = build_network_events(Some(&previous), &current);
        assert!(
            events
                .iter()
                .any(|event| event.event_type == "network_interface_added")
        );
        assert!(
            events
                .iter()
                .any(|event| event.event_type == "network_interface_removed")
        );
    }

    #[test]
    fn skips_loopback_by_default() {
        let watch_set = HashSet::new();
        assert!(should_skip_interface("lo", &watch_set));
        assert!(!should_skip_interface("eth0", &watch_set));
    }
}
