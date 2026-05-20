use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum RemediationMode {
    Suggest,
    DryRun,
    Auto,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum RemediationActionRisk {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemediationAction {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    pub risk: RemediationActionRisk,
    pub requires_root: bool,
    pub dry_run: bool,
    pub allowed_by_policy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemediationPlan {
    pub plan_id: String,
    pub event_type: String,
    pub mode: RemediationMode,
    pub allowed: bool,
    pub actions: Vec<RemediationAction>,
    pub safety_checks: Vec<String>,
    pub expected_result: String,
    pub rollback_hint: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemediationExecutionResult {
    pub plan_id: String,
    pub dry_run: bool,
    pub allowed: bool,
    pub executed: bool,
    pub would_execute: Vec<String>,
    pub executed_actions: Vec<String>,
    pub rejected_actions: Vec<String>,
    pub safety_checks: Vec<String>,
    pub stdout: Vec<String>,
    pub stderr: Vec<String>,
    pub exit_codes: Vec<i32>,
    pub explanation: String,
}

pub fn mode_from_str(value: &str) -> RemediationMode {
    match value.trim().to_ascii_lowercase().as_str() {
        "auto" => RemediationMode::Auto,
        "dryrun" | "dry-run" => RemediationMode::DryRun,
        _ => RemediationMode::Suggest,
    }
}

pub fn risk_from_str(value: &str) -> RemediationActionRisk {
    match value.trim().to_ascii_lowercase().as_str() {
        "low" => RemediationActionRisk::Low,
        "high" => RemediationActionRisk::High,
        "critical" => RemediationActionRisk::Critical,
        _ => RemediationActionRisk::Medium,
    }
}

pub fn command_line(action: &RemediationAction) -> String {
    let mut parts = vec![action.command.clone()];
    parts.extend(action.args.iter().cloned());
    parts.join(" ")
}
