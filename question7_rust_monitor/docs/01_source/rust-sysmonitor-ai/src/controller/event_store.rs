use std::collections::VecDeque;

use crate::agent::EventEnvelope;
use crate::ai::{AiRiskLevel, risk_rank};
use crate::event::Severity;

pub fn trim_events(events: &mut VecDeque<EventEnvelope>, limit: usize) {
    while events.len() > limit {
        let _ = events.pop_front();
    }
}

pub fn event_risk(envelope: &EventEnvelope) -> AiRiskLevel {
    if let Some(report) = &envelope.ai_report {
        return report.risk_level.clone();
    }
    match envelope.event.severity {
        Severity::Critical => AiRiskLevel::Critical,
        Severity::Warning => AiRiskLevel::Medium,
        Severity::Info => AiRiskLevel::Low,
    }
}

pub fn max_risk(left: &AiRiskLevel, right: &AiRiskLevel) -> AiRiskLevel {
    if risk_rank(right) > risk_rank(left) {
        right.clone()
    } else {
        left.clone()
    }
}

pub fn is_warning(envelope: &EventEnvelope) -> bool {
    matches!(envelope.event.severity, Severity::Warning)
}

pub fn is_critical(envelope: &EventEnvelope) -> bool {
    matches!(envelope.event.severity, Severity::Critical)
}
