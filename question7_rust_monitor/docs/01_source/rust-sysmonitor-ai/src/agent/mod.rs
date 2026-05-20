pub mod config;
pub mod heartbeat;
pub mod local_queue;
pub mod registration;
pub mod remote_action;
pub mod runner;
pub mod uploader;

use serde::{Deserialize, Serialize};

use crate::ai::AiAnalysisReport;
use crate::event::SystemEvent;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum AgentStatus {
    Online,
    Offline,
    Degraded,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AgentRegistration {
    pub host_id: String,
    pub role: String,
    pub hostname: String,
    pub ip: String,
    pub os: String,
    pub arch: String,
    pub agent_version: String,
    pub started_at: u64,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HeartbeatRequest {
    pub host_id: String,
    pub timestamp: u64,
    pub uptime_secs: u64,
    pub status: AgentStatus,
    pub collector_count: usize,
    pub last_event_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EventEnvelope {
    pub host_id: String,
    pub role: String,
    pub timestamp: u64,
    pub event: SystemEvent,
    pub ai_report: Option<AiAnalysisReport>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_registration_serializes() {
        let registration = AgentRegistration {
            host_id: "vm-1".to_string(),
            role: "app".to_string(),
            hostname: "vm-1".to_string(),
            ip: "127.0.0.1".to_string(),
            os: "linux".to_string(),
            arch: "x86_64".to_string(),
            agent_version: "0.1.0".to_string(),
            started_at: 1,
            tags: vec!["test".to_string()],
        };
        let json = serde_json::to_string(&registration).expect("serialize");
        assert!(json.contains("vm-1"));
    }

    #[test]
    fn heartbeat_serializes() {
        let heartbeat = HeartbeatRequest {
            host_id: "vm-1".to_string(),
            timestamp: 1,
            uptime_secs: 2,
            status: AgentStatus::Online,
            collector_count: 3,
            last_event_at: None,
        };
        let json = serde_json::to_string(&heartbeat).expect("serialize");
        assert!(json.contains("collector_count"));
    }

    #[test]
    fn event_envelope_serializes() {
        let envelope = EventEnvelope {
            host_id: "vm-1".to_string(),
            role: "app".to_string(),
            timestamp: 1,
            event: SystemEvent::info("test", "summary", "ok"),
            ai_report: None,
        };
        let json = serde_json::to_string(&envelope).expect("serialize");
        assert!(json.contains("summary"));
    }
}
