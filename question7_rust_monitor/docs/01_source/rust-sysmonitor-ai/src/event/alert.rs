use serde::{Deserialize, Serialize};

use crate::event::metric::MetricSnapshot;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum Severity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SystemEvent {
    pub id: String,
    pub source: String,
    pub event_type: String,
    pub severity: Severity,
    pub message: String,
    pub metrics: Vec<MetricSnapshot>,
    pub evidence: Vec<String>,
    pub timestamp: u64,
}

impl SystemEvent {
    pub fn info(source: &str, event_type: &str, message: &str) -> Self {
        let timestamp = current_timestamp_secs();
        Self {
            id: format!("{source}-{event_type}-{timestamp}"),
            source: source.to_string(),
            event_type: event_type.to_string(),
            severity: Severity::Info,
            message: message.to_string(),
            metrics: Vec::new(),
            evidence: Vec::new(),
            timestamp,
        }
    }
}

pub fn current_timestamp_secs() -> u64 {
    match std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        Ok(duration) => duration.as_secs(),
        Err(_) => 0,
    }
}
