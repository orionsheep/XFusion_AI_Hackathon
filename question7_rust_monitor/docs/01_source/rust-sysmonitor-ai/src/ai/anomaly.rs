use crate::ai::{AiFinding, AiRiskLevel};
use crate::event::{Severity, SystemEvent};

pub fn score_anomaly(event: &SystemEvent) -> f64 {
    classify_anomaly(event).confidence
}

pub fn classify_anomaly(event: &SystemEvent) -> AiFinding {
    let risk = classify_risk(event);
    let confidence = confidence_for_event(event, &risk);
    AiFinding {
        finding_type: "anomaly_classification".to_string(),
        severity: risk,
        title: title_for_event(event),
        description: description_for_event(event),
        evidence: event.evidence.clone(),
        confidence,
    }
}

pub fn classify_risk(event: &SystemEvent) -> AiRiskLevel {
    if event.event_type.contains("recovered")
        || event.event_type.contains("summary")
        || event.event_type.contains("heartbeat")
        || event.event_type.contains("ready")
        || event.event_type == "custom_monitor_ok"
        || event.event_type == "network_interface_up"
        || event.event_type == "network_interface_added"
    {
        return AiRiskLevel::Low;
    }

    match event.event_type.as_str() {
        "disk_usage_high" | "inode_usage_high" | "process_watch_down" | "process_down" => {
            AiRiskLevel::Critical
        }
        "network_interface_down" if is_likely_business_interface(event) => AiRiskLevel::Critical,
        "memory_usage_high"
        | "fd_usage_high"
        | "iodelay_high"
        | "zombie_process_high"
        | "process_count_high" => AiRiskLevel::High,
        "cpu_usage_high"
        | "thread_count_high"
        | "file_deleted"
        | "file_modified"
        | "file_renamed"
        | "custom_monitor_failed"
        | "custom_monitor_timeout"
        | "file_watch_error" => AiRiskLevel::Medium,
        "file_created" | "network_interface_removed" => AiRiskLevel::Medium,
        _ => match event.severity {
            Severity::Critical => AiRiskLevel::High,
            Severity::Warning => AiRiskLevel::Medium,
            Severity::Info => AiRiskLevel::Low,
        },
    }
}

fn is_likely_business_interface(event: &SystemEvent) -> bool {
    let joined = event.evidence.join(" ").to_ascii_lowercase();
    !(joined.contains("dummy")
        || joined.contains("xmon")
        || joined.contains("test")
        || joined.contains("docker")
        || joined.contains("veth")
        || joined.contains("lo"))
}

fn confidence_for_event(event: &SystemEvent, risk: &AiRiskLevel) -> f64 {
    let base = match risk {
        AiRiskLevel::Critical => 0.9,
        AiRiskLevel::High => 0.85,
        AiRiskLevel::Medium => 0.75,
        AiRiskLevel::Low => 0.6,
    };
    if event.evidence.is_empty() && event.metrics.is_empty() {
        (base - 0.25_f64).max(0.3)
    } else {
        base
    }
}

fn title_for_event(event: &SystemEvent) -> String {
    match event.event_type.as_str() {
        "cpu_usage_high" => "CPU usage threshold exceeded",
        "memory_usage_high" => "Memory usage threshold exceeded",
        "disk_usage_high" => "Disk usage threshold exceeded",
        "inode_usage_high" => "Inode usage threshold exceeded",
        "fd_usage_high" => "File descriptor usage threshold exceeded",
        "iodelay_high" => "I/O delay risk detected",
        "process_watch_down" | "process_down" => "Watched process is down",
        "zombie_process_high" => "Zombie process count exceeded threshold",
        "network_interface_down" => "Network interface is down",
        "custom_monitor_failed" => "Custom monitor failed",
        "custom_monitor_timeout" => "Custom monitor timed out",
        event_type if event_type.contains("recovered") => "Recovery event observed",
        _ => "System event classified",
    }
    .to_string()
}

fn description_for_event(event: &SystemEvent) -> String {
    if event.message.trim().is_empty() {
        format!("{} emitted {}", event.source, event.event_type)
    } else {
        event.message.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::SystemEvent;

    fn event(event_type: &str) -> SystemEvent {
        let mut event = SystemEvent::info("test", event_type, "message");
        event.evidence = vec!["evidence".to_string()];
        event
    }

    #[test]
    fn classifies_required_event_risks() {
        assert_eq!(classify_risk(&event("cpu_usage_high")), AiRiskLevel::Medium);
        assert_eq!(
            classify_risk(&event("memory_usage_high")),
            AiRiskLevel::High
        );
        assert_eq!(
            classify_risk(&event("disk_usage_high")),
            AiRiskLevel::Critical
        );
        assert_eq!(
            classify_risk(&event("inode_usage_high")),
            AiRiskLevel::Critical
        );
        assert_eq!(
            classify_risk(&event("process_watch_down")),
            AiRiskLevel::Critical
        );
        assert_eq!(classify_risk(&event("fd_usage_high")), AiRiskLevel::High);
        assert_eq!(classify_risk(&event("iodelay_high")), AiRiskLevel::High);
        assert_eq!(
            classify_risk(&event("zombie_process_high")),
            AiRiskLevel::High
        );
        assert_eq!(classify_risk(&event("file_deleted")), AiRiskLevel::Medium);
        assert_eq!(
            classify_risk(&event("custom_monitor_failed")),
            AiRiskLevel::Medium
        );
        assert_eq!(
            classify_risk(&event("cpu_usage_recovered")),
            AiRiskLevel::Low
        );
        assert_eq!(classify_risk(&event("unknown_event")), AiRiskLevel::Low);
    }
}
