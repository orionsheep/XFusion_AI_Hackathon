pub mod action;
pub mod allowlist;
pub mod executor;
pub mod rollback;

use crate::config::{AllowlistActionConfig, RemediationConfig};
use crate::event::SystemEvent;
use crate::remediate::action::{
    RemediationAction, RemediationMode, RemediationPlan, command_line, mode_from_str, risk_from_str,
};
use crate::remediate::allowlist::{
    action_matches_allowlist, find_allowlist_entry, safety_checks_for_action,
};

pub fn plan_remediation(event: &SystemEvent, config: &RemediationConfig) -> RemediationPlan {
    let mode = mode_from_str(&config.mode);
    let mut actions = candidate_actions(event, config);
    for action in &mut actions {
        action.allowed_by_policy = action_matches_allowlist(action, &event.event_type, config);
        action.dry_run = !matches!(mode, RemediationMode::Auto);
    }

    let allowed = !actions.is_empty() && actions.iter().all(|action| action.allowed_by_policy);
    let mut safety_checks = vec![
        "default remediation mode is suggest/dry-run unless explicitly configured as auto"
            .to_string(),
        "no shell is used; command and args are executed directly".to_string(),
        "every executable action must exactly match remediation allowlist".to_string(),
        "dangerous generic kill, rm unknown path, and network modification actions are rejected"
            .to_string(),
    ];
    for action in &actions {
        safety_checks.extend(safety_checks_for_action(action, &event.event_type));
    }

    let (expected_result, rollback_hint, reason) = plan_text(event, &actions, allowed, &mode);

    RemediationPlan {
        plan_id: format!("plan-{}-{}", event.event_type, event.timestamp),
        event_type: event.event_type.clone(),
        mode,
        allowed,
        actions,
        safety_checks,
        expected_result,
        rollback_hint,
        reason,
    }
}

fn candidate_actions(event: &SystemEvent, config: &RemediationConfig) -> Vec<RemediationAction> {
    match event.event_type.as_str() {
        "process_watch_down" | "process_down" => allowlist_action(
            "restart_demo_worker",
            "process_watch_down",
            config,
            event.event_type.as_str(),
        ),
        "disk_usage_high" if event_contains(event, "/mnt/sysmonitor-disk-test") => {
            allowlist_action(
                "cleanup_test_disk_fill",
                "disk_usage_high",
                config,
                event.event_type.as_str(),
            )
        }
        "custom_monitor_failed" if event_contains(event, "/tmp/sysmonitor-custom-fail") => {
            allowlist_action(
                "recover_custom_fail",
                "custom_monitor_failed",
                config,
                event.event_type.as_str(),
            )
        }
        _ => Vec::new(),
    }
}

fn allowlist_action(
    name: &str,
    allowlist_event_type: &str,
    config: &RemediationConfig,
    actual_event_type: &str,
) -> Vec<RemediationAction> {
    match find_allowlist_entry(name, allowlist_event_type, config) {
        Some(entry) => vec![action_from_allowlist_entry(entry, actual_event_type)],
        None => Vec::new(),
    }
}

fn action_from_allowlist_entry(
    entry: &AllowlistActionConfig,
    actual_event_type: &str,
) -> RemediationAction {
    let mut action = RemediationAction {
        name: entry.name.clone(),
        command: entry.command.clone(),
        args: entry.args.clone(),
        risk: risk_from_str(&entry.risk),
        requires_root: entry.requires_root,
        dry_run: true,
        allowed_by_policy: false,
    };
    if entry.event_type == actual_event_type {
        action.allowed_by_policy = true;
    }
    action
}

fn event_contains(event: &SystemEvent, needle: &str) -> bool {
    if event.evidence.iter().any(|line| line.contains(needle)) {
        return true;
    }
    event.metrics.iter().any(|metric| {
        metric.labels.values().any(|value| value.contains(needle))
            || metric.name.contains(needle)
            || metric.unit.contains(needle)
    })
}

