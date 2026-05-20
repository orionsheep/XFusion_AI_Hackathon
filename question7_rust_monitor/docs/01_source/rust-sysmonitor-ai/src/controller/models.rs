use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::agent::{AgentStatus, EventEnvelope};
use crate::ai::{AiRiskLevel, RemediationExecutionResult, RemediationPlan};
use crate::controller::task::PermissionMode;
use crate::event::SystemEvent;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HostState {
    pub host_id: String,
    pub role: String,
    #[serde(default)]
    pub normalized_role: String,
    pub hostname: String,
    pub ip: String,
    pub os: String,
    pub arch: String,
    pub agent_version: String,
    pub status: AgentStatus,
    pub registered_at: u64,
    pub last_heartbeat_at: Option<u64>,
    #[serde(default)]
    pub uptime_secs: Option<u64>,
    pub last_event_at: Option<u64>,
    pub risk_level: AiRiskLevel,
    pub event_count: u64,
    pub warning_count: u64,
    pub critical_count: u64,
    #[serde(default)]
    pub latest_metrics: Option<HostLatestMetrics>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct HostLatestMetrics {
    pub cpu_usage: Option<f64>,
    pub memory_usage: Option<f64>,
    pub memory_total_kb: Option<f64>,
    pub memory_used_kb: Option<f64>,
    pub disk_usage: Option<f64>,
    pub disk_used_bytes: Option<f64>,
    pub disk_total_bytes: Option<f64>,
    pub fd_used: Option<f64>,
    pub fd_usage: Option<f64>,
    pub zombie_count: Option<f64>,
    pub process_count: Option<f64>,
    pub thread_count: Option<f64>,
    pub iodelay_busy_percent: Option<f64>,
    pub updated_at: Option<String>,
    #[serde(default)]
    pub raw_metrics: BTreeMap<String, f64>,
}

impl HostLatestMetrics {
    pub fn update_metric(&mut self, name: &str, value: f64, updated_at: u64) {
        if !value.is_finite() {
            return;
        }
        match name {
            "cpu.usage" => self.cpu_usage = Some(value),
            "memory.usage" | "memory.avg_usage" => self.memory_usage = Some(value),
            "memory.total_kb" => self.memory_total_kb = Some(value),
            "memory.used_kb" => self.memory_used_kb = Some(value),
            "disk.usage" => self.disk_usage = Some(value),
            "disk.used_bytes" => self.disk_used_bytes = Some(value),
            "disk.total_bytes" => self.disk_total_bytes = Some(value),
            "fd.used" => self.fd_used = Some(value),
            "fd.usage" => self.fd_usage = Some(value),
            "zombie.count" => self.zombie_count = Some(value),
            "process.count" => self.process_count = Some(value),
            "thread.count" => self.thread_count = Some(value),
            "iodelay.busy_percent" => self.iodelay_busy_percent = Some(value),
            _ => {}
        }
        self.updated_at = Some(updated_at.to_string());
        self.raw_metrics.insert(name.to_string(), value);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Incident {
    pub incident_id: String,
    pub title: String,
    pub risk_level: AiRiskLevel,
    pub affected_hosts: Vec<String>,
    pub event_types: Vec<String>,
    pub summary: String,
    pub evidence: Vec<String>,
    pub created_at: u64,
    pub updated_at: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FleetSummary {
    pub total_hosts: usize,
    pub online_hosts: usize,
    pub offline_hosts: usize,
    pub degraded_hosts: usize,
    pub warning_count: u64,
    pub critical_count: u64,
    pub latest_event_count: usize,
    pub top_risk_hosts: Vec<HostState>,
    pub recent_incidents: Vec<Incident>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RegisterResponse {
    pub accepted: bool,
    pub host_id: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HeartbeatResponse {
    pub accepted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EventIngestResponse {
    pub accepted: bool,
    pub event_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HealthResponse {
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ErrorResponse {
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ControllerStatus {
    pub status: String,
    pub bind: String,
    pub dashboard_url: String,
    pub dashboard_enabled: bool,
    pub dry_run_only: bool,
    pub permission_mode: PermissionMode,
    pub ssh_executor_enabled: bool,
    pub agent_executor_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DashboardInfo {
    pub title: String,
    pub dashboard_url: String,
    pub refresh_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RemediationDryRunRequest {
    pub host_id: String,
    pub event_id: Option<String>,
    pub event: Option<SystemEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RemediationDryRunResponse {
    pub host_id: String,
    pub event_type: String,
    pub plan: RemediationPlan,
    pub execution_result: RemediationExecutionResult,
    pub dry_run: bool,
    pub allowed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EventListResponse {
    pub events: Vec<EventEnvelope>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_latest_metrics_serializes_known_and_raw_metrics() {
        let mut metrics = HostLatestMetrics::default();
        metrics.update_metric("cpu.usage", 12.5, 100);
        metrics.update_metric("memory.avg_usage", 44.2, 101);
        metrics.update_metric("custom.metric", 7.0, 102);

        let value = serde_json::to_value(&metrics).expect("serialize metrics");
        assert_eq!(value["cpu_usage"], 12.5);
        assert_eq!(value["memory_usage"], 44.2);
        assert_eq!(value["updated_at"], "102");
        assert_eq!(value["raw_metrics"]["custom.metric"], 7.0);
    }
}
