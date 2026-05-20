use std::fs;
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::ai::{AiAnalysisReport, AiContext, AiRiskLevel, analyze_event};
use crate::config::RemediationConfig;
use crate::error::{MonitorError, Result};
use crate::event::SystemEvent;
use crate::remediate::action::{
    RemediationExecutionResult, RemediationMode, RemediationPlan, command_line, mode_from_str,
};
use crate::remediate::allowlist::{
    action_matches_allowlist, command_is_safe, find_allowlist_entry,
};
use crate::remediate::rollback::{VerificationResult, verify_after_action};

const OUTPUT_SNIPPET_LIMIT: usize = 2_048;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemediationCliOutput {
    pub event_type: String,
    pub risk_level: AiRiskLevel,
    pub analysis: AiAnalysisReport,
    pub plan: RemediationPlan,
    pub execution_result: RemediationExecutionResult,
    pub dry_run: bool,
    pub allowed: bool,
    pub would_execute: Vec<String>,
    pub executed: bool,
    pub safety_checks: Vec<String>,
    pub explanation: String,
    pub verifier_result: VerificationResult,
}

#[derive(Debug, Deserialize)]
struct RemediationFile {
    remediation: RemediationConfig,
}

pub fn execute_remediation_file(path: &Path, dry_run: bool) -> Result<RemediationCliOutput> {
    let content = fs::read_to_string(path).map_err(|err| {
        MonitorError::RemediationError(format!(
            "failed to read event file {}: {err}",
            path.display()
        ))
    })?;
    let event: SystemEvent = serde_json::from_str(&content)?;
    let config = load_remediation_config();
    let context = AiContext {
        remediation: Some(config.clone()),
        ..AiContext::default()
    };
    let analysis = analyze_event(&event, Some(&context))?;
    let plan = match analysis.remediation_plan.clone() {
        Some(plan) => plan,
        None => crate::remediate::plan_remediation(&event, &config),
    };
    let execution_result = execute_plan(&plan, dry_run, &config)?;
    let verifier_result = verify_after_action(&event, &plan);

    Ok(RemediationCliOutput {
        event_type: event.event_type.clone(),
        risk_level: analysis.risk_level.clone(),
        analysis: analysis.clone(),
        plan: plan.clone(),
        dry_run,
        allowed: execution_result.allowed,
        would_execute: execution_result.would_execute.clone(),
        executed: execution_result.executed,
        safety_checks: execution_result.safety_checks.clone(),
        explanation: execution_result.explanation.clone(),
        verifier_result,
        execution_result,
    })
}

pub fn execute_plan(
    plan: &RemediationPlan,
    dry_run: bool,
    config: &RemediationConfig,
) -> Result<RemediationExecutionResult> {
    let mut result = RemediationExecutionResult {
        plan_id: plan.plan_id.clone(),
        dry_run,
        allowed: plan.allowed,
        executed: false,
        would_execute: plan.actions.iter().map(command_line).collect(),
        executed_actions: Vec::new(),
        rejected_actions: Vec::new(),
        safety_checks: plan.safety_checks.clone(),
        stdout: Vec::new(),
        stderr: Vec::new(),
        exit_codes: Vec::new(),
        explanation: String::new(),
    };

    if dry_run {
        result.explanation =
            "dry-run requested; no command was executed. would_execute lists the planned actions."
                .to_string();
        return Ok(result);
    }

    if !matches!(mode_from_str(&config.mode), RemediationMode::Auto) {
        result.allowed = false;
        result.rejected_actions = result.would_execute.clone();
        result.explanation =
            "remediation.mode is not auto; real command execution is refused".to_string();
        return Ok(result);
    }

    for action in &plan.actions {
        let command_line = command_line(action);
        if !action_matches_allowlist(action, &plan.event_type, config) {
            result.allowed = false;
            result.rejected_actions.push(command_line);
            continue;
        }
        if !command_is_safe(&action.command, &action.args) {
            result.allowed = false;
            result.rejected_actions.push(command_line);
            continue;
        }
        let timeout = match find_allowlist_entry(&action.name, &plan.event_type, config) {
            Some(entry) => entry.timeout_secs,
            None => 10,
        };
        let command_result = run_action_command(&action.command, &action.args, timeout);
        result.stdout.push(command_result.stdout);
        result.stderr.push(command_result.stderr);
        result.exit_codes.push(command_result.exit_code);
        if command_result.executed {
            result.executed_actions.push(command_line);
            result.executed = true;
        } else {
            result.rejected_actions.push(command_line);
        }
    }

    result.explanation = if result.executed {
        "allowlist checks passed and at least one action was executed".to_string()
    } else {
        "no action was executed because policy checks failed or command execution failed"
            .to_string()
    };
    Ok(result)
}

fn load_remediation_config() -> RemediationConfig {
    let path = Path::new("config/remediation.toml");
    let Ok(content) = fs::read_to_string(path) else {
        return RemediationConfig::default();
    };
    match toml::from_str::<RemediationFile>(&content) {
        Ok(file) => file.remediation,
        Err(_) => RemediationConfig::default(),
    }
}

