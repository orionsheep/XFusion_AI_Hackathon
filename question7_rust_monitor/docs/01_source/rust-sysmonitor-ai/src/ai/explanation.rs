use std::fs;
use std::path::Path;

use crate::ai::{AiAnalysisReport, AiRiskLevel, analyze_event};
use crate::error::{MonitorError, Result};
use crate::event::SystemEvent;
use crate::remediate::action::RemediationPlan;

pub fn explain_event_file(path: &Path) -> Result<AiAnalysisReport> {
    let event = read_event_file(path).map_err(|err| {
        MonitorError::AiError(format!(
            "failed to analyze event file {}: {err}",
            path.display()
        ))
    })?;
    analyze_event(&event, None)
}

pub fn read_event_file(path: &Path) -> Result<SystemEvent> {
    let content = fs::read_to_string(path).map_err(|err| {
        MonitorError::AiError(format!(
            "failed to read event file {}: {err}",
            path.display()
        ))
    })?;
    serde_json::from_str(&content).map_err(MonitorError::from)
}

pub fn generate_explanation(
    _event: &SystemEvent,
    risk_level: &AiRiskLevel,
    diagnosis: &str,
    root_cause: &str,
    evidence: &[String],
    suggested_actions: &[String],
    remediation_plan: Option<&RemediationPlan>,
) -> String {
    let evidence_summary = if evidence.is_empty() {
        "事件没有提供 evidence；以下结论仅来自事件类型、severity 和 metrics。".to_string()
    } else {
        format!(
            "关键证据包括：{}。",
            evidence
                .iter()
                .take(4)
                .cloned()
                .collect::<Vec<_>>()
                .join("；")
        )
    };
    let first_action = match suggested_actions.first() {
        Some(action) => action.clone(),
        None => "先保留现场并人工检查事件证据。".to_string(),
    };
    let remediation_text = match remediation_plan {
        Some(plan) if plan.allowed => format!(
            "处置计划命中 allowlist，但默认仍以 dry-run/suggest 为主；plan_id={}。",
            plan.plan_id
        ),
        Some(plan) => format!(
            "自动处置未被允许：{}。Stage 4 不会绕过 allowlist 执行命令。",
            plan.reason
        ),
        None => "当前事件没有生成自动处置计划。".to_string(),
    };

    format!(
        "系统检测到 {}，风险等级为 {:?}。{} {} 这是基于本地 AI-lite 规则、指标和证据链的判断，不调用外部 LLM。建议先执行：{} {}",
        diagnosis, risk_level, evidence_summary, root_cause, first_action, remediation_text
    )
}
