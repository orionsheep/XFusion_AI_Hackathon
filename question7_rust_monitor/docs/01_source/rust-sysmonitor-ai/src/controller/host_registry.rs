use crate::agent::{AgentRegistration, AgentStatus, EventEnvelope};
use crate::ai::AiRiskLevel;
use crate::controller::models::HostState;

pub fn host_from_registration(registration: &AgentRegistration, now: u64) -> HostState {
    let normalized_role = normalize_role(&registration.role, &registration.host_id);
    HostState {
        host_id: registration.host_id.clone(),
        role: registration.role.clone(),
        normalized_role,
        hostname: registration.hostname.clone(),
        ip: registration.ip.clone(),
        os: registration.os.clone(),
        arch: registration.arch.clone(),
        agent_version: registration.agent_version.clone(),
        status: AgentStatus::Online,
        registered_at: now,
        last_heartbeat_at: Some(now),
        uptime_secs: None,
        last_event_at: None,
        risk_level: AiRiskLevel::Low,
        event_count: 0,
        warning_count: 0,
        critical_count: 0,
        latest_metrics: None,
    }
}

pub fn host_from_event(envelope: &EventEnvelope, now: u64) -> HostState {
    let normalized_role = normalize_role(&envelope.role, &envelope.host_id);
    HostState {
        host_id: envelope.host_id.clone(),
        role: envelope.role.clone(),
        normalized_role,
        hostname: envelope.host_id.clone(),
        ip: "unknown".to_string(),
        os: "unknown".to_string(),
        arch: "unknown".to_string(),
        agent_version: "unknown".to_string(),
        status: AgentStatus::Degraded,
        registered_at: now,
        last_heartbeat_at: None,
        uptime_secs: None,
        last_event_at: Some(envelope.timestamp),
        risk_level: AiRiskLevel::Low,
        event_count: 0,
        warning_count: 0,
        critical_count: 0,
        latest_metrics: None,
    }
}

pub fn with_offline_status(mut host: HostState, now: u64, offline_after_secs: u64) -> HostState {
    host.normalized_role = normalize_role(&host.role, &host.host_id);
    if let Some(last_heartbeat) = host.last_heartbeat_at {
        if now.saturating_sub(last_heartbeat) > offline_after_secs {
            host.status = AgentStatus::Offline;
        }
    }
    host
}

pub fn normalize_role(role: &str, host_id: &str) -> String {
    let role = role.trim().to_ascii_lowercase();
    let host_id = host_id.trim().to_ascii_lowercase();
    let role_is_usable = !matches!(
        role.as_str(),
        "" | "unknown" | "n/a" | "na" | "none" | "null" | "-"
    );

    if role_is_usable {
        if matches!(role.as_str(), "control-plane" | "controller") {
            return "control-plane".to_string();
        }
        if role == "web" {
            return "web".to_string();
        }
        if matches!(role.as_str(), "app" | "app-api" | "app-worker") {
            return "app".to_string();
        }
        if matches!(
            role.as_str(),
            "database" | "database-primary" | "database-replica" | "db"
        ) {
            return "database".to_string();
        }
        if matches!(role.as_str(), "cache" | "cache-primary" | "cache-replica") {
            return "cache".to_string();
        }
        if matches!(role.as_str(), "message-queue" | "queue") {
            return "queue".to_string();
        }
        if matches!(role.as_str(), "ops" | "ops-chaos" | "ops-network-io") {
            return "ops".to_string();
        }
        if matches!(role.as_str(), "edge" | "edge-node") {
            return "edge".to_string();
        }
    }

    if host_id == "controller" {
        return "control-plane".to_string();
    }
    if host_id.starts_with("vm-web-") {
        return "web".to_string();
    }
    if host_id.starts_with("vm-app-") {
        return "app".to_string();
    }
    if host_id.starts_with("vm-db-") {
        return "database".to_string();
    }
    if host_id.starts_with("vm-cache-") {
        return "cache".to_string();
    }
    if host_id.starts_with("vm-queue-") {
        return "queue".to_string();
    }
    if host_id.starts_with("vm-ops-") {
        return "ops".to_string();
    }
    if host_id.starts_with("vm-edge-") {
        return "edge".to_string();
    }

    "unknown".to_string()
}

#[cfg(test)]
mod tests {
    use super::normalize_role;

    #[test]
    fn normalize_role_uses_role_then_host_id_fallback() {
        assert_eq!(normalize_role("controller", "controller"), "control-plane");
        assert_eq!(normalize_role("unknown", "vm-web-1"), "web");
        assert_eq!(normalize_role("N/A", "vm-db-2"), "database");
        assert_eq!(normalize_role("cache-replica", "host-x"), "cache");
        assert_eq!(normalize_role("unknown", "host-x"), "unknown");
    }
}
