use std::fs;
use std::path::Path;

use rust_sysmonitor_ai::ai::explanation::explain_event_file;
use rust_sysmonitor_ai::ai::{AiRiskLevel, TrendDirection, analyze_event};
use rust_sysmonitor_ai::config::{AllowlistActionConfig, RemediationConfig};
use rust_sysmonitor_ai::event::SystemEvent;
use rust_sysmonitor_ai::remediate::action::{
    RemediationAction, RemediationActionRisk, RemediationMode, RemediationPlan,
};
use rust_sysmonitor_ai::remediate::allowlist::command_is_safe;
use rust_sysmonitor_ai::remediate::executor::{execute_plan, execute_remediation_file};
use rust_sysmonitor_ai::remediate::plan_remediation;

fn fixture(name: &str) -> SystemEvent {
    let path = Path::new("tests/fixtures").join(name);
    let content = fs::read_to_string(path).expect("fixture readable");
    serde_json::from_str(&content).expect("fixture parses")
}

#[test]
fn explain_fixture_outputs_ai_report_fields() {
    let report = explain_event_file(Path::new("tests/fixtures/high_cpu_event.json"))
        .expect("explain high cpu");
    assert!(!report.diagnosis.is_empty());
    assert!(!report.root_cause.is_empty());
    assert_eq!(report.risk_level, AiRiskLevel::Medium);
    assert!(!report.explanation.is_empty());
}

#[test]
fn analyze_reports_expected_risk_levels() {
    let cases = [
        ("high_memory_event.json", AiRiskLevel::High),
        ("high_disk_event.json", AiRiskLevel::Critical),
        ("inode_high_event.json", AiRiskLevel::Critical),
        ("process_down_event.json", AiRiskLevel::Critical),
        ("fd_high_event.json", AiRiskLevel::High),
        ("zombie_high_event.json", AiRiskLevel::High),
        ("file_deleted_event.json", AiRiskLevel::Medium),
        ("iodelay_high_event.json", AiRiskLevel::High),
        ("custom_failed_event.json", AiRiskLevel::Medium),
    ];

    for (name, risk) in cases {
        let report = analyze_event(&fixture(name), None).expect("analyze event");
        assert_eq!(report.risk_level, risk, "{name}");
        assert!(report.confidence > 0.0);
        assert!(report.suggested_actions.len() >= 2);
    }
}

#[test]
fn analyze_trend_for_high_event_is_rising() {
    let report = analyze_event(&fixture("high_disk_event.json"), None).expect("analyze");
    let trend = report.trend.expect("trend");
    assert_eq!(trend.direction, TrendDirection::Rising);
}

#[test]
fn root_cause_and_suggestions_are_safe() {
    let memory = analyze_event(&fixture("high_memory_event.json"), None).expect("memory");
    assert!(memory.root_cause.contains("内存"));
    assert!(
        memory
            .suggested_actions
            .iter()
            .any(|action| action.contains("不自动 kill"))
    );

    let network = analyze_event(&fixture("network_down_event.json"), None).expect("network");
    assert!(
        network
            .suggested_actions
            .iter()
            .any(|action| action.contains("不自动修改真实网卡"))
    );
}

#[test]
fn remediation_policy_allows_only_specific_allowlist_actions() {
    let config = RemediationConfig::default();
    let process_plan = plan_remediation(&fixture("process_down_event.json"), &config);
    assert!(process_plan.allowed);
    assert_eq!(process_plan.actions[0].name, "restart_demo_worker");

    let disk_plan = plan_remediation(&fixture("high_disk_event.json"), &config);
    assert!(disk_plan.allowed);
    assert_eq!(disk_plan.actions[0].name, "cleanup_test_disk_fill");

    let fd_plan = plan_remediation(&fixture("fd_high_event.json"), &config);
    assert!(!fd_plan.allowed);
    assert!(fd_plan.actions.is_empty());
}

#[test]
fn shell_injection_patterns_are_unsafe() {
    assert!(!command_is_safe("rm;id", &[]));
    assert!(!command_is_safe(
        "systemctl",
        &["restart".to_string(), "a && b".to_string()]
    ));
    assert!(command_is_safe(
        "systemctl",
        &["status".to_string(), "demo.service".to_string()]
    ));
}

#[test]
fn remediate_fixture_dry_run_outputs_plan_and_does_not_execute() {
    for name in [
        "process_down_event.json",
        "high_disk_event.json",
        "custom_failed_event.json",
    ] {
        let path = Path::new("tests/fixtures").join(name);
        let output = execute_remediation_file(&path, true).expect("dry-run remediation");
        assert!(!output.executed, "{name}");
        assert!(!output.execution_result.executed, "{name}");
        assert!(!output.safety_checks.is_empty(), "{name}");
        assert!(!output.explanation.is_empty(), "{name}");
        assert!(!output.verifier_result.verified, "{name}");
    }
}

#[test]
fn invalid_event_json_returns_error() {
    assert!(explain_event_file(Path::new("tests/fixtures/invalid_event.json")).is_err());
}

#[test]
fn executor_rejects_non_allowlist_real_execution() {
    let mut config = RemediationConfig::default();
    config.mode = "auto".to_string();
    config.allowlist.clear();
    let plan = RemediationPlan {
        plan_id: "p".to_string(),
        event_type: "unknown".to_string(),
        mode: RemediationMode::Auto,
        allowed: false,
        actions: vec![RemediationAction {
            name: "bad".to_string(),
            command: "rm".to_string(),
            args: vec!["-f".to_string(), "/tmp/unknown".to_string()],
            risk: RemediationActionRisk::High,
            requires_root: false,
            dry_run: false,
            allowed_by_policy: false,
        }],
        safety_checks: Vec::new(),
        expected_result: "none".to_string(),
        rollback_hint: "none".to_string(),
        reason: "not allowlisted".to_string(),
    };
    let result = execute_plan(&plan, false, &config).expect("execute plan");
    assert!(!result.executed);
    assert!(!result.allowed);
}

#[test]
fn allowlist_exact_match_required() {
    let mut config = RemediationConfig::default();
    config.allowlist = vec![AllowlistActionConfig {
        name: "cleanup_test_disk_fill".to_string(),
        event_type: "disk_usage_high".to_string(),
        command: "rm".to_string(),
        args: vec![
            "-f".to_string(),
            "/mnt/sysmonitor-disk-test/fill.bin".to_string(),
        ],
        requires_root: false,
        risk: "medium".to_string(),
        rollback_hint: "none".to_string(),
        timeout_secs: 10,
    }];
    let mut event = fixture("high_disk_event.json");
    event.evidence = vec!["mount path: /".to_string()];
    event.metrics.clear();
    let plan = plan_remediation(&event, &config);
    assert!(!plan.allowed);
}
