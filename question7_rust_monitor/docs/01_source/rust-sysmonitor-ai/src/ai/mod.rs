pub mod anomaly;
pub mod explanation;
pub mod feature;
pub mod policy;
pub mod root_cause;
pub mod trend;

use serde::{Deserialize, Serialize};

use crate::ai::anomaly::classify_anomaly;
use crate::ai::explanation::generate_explanation;
use crate::ai::policy::suggest_actions;
use crate::ai::root_cause::infer_root_cause;
use crate::ai::trend::analyze_trend;
use crate::config::RemediationConfig;
use crate::error::Result;
use crate::event::SystemEvent;
pub use crate::remediate::action::{
    RemediationAction, RemediationActionRisk, RemediationExecutionResult, RemediationMode,
    RemediationPlan,
};
use crate::remediate::plan_remediation;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum AiRiskLevel {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiFinding {
    pub finding_type: String,
    pub severity: AiRiskLevel,
    pub title: String,
    pub description: String,
    pub evidence: Vec<String>,
    pub confidence: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum TrendDirection {
    Rising,
    Falling,
    Stable,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TrendSignal {
    pub metric_name: String,
    pub direction: TrendDirection,
    pub slope: f64,
    pub confidence: f64,
    pub prediction: String,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiAnalysisReport {
    pub event_id: String,
    pub event_type: String,
    pub source: String,
    pub risk_level: AiRiskLevel,
    pub confidence: f64,
    pub diagnosis: String,
    pub root_cause: String,
    pub trend: Option<TrendSignal>,
    pub findings: Vec<AiFinding>,
    pub evidence: Vec<String>,
    pub suggested_actions: Vec<String>,
    pub remediation_plan: Option<RemediationPlan>,
    pub explanation: String,
    pub generated_at: u64,
}

#[derive(Debug, Clone, Default)]
pub struct AiContext {
    pub recent_events: Vec<SystemEvent>,
    pub host_id: Option<String>,
    pub role: Option<String>,
    pub config_summary: Option<String>,
    pub remediation: Option<RemediationConfig>,
}

pub fn analyze_event(event: &SystemEvent, context: Option<&AiContext>) -> Result<AiAnalysisReport> {
    let finding = classify_anomaly(event);
    let risk_level = finding.severity.clone();
    let confidence = finding.confidence;
    let trend = analyze_trend(event, context.map(|ctx| ctx.recent_events.as_slice()));
    let root_cause = infer_root_cause(event);
    let suggested_actions = suggest_actions(event, &risk_level);
    let remediation_config = match context.and_then(|ctx| ctx.remediation.clone()) {
        Some(config) => config,
        None => RemediationConfig::default(),
    };
    let remediation_plan = Some(plan_remediation(event, &remediation_config));
    let evidence = merged_evidence(event, &finding);
    let diagnosis = diagnosis_for_event(event, &risk_level);
    let generated_at = crate::event::alert::current_timestamp_secs();
    let explanation = generate_explanation(
        event,
        &risk_level,
        &diagnosis,
        &root_cause,
        &evidence,
        &suggested_actions,
        remediation_plan.as_ref(),
    );

    Ok(AiAnalysisReport {
        event_id: event.id.clone(),
        event_type: event.event_type.clone(),
        source: event.source.clone(),
        risk_level,
        confidence,
        diagnosis,
        root_cause,
        trend,
        findings: vec![finding],
        evidence,
        suggested_actions,
        remediation_plan,
        explanation,
        generated_at,
    })
}

fn merged_evidence(event: &SystemEvent, finding: &AiFinding) -> Vec<String> {
    let mut evidence = Vec::new();
    evidence.extend(event.evidence.iter().cloned());
    evidence.extend(finding.evidence.iter().cloned());
    if event.metrics.is_empty() {
        evidence.push("event has no metric snapshots".to_string());
    } else {
        evidence.extend(event.metrics.iter().map(|metric| {
            format!(
                "metric {}={} {} labels={:?}",
                metric.name, metric.value, metric.unit, metric.labels
            )
        }));
    }
    evidence
}

fn diagnosis_for_event(event: &SystemEvent, risk: &AiRiskLevel) -> String {
    let risk_label = format!("{risk:?}");
    match event.event_type.as_str() {
        "cpu_usage_high" => format!("CPU usage alarm classified as {risk_label} risk"),
        "memory_usage_high" => format!("Memory pressure alarm classified as {risk_label} risk"),
        "disk_usage_high" => format!("Disk capacity alarm classified as {risk_label} risk"),
        "inode_usage_high" => format!("Inode capacity alarm classified as {risk_label} risk"),
        "fd_usage_high" => format!("File descriptor usage alarm classified as {risk_label} risk"),
        "iodelay_high" => format!("Disk I/O delay alarm classified as {risk_label} risk"),
        "process_watch_down" | "process_down" => {
            format!("Watched process availability alarm classified as {risk_label} risk")
        }
        "zombie_process_high" => {
            format!("Zombie process alarm classified as {risk_label} risk")
        }
        event_type if event_type.contains("recovered") => {
            format!("Recovery event classified as {risk_label} risk")
        }
        event_type => format!(
            "{} reported {}; local AI-lite classified it as {risk_label} risk",
            event.source, event_type
        ),
    }
}

pub fn risk_rank(level: &AiRiskLevel) -> u8 {
    match level {
        AiRiskLevel::Low => 1,
        AiRiskLevel::Medium => 2,
        AiRiskLevel::High => 3,
        AiRiskLevel::Critical => 4,
    }
}