fn plan_text(
    event: &SystemEvent,
    actions: &[RemediationAction],
    allowed: bool,
    mode: &RemediationMode,
) -> (String, String, String) {
    if actions.is_empty() {
        return (
            "No automatic action is expected; operator review is required.".to_string(),
            "No rollback because no action is planned.".to_string(),
            rejection_reason(event),
        );
    }

    let commands = actions
        .iter()
        .map(command_line)
        .collect::<Vec<_>>()
        .join("; ");
    let mode_reason = match mode {
        RemediationMode::Auto => "mode=auto permits execution only after allowlist checks",
        RemediationMode::DryRun => "mode=dry-run prevents real execution",
        RemediationMode::Suggest => "mode=suggest prevents real execution",
    };
    let reason = if allowed {
        format!("planned action matches allowlist; {mode_reason}")
    } else {
        format!("planned action does not fully match allowlist; {mode_reason}")
    };
    (
        format!("Would run allowlisted action(s): {commands}"),
        rollback_hint_for_actions(actions),
        reason,
    )
}

fn rejection_reason(event: &SystemEvent) -> String {
    match event.event_type.as_str() {
        "disk_usage_high" => {
            "disk event is not a known test mount; automatic rm is refused".to_string()
        }
        "fd_usage_high" => {
            "FD high events only allow investigation; killing processes is refused".to_string()
        }
        "memory_usage_high" => {
            "memory high events only allow investigation; killing processes is refused".to_string()
        }
        "cpu_usage_high" => {
            "CPU high events only allow investigation; killing processes is refused".to_string()
        }
        "network_interface_down" => {
            "network events do not modify real interfaces automatically".to_string()
        }
        "zombie_process_high" => "zombie events require parent-process investigation".to_string(),
        _ => "no allowlisted remediation rule matched this event".to_string(),
    }
}

fn rollback_hint_for_actions(actions: &[RemediationAction]) -> String {
    if actions.is_empty() {
        return "No rollback because no action is planned.".to_string();
    }
    match actions[0].name.as_str() {
        "restart_demo_worker" => "systemctl status rust-sysmonitor-demo-worker.service".to_string(),
        "cleanup_test_disk_fill" => {
            "No rollback for file deletion; only allowed for test fill.bin".to_string()
        }
        "recover_custom_fail" => "touch /tmp/sysmonitor-custom-fail".to_string(),
        _ => "Use the rollback_hint from config/remediation.toml for the matched allowlist entry."
            .to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::{MetricSnapshot, SystemEvent};

    fn event(event_type: &str) -> SystemEvent {
        SystemEvent::info("test", event_type, "message")
    }

    #[test]
    fn plans_allowlisted_demo_worker_restart() {
        let event = event("process_watch_down");
        let plan = plan_remediation(&event, &RemediationConfig::default());
        assert!(plan.allowed);
        assert_eq!(plan.actions[0].name, "restart_demo_worker");
    }

    #[test]
    fn allows_test_disk_cleanup_but_rejects_root_mount() {
        let mut test_event = event("disk_usage_high");
        test_event.evidence = vec!["mount path: /mnt/sysmonitor-disk-test".to_string()];
        let test_plan = plan_remediation(&test_event, &RemediationConfig::default());
        assert!(test_plan.allowed);

        let mut root_event = event("disk_usage_high");
        root_event.evidence = vec!["mount path: /".to_string()];
        root_event.metrics = vec![MetricSnapshot::new("disk.usage", 99.0, "%", 1)];
        let root_plan = plan_remediation(&root_event, &RemediationConfig::default());
        assert!(!root_plan.allowed);
        assert!(root_plan.actions.is_empty());
    }

    #[test]
    fn rejects_non_actionable_events() {
        assert!(!plan_remediation(&event("fd_usage_high"), &RemediationConfig::default()).allowed);
        assert!(
            !plan_remediation(&event("memory_usage_high"), &RemediationConfig::default()).allowed
        );
        assert!(!plan_remediation(&event("unknown"), &RemediationConfig::default()).allowed);
    }
}
