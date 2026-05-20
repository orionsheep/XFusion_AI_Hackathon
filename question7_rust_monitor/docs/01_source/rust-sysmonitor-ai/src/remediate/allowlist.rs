use crate::config::validate::contains_shell_control;
use crate::config::{AllowlistActionConfig, RemediationConfig};
use crate::remediate::action::{RemediationAction, risk_from_str};

pub fn action_matches_allowlist(
    action: &RemediationAction,
    event_type: &str,
    config: &RemediationConfig,
) -> bool {
    config
        .allowlist
        .iter()
        .any(|entry| allowlist_entry_matches(action, event_type, entry))
}

pub fn allowlist_entry_matches(
    action: &RemediationAction,
    event_type: &str,
    entry: &AllowlistActionConfig,
) -> bool {
    allowlist_event_type_matches(&entry.event_type, event_type)
        && entry.name == action.name
        && entry.command == action.command
        && entry.args == action.args
        && entry.requires_root == action.requires_root
        && risk_from_str(&entry.risk) == action.risk
}

fn allowlist_event_type_matches(allowlist_event_type: &str, event_type: &str) -> bool {
    allowlist_event_type == event_type
        || (allowlist_event_type == "process_watch_down" && event_type == "process_down")
}

pub fn command_is_safe(command: &str, args: &[String]) -> bool {
    !contains_shell_control(command) && args.iter().all(|arg| !contains_shell_control(arg))
}

pub fn find_allowlist_entry<'a>(
    name: &str,
    event_type: &str,
    config: &'a RemediationConfig,
) -> Option<&'a AllowlistActionConfig> {
    config
        .allowlist
        .iter()
        .find(|entry| entry.name == name && entry.event_type == event_type)
}

pub fn safety_checks_for_action(action: &RemediationAction, event_type: &str) -> Vec<String> {
    vec![
        "dry-run is the default execution mode".to_string(),
        "command and args are executed directly without shell".to_string(),
        "command and args must not contain shell control characters".to_string(),
        "action must exactly match remediation allowlist before execution".to_string(),
        format!("event_type must match allowlist entry: {event_type}"),
        format!(
            "action '{}' allowed_by_policy={}",
            action.name, action.allowed_by_policy
        ),
    ]
}