struct CommandRunResult {
    executed: bool,
    stdout: String,
    stderr: String,
    exit_code: i32,
}

fn run_action_command(command: &str, args: &[String], timeout_secs: u64) -> CommandRunResult {
    let started = Instant::now();
    let timeout = Duration::from_secs(timeout_secs);
    let mut child = match Command::new(command)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(err) => {
            return CommandRunResult {
                executed: false,
                stdout: String::new(),
                stderr: format!("spawn failed: {err}"),
                exit_code: -1,
            };
        }
    };

    loop {
        match child.try_wait() {
            Ok(Some(_status)) => {
                return collect_output(child, true);
            }
            Ok(None) if started.elapsed() >= timeout => {
                let _kill_result = child.kill();
                return collect_output(child, false);
            }
            Ok(None) => thread::sleep(Duration::from_millis(10)),
            Err(err) => {
                return CommandRunResult {
                    executed: false,
                    stdout: String::new(),
                    stderr: format!("wait failed: {err}"),
                    exit_code: -1,
                };
            }
        }
    }
}

fn collect_output(child: std::process::Child, executed: bool) -> CommandRunResult {
    match child.wait_with_output() {
        Ok(output) => CommandRunResult {
            executed,
            stdout: truncate_snippet(&output.stdout),
            stderr: truncate_snippet(&output.stderr),
            exit_code: match output.status.code() {
                Some(code) => code,
                None => -1,
            },
        },
        Err(err) => CommandRunResult {
            executed: false,
            stdout: String::new(),
            stderr: format!("output collection failed: {err}"),
            exit_code: -1,
        },
    }
}

fn truncate_snippet(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let mut snippet = text.chars().take(OUTPUT_SNIPPET_LIMIT).collect::<String>();
    if text.chars().count() > OUTPUT_SNIPPET_LIMIT {
        snippet.push_str("...<truncated>");
    }
    snippet
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AllowlistActionConfig;
    use crate::remediate::action::{RemediationAction, RemediationActionRisk, RemediationMode};

    fn plan() -> RemediationPlan {
        RemediationPlan {
            plan_id: "p1".to_string(),
            event_type: "custom_monitor_failed".to_string(),
            mode: RemediationMode::Suggest,
            allowed: true,
            actions: vec![RemediationAction {
                name: "recover_custom_fail".to_string(),
                command: "rm".to_string(),
                args: vec!["-f".to_string(), "/tmp/sysmonitor-custom-fail".to_string()],
                risk: RemediationActionRisk::Low,
                requires_root: false,
                dry_run: true,
                allowed_by_policy: true,
            }],
            safety_checks: vec!["check".to_string()],
            expected_result: "expected".to_string(),
            rollback_hint: "rollback".to_string(),
            reason: "reason".to_string(),
        }
    }

    #[test]
    fn dry_run_never_executes() {
        let result = execute_plan(&plan(), true, &RemediationConfig::default()).expect("execute");
        assert!(!result.executed);
        assert_eq!(result.would_execute.len(), 1);
    }

    #[test]
    fn suggest_mode_refuses_real_execution() {
        let result = execute_plan(&plan(), false, &RemediationConfig::default()).expect("execute");
        assert!(!result.executed);
        assert!(!result.allowed);
    }

    #[test]
    fn non_allowlist_is_rejected() {
        let mut config = RemediationConfig::default();
        config.mode = "auto".to_string();
        config.allowlist.clear();
        let result = execute_plan(&plan(), false, &config).expect("execute");
        assert!(!result.executed);
        assert_eq!(result.rejected_actions.len(), 1);
    }

    #[test]
    fn invalid_command_returns_structured_error() {
        let mut config = RemediationConfig::default();
        config.mode = "auto".to_string();
        config.allowlist = vec![AllowlistActionConfig {
            name: "recover_custom_fail".to_string(),
            event_type: "custom_monitor_failed".to_string(),
            command: "/tmp/not-a-real-command-stage4".to_string(),
            args: vec!["-f".to_string(), "/tmp/sysmonitor-custom-fail".to_string()],
            requires_root: false,
            risk: "low".to_string(),
            rollback_hint: "none".to_string(),
            timeout_secs: 1,
        }];
        let mut plan = plan();
        plan.actions[0].command = "/tmp/not-a-real-command-stage4".to_string();
        let result = execute_plan(&plan, false, &config).expect("execute");
        assert!(!result.executed);
        assert!(
            result
                .stderr
                .iter()
                .any(|line| line.contains("spawn failed"))
        );
    }

    #[test]
    fn truncates_stdout_stderr() {
        let bytes = vec![b'a'; OUTPUT_SNIPPET_LIMIT + 1];
        assert!(truncate_snippet(&bytes).ends_with("...<truncated>"));
    }
}
