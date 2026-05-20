use std::collections::VecDeque;

use uuid::Uuid;

use crate::agent::EventEnvelope;
use crate::ai::{AiRiskLevel, risk_rank};
use crate::controller::event_store::{event_risk, max_risk};
use crate::controller::models::Incident;

const INCIDENT_MERGE_WINDOW_SECS: u64 = 300;
const INCIDENT_EVIDENCE_LIMIT: usize = 20;

pub fn upsert_incident(
    incidents: &mut VecDeque<Incident>,
    retention_limit: usize,
    envelope: &EventEnvelope,
    now: u64,
) {
    let risk = event_risk(envelope);
    if risk_rank(&risk) < risk_rank(&AiRiskLevel::High) {
        return;
    }

    if let Some(existing) = incidents.iter_mut().rev().find(|incident| {
        incident.status == "open"
            && incident
                .event_types
                .iter()
                .any(|item| item == &envelope.event.event_type)
            && now.saturating_sub(incident.updated_at) <= INCIDENT_MERGE_WINDOW_SECS
    }) {
        merge_incident(existing, envelope, risk, now);
    } else {
        incidents.push_back(new_incident(envelope, risk, now));
    }

    while incidents.len() > retention_limit {
        let _ = incidents.pop_front();
    }
}

fn new_incident(envelope: &EventEnvelope, risk: AiRiskLevel, now: u64) -> Incident {
    Incident {
        incident_id: format!("incident-{}", Uuid::new_v4()),
        title: incident_title(
            &risk,
            &envelope.event.event_type,
            &[envelope.host_id.clone()],
        ),
        risk_level: risk.clone(),
        affected_hosts: vec![envelope.host_id.clone()],
        event_types: vec![envelope.event.event_type.clone()],
        summary: incident_summary(
            &risk,
            &envelope.event.event_type,
            &[envelope.host_id.clone()],
        ),
        evidence: incident_evidence(envelope),
        created_at: now,
        updated_at: now,
        status: "open".to_string(),
    }
}

fn merge_incident(incident: &mut Incident, envelope: &EventEnvelope, risk: AiRiskLevel, now: u64) {
    if !incident
        .affected_hosts
        .iter()
        .any(|host| host == &envelope.host_id)
    {
        incident.affected_hosts.push(envelope.host_id.clone());
        incident.affected_hosts.sort();
    }
    if !incident
        .event_types
        .iter()
        .any(|event_type| event_type == &envelope.event.event_type)
    {
        incident.event_types.push(envelope.event.event_type.clone());
        incident.event_types.sort();
    }
    incident.risk_level = max_risk(&incident.risk_level, &risk);
    let primary_event_type = match incident.event_types.first() {
        Some(value) => value.clone(),
        None => envelope.event.event_type.clone(),
    };
    incident.title = incident_title(
        &incident.risk_level,
        &primary_event_type,
        &incident.affected_hosts,
    );
    incident.summary = incident_summary(
        &incident.risk_level,
        &primary_event_type,
        &incident.affected_hosts,
    );
    for evidence in incident_evidence(envelope) {
        if incident.evidence.len() >= INCIDENT_EVIDENCE_LIMIT {
            break;
        }
        if !incident.evidence.iter().any(|item| item == &evidence) {
            incident.evidence.push(evidence);
        }
    }
    incident.updated_at = now;
}

fn incident_title(risk: &AiRiskLevel, event_type: &str, hosts: &[String]) -> String {
    let event_label = event_type.replace('_', " ");
    if hosts.len() > 1 {
        format!("Fleet-wide {event_label} across {} hosts", hosts.len())
    } else {
        let host = match hosts.first() {
            Some(value) => value.as_str(),
            None => "unknown-host",
        };
        format!("{risk:?} {event_label} on {host}")
    }
}

fn incident_summary(risk: &AiRiskLevel, event_type: &str, hosts: &[String]) -> String {
    let host_list = hosts.join(", ");
    format!("{risk:?} incident for event_type={event_type}; affected_hosts={host_list}")
}

fn incident_evidence(envelope: &EventEnvelope) -> Vec<String> {
    let mut evidence = vec![
        format!("host_id={}", envelope.host_id),
        format!("event_id={}", envelope.event.id),
        format!("event_type={}", envelope.event.event_type),
        format!("severity={:?}", envelope.event.severity),
    ];
    evidence.extend(envelope.event.evidence.iter().take(6).cloned());
    if let Some(report) = &envelope.ai_report {
        evidence.push(format!("ai_risk_level={:?}", report.risk_level));
        evidence.extend(report.evidence.iter().take(6).cloned());
    }
    evidence
}
