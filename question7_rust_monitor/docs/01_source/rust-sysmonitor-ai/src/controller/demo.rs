use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use axum::Json;
use axum::body::Bytes;
use axum::extract::rejection::JsonRejection;
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::agent::EventEnvelope;
use crate::ai::analyze_event;
use crate::collectors::collector_by_name;
use crate::config::{
    AppConfig, CustomItemConfig, FileWatchPath, MountConfig, RemediationConfig, load_config,
};
use crate::controller::models::ControllerStatus;
use crate::controller::state::ControllerState;
use crate::error::{MonitorError, Result};
use crate::event::{Severity, SystemEvent};
use crate::remediate::executor::execute_plan;
use crate::remediate::plan_remediation;

const SSH_CONFIG: &str = "/home/xfusion/rust-sysmonitor-work/multi-host-lab/inventory/ssh_config";
const LIVE_FLEET_CONTROLLER_BASE: &str = "http://192.168.150.10:8080";
const COMMAND_OUTPUT_LIMIT: usize = 4096;

#[derive(Debug, Serialize)]
pub struct DemoApiResponse<T> {
    pub ok: bool,
    pub action: String,
    pub message: String,
    pub data: Option<T>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DemoFixtureRequest {
    pub fixture: String,
}

#[derive(Debug, Deserialize)]
pub struct TriggerQuery {
    pub dry_run: Option<bool>,
}

#[derive(Debug, Serialize)]
struct DemoCommandOutput {
    host: String,
    program: String,
    args: Vec<String>,
    exit_code: Option<i32>,
    stdout: String,
    stderr: String,
    duration_ms: u128,
    timed_out: bool,
    skipped: bool,
}

#[derive(Debug, Clone)]
struct FixedRemoteCommand {
    host: &'static str,
    program: &'static str,
    args: Vec<&'static str>,
    timeout_secs: u64,
}

pub async fn status(State(state): State<ControllerState>) -> Response {
    let config = state.config();
    let controller_status = ControllerStatus {
        status: "running".to_string(),
        bind: config.controller.bind.clone(),
        dashboard_url: "/dashboard".to_string(),
        dashboard_enabled: config.controller.dashboard_enabled,
        dry_run_only: config.security.dry_run_only,
        permission_mode: config.security.permission_mode.clone(),
        ssh_executor_enabled: config.security.ssh_executor_enabled && config.ssh_executor.enabled,
        agent_executor_enabled: config.security.agent_executor_enabled,
    };
    ok(
        "demo.status",
        "Control Center demo status is ready",
        json!({
            "project_ready": true,
            "rust_ai_lite_enabled": true,
            "controller_status": controller_status,
            "fleet_summary": state.fleet_summary(),
            "evidence_exists": Path::new("final-evidence").exists(),
            "safety_mode": "dry-run / allowlist",
            "llm_status": "not required / future extension"
        }),
    )
}

pub async fn collector(AxumPath(name): AxumPath<String>) -> Response {
    if !collector_allowed(&name) {
        return demo_error(
            StatusCode::BAD_REQUEST,
            "demo.collector",
            "collector is not in the demo allowlist",
            format!("invalid collector: {name}"),
        );
    }

    let config = demo_monitor_config();
    let mut collector = match collector_by_name(&name, &config) {
        Ok(collector) => collector,
        Err(err) => {
            return demo_error(
                StatusCode::BAD_REQUEST,
                "demo.collector",
                "collector could not be created",
                err.to_string(),
            );
        }
    };

    match collector.collect() {
        Ok(events) => ok(
            "demo.collector",
            "collector executed in-process",
            json!({
                "collector": name,
                "timestamp": crate::event::alert::current_timestamp_secs(),
                "events": events
            }),
        ),
        Err(err) => ok_with_error(
            "demo.collector",
            "collector returned an error without affecting controller",
            err.to_string(),
        ),
    }
}

pub async fn explain(
    payload: std::result::Result<Json<DemoFixtureRequest>, JsonRejection>,
) -> Response {
    let Json(request) = match payload {
        Ok(request) => request,
        Err(err) => {
            return demo_error(
                StatusCode::BAD_REQUEST,
                "demo.explain",
                "invalid JSON request body",
                err.to_string(),
            );
        }
    };
    let event = match fixture_event(&request.fixture, explain_fixture_allowed) {
        Ok(event) => event,
        Err(err) => {
            return demo_error(
                StatusCode::BAD_REQUEST,
                "demo.explain",
                "fixture is not in the explain allowlist",
                err.to_string(),
            );
        }
    };
    match analyze_event(&event, None).and_then(to_value) {
        Ok(report) => ok(
            "demo.explain",
            "AI-lite analysis completed locally; no external LLM was called",
            report,
        ),
        Err(err) => demo_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "demo.explain",
            "AI-lite analysis failed",
            err.to_string(),
        ),
    }
}

pub async fn remediate_dry_run(
    payload: std::result::Result<Json<DemoFixtureRequest>, JsonRejection>,
) -> Response {
    let Json(request) = match payload {
        Ok(request) => request,
        Err(err) => {
            return demo_error(
                StatusCode::BAD_REQUEST,
                "demo.remediate-dry-run",
                "invalid JSON request body",
                err.to_string(),
            );
        }
    };
    let event = match fixture_event(&request.fixture, remediation_fixture_allowed) {
        Ok(event) => event,
        Err(err) => {
            return demo_error(
                StatusCode::BAD_REQUEST,
                "demo.remediate-dry-run",
                "fixture is not in the remediation allowlist",
                err.to_string(),
            );
        }
    };
    let config = RemediationConfig::default();
    let plan = plan_remediation(&event, &config);
    match execute_plan(&plan, true, &config).and_then(to_value_with_plan(plan)) {
        Ok(data) => ok(
            "demo.remediate-dry-run",
            "remediation dry-run completed; no command was executed",
            data,
        ),
        Err(err) => demo_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "demo.remediate-dry-run",
            "remediation dry-run failed",
            err.to_string(),
        ),
    }
}

pub async fn generate_ai_report(State(state): State<ControllerState>) -> Response {
    let mut events = state.recent_events(50);
    let mut source = "recent_event";
    if events.is_empty() {
        if let Some(live_events) = fetch_live_events().await {
            events = live_events;
            source = "live_proxy_recent_event";
        }
    }
    let selected = events.iter().find(|envelope| {
        matches!(
            envelope.event.severity,
            Severity::Critical | Severity::Warning
        )
    });

    let (event, report_source) = match selected {
        Some(envelope) => (&envelope.event, source),
        None => match fixture_event("high_disk_event", explain_fixture_allowed) {
            Ok(event) => {
                return match analyze_event(&event, None).and_then(to_value) {
                    Ok(report) => ok(
                        "generate_ai_report",
                        "AI-lite report generated from high_disk_event fixture fallback because no recent Warning/Critical event was available; no external LLM was called",
                        json!({
                            "report": report,
                            "source": "fixture_fallback_no_recent_warning_or_critical",
                            "selected_event_id": event.id,
                            "selected_event_type": event.event_type
                        }),
                    ),
                    Err(err) => demo_error(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "generate_ai_report",
                        "AI-lite fixture fallback failed",
                        err.to_string(),
                    ),
                };
            }
            Err(err) => {
                return demo_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "generate_ai_report",
                    "no recent Warning/Critical event and fixture fallback failed",
                    err.to_string(),
                );
            }
        },
    };

    match analyze_event(event, None).and_then(to_value) {
        Ok(report) => ok(
            "generate_ai_report",
            "AI-lite report generated from recent Warning/Critical Controller event; no external LLM was called",
            json!({
                "report": report,
                "source": report_source,
                "selected_event_id": event.id,
                "selected_event_type": event.event_type
            }),
        ),
        Err(err) => demo_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "generate_ai_report",
            "AI-lite report generation failed",
            err.to_string(),
        ),
    }
}

pub async fn trigger_file_event(query: Query<TriggerQuery>, body: Bytes) -> Response {
    trigger_fixed_action(
        "demo.trigger.file-event",
        file_event_commands(),
        query,
        body,
    )
    .await
}

pub async fn trigger_cpu_stress(query: Query<TriggerQuery>, body: Bytes) -> Response {
    trigger_fixed_action(
        "demo.trigger.cpu-stress",
        cpu_stress_commands(),
        query,
        body,
    )
    .await
}

pub async fn trigger_custom_fail(query: Query<TriggerQuery>, body: Bytes) -> Response {
    trigger_fixed_action(
        "demo.trigger.custom-fail",
        custom_fail_commands(),
        query,
        body,
    )
    .await
}

pub async fn trigger_custom_recover(query: Query<TriggerQuery>, body: Bytes) -> Response {
    trigger_fixed_action(
        "demo.trigger.custom-recover",
        custom_recover_commands(),
        query,
        body,
    )
    .await
}

async fn trigger_fixed_action(
    action: &'static str,
    commands: Vec<FixedRemoteCommand>,
    Query(query): Query<TriggerQuery>,
    body: Bytes,
) -> Response {
    if let Err(reason) = reject_dynamic_body(&body) {
        return demo_error(
            StatusCode::BAD_REQUEST,
            action,
            "demo trigger APIs do not accept dynamic command or host parameters",
            reason,
        );
    }

    let dry_run = query.dry_run.unwrap_or(false);
    if dry_run {
        let data = commands
            .into_iter()
            .map(|command| DemoCommandOutput {
                host: command.host.to_string(),
                program: command.program.to_string(),
                args: command.args.iter().map(|arg| (*arg).to_string()).collect(),
                exit_code: None,
                stdout: String::new(),
                stderr: String::new(),
                duration_ms: 0,
                timed_out: false,
                skipped: true,
            })
            .collect::<Vec<_>>();
        return ok(
            action,
            "dry-run requested; fixed safe action was not executed",
            json!({ "dry_run": true, "outputs": data }),
        );
    }

    if !Path::new(SSH_CONFIG).exists() {
        return ok_with_error(
            action,
            "fixed safe action could not run because SSH config is missing",
            format!("missing SSH config: {SSH_CONFIG}"),
        );
    }

    let mut outputs = Vec::new();
    let mut failed = false;
    for command in commands {
        match run_fixed_ssh_command(&command) {
            Ok(output) => {
                if output.exit_code.unwrap_or(1) != 0 || output.timed_out {
                    failed = true;
                }
                outputs.push(output);
            }
            Err(err) => {
                failed = true;
                outputs.push(DemoCommandOutput {
                    host: command.host.to_string(),
                    program: command.program.to_string(),
                    args: command.args.iter().map(|arg| (*arg).to_string()).collect(),
                    exit_code: None,
                    stdout: String::new(),
                    stderr: err.to_string(),
                    duration_ms: 0,
                    timed_out: false,
                    skipped: false,
                });
            }
        }
    }

    if failed {
        ok_with_data_and_error(
            action,
            "fixed safe action attempted, but one or more SSH commands failed",
            json!({ "dry_run": false, "outputs": outputs }),
            "see command outputs for stderr, exit_code, or timeout".to_string(),
        )
    } else {
        ok(
            action,
            "fixed safe action executed through preconfigured SSH host aliases",
            json!({ "dry_run": false, "outputs": outputs }),
        )
    }
}

fn collector_allowed(name: &str) -> bool {
    matches!(
        name,
        "cpu"
            | "memory"
            | "disk"
            | "inode"
            | "process"
            | "fd"
            | "zombie"
            | "network"
            | "iodelay"
            | "custom"
            | "file_event"
    )
}

fn explain_fixture_allowed(name: &str) -> bool {
    matches!(
        name,
        "high_cpu_event"
            | "high_memory_event"
            | "high_disk_event"
            | "process_down_event"
            | "fd_high_event"
            | "zombie_high_event"
            | "file_deleted_event"
            | "network_down_event"
            | "iodelay_high_event"
            | "custom_failed_event"
    )
}

fn remediation_fixture_allowed(name: &str) -> bool {
    matches!(
        name,
        "high_disk_event" | "process_down_event" | "custom_failed_event"
    )
}

fn fixture_event(name: &str, allow: fn(&str) -> bool) -> Result<SystemEvent> {
    if !allow(name) {
        return Err(MonitorError::InvalidArgument(format!(
            "fixture is not allowed: {name}"
        )));
    }
    let content = match name {
        "high_cpu_event" => include_str!("../../tests/fixtures/high_cpu_event.json"),
        "high_memory_event" => include_str!("../../tests/fixtures/high_memory_event.json"),
        "high_disk_event" => include_str!("../../tests/fixtures/high_disk_event.json"),
        "process_down_event" => include_str!("../../tests/fixtures/process_down_event.json"),
        "fd_high_event" => include_str!("../../tests/fixtures/fd_high_event.json"),
        "zombie_high_event" => include_str!("../../tests/fixtures/zombie_high_event.json"),
        "file_deleted_event" => include_str!("../../tests/fixtures/file_deleted_event.json"),
        "network_down_event" => include_str!("../../tests/fixtures/network_down_event.json"),
        "iodelay_high_event" => include_str!("../../tests/fixtures/iodelay_high_event.json"),
        "custom_failed_event" => include_str!("../../tests/fixtures/custom_failed_event.json"),
        _ => {
            return Err(MonitorError::InvalidArgument(format!(
                "fixture not found: {name}"
            )));
        }
    };
    serde_json::from_str(content).map_err(MonitorError::from)
}

async fn fetch_live_events() -> Option<Vec<EventEnvelope>> {
    let url = format!("{LIVE_FLEET_CONTROLLER_BASE}/api/events?limit=50");
    let value = reqwest::Client::new()
        .get(url)
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .ok()?
        .json::<Value>()
        .await
        .ok()?;
    serde_json::from_value::<Vec<EventEnvelope>>(value.get("events")?.clone()).ok()
}

fn demo_monitor_config() -> AppConfig {
    let config_path = Path::new("config/sysmonitor.toml");
    let mut config = match load_config(config_path) {
        Ok(config) => config,
        Err(_) => AppConfig::default(),
    };
    if config.disk.mounts.is_empty() {
        config.disk.mounts.push(MountConfig {
            path: "/".to_string(),
            alarm: 90.0,
            resume: 80.0,
        });
    }
    if config.file_watch.paths.is_empty() {
        config.file_watch.paths.push(FileWatchPath {
            path: "/tmp/sysmonitor-demo".to_string(),
            events: vec![
                "create".to_string(),
                "modify".to_string(),
                "delete".to_string(),
                "rename".to_string(),
            ],
        });
    }
    if config.custom.items.is_empty() {
        config.custom.items.push(CustomItemConfig {
            name: "control_center_demo".to_string(),
            enabled: true,
            command: "/bin/true".to_string(),
            args: Vec::new(),
            timeout_secs: 5,
            expected_exit_code: 0,
        });
    }
    config
}

fn to_value<T: Serialize>(value: T) -> Result<Value> {
    serde_json::to_value(value).map_err(MonitorError::from)
}

fn to_value_with_plan(
    plan: crate::remediate::action::RemediationPlan,
) -> impl FnOnce(crate::remediate::action::RemediationExecutionResult) -> Result<Value> {
    move |execution_result| {
        to_value(json!({
            "plan": plan,
            "execution_result": execution_result,
            "dry_run": true,
            "executed": false
        }))
    }
}

fn reject_dynamic_body(body: &Bytes) -> std::result::Result<(), String> {
    if body.is_empty() {
        return Ok(());
    }
    let body_text = std::str::from_utf8(body).map_err(|err| err.to_string())?;
    if body_text.trim().is_empty() {
        return Ok(());
    }
    let value: Value = serde_json::from_str(body_text).map_err(|err| err.to_string())?;
    match value {
        Value::Object(map) if map.is_empty() => Ok(()),
        _ => Err("request body must be empty; host and command are fixed server-side".to_string()),
    }
}

fn file_event_commands() -> Vec<FixedRemoteCommand> {
    vec![
        FixedRemoteCommand {
            host: "vm-ops-1",
            program: "mkdir",
            args: vec!["-p", "/tmp/sysmonitor-demo"],
            timeout_secs: 10,
        },
        FixedRemoteCommand {
            host: "vm-ops-1",
            program: "touch",
            args: vec!["/tmp/sysmonitor-demo/a.txt"],
            timeout_secs: 10,
        },
        FixedRemoteCommand {
            host: "vm-ops-1",
            program: "touch",
            args: vec!["-m", "/tmp/sysmonitor-demo/a.txt"],
            timeout_secs: 10,
        },
        FixedRemoteCommand {
            host: "vm-ops-1",
            program: "mv",
            args: vec!["/tmp/sysmonitor-demo/a.txt", "/tmp/sysmonitor-demo/b.txt"],
            timeout_secs: 10,
        },
        FixedRemoteCommand {
            host: "vm-ops-1",
            program: "rm",
            args: vec!["-f", "/tmp/sysmonitor-demo/b.txt"],
            timeout_secs: 10,
        },
    ]
}

fn cpu_stress_commands() -> Vec<FixedRemoteCommand> {
    vec![FixedRemoteCommand {
        host: "vm-web-1",
        program: "timeout",
        args: vec![
            "20s",
            "sh",
            "-c",
            "yes > /dev/null & yes > /dev/null & wait",
        ],
        timeout_secs: 30,
    }]
}

fn custom_fail_commands() -> Vec<FixedRemoteCommand> {
    vec![FixedRemoteCommand {
        host: "vm-ops-1",
        program: "touch",
        args: vec!["/tmp/sysmonitor-custom-fail"],
        timeout_secs: 10,
    }]
}

fn custom_recover_commands() -> Vec<FixedRemoteCommand> {
    vec![FixedRemoteCommand {
        host: "vm-ops-1",
        program: "rm",
        args: vec!["-f", "/tmp/sysmonitor-custom-fail"],
        timeout_secs: 10,
    }]
}

fn run_fixed_ssh_command(command: &FixedRemoteCommand) -> Result<DemoCommandOutput> {
    let started = Instant::now();
    let mut process = Command::new("ssh");
    process
        .arg("-F")
        .arg(SSH_CONFIG)
        .arg(command.host)
        .arg("--")
        .arg(command.program)
        .args(&command.args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = process
        .spawn()
        .map_err(|err| MonitorError::RuntimeError(format!("failed to spawn ssh: {err}")))?;
    let timeout = Duration::from_secs(command.timeout_secs);
    let mut timed_out = false;
    loop {
        match child.try_wait() {
            Ok(Some(_status)) => break,
            Ok(None) => {
                if started.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    break;
                }
                thread::sleep(Duration::from_millis(50));
            }
            Err(err) => {
                return Err(MonitorError::RuntimeError(format!(
                    "failed to wait for ssh: {err}"
                )));
            }
        }
    }
    let output = child
        .wait_with_output()
        .map_err(|err| MonitorError::RuntimeError(format!("failed to read ssh output: {err}")))?;
    Ok(DemoCommandOutput {
        host: command.host.to_string(),
        program: command.program.to_string(),
        args: command.args.iter().map(|arg| (*arg).to_string()).collect(),
        exit_code: output.status.code(),
        stdout: truncate_output(&String::from_utf8_lossy(&output.stdout)),
        stderr: truncate_output(&String::from_utf8_lossy(&output.stderr)),
        duration_ms: started.elapsed().as_millis(),
        timed_out,
        skipped: false,
    })
}

fn truncate_output(value: &str) -> String {
    if value.len() <= COMMAND_OUTPUT_LIMIT {
        return value.to_string();
    }
    let prefix = value.chars().take(COMMAND_OUTPUT_LIMIT).collect::<String>();
    format!("{prefix}...[truncated]")
}

fn ok(action: impl Into<String>, message: impl Into<String>, data: Value) -> Response {
    (
        StatusCode::OK,
        Json(DemoApiResponse {
            ok: true,
            action: action.into(),
            message: message.into(),
            data: Some(data),
            error: None,
        }),
    )
        .into_response()
}

fn ok_with_error(action: impl Into<String>, message: impl Into<String>, error: String) -> Response {
    ok_with_data_and_error(action, message, Value::Null, error)
}

fn ok_with_data_and_error(
    action: impl Into<String>,
    message: impl Into<String>,
    data: Value,
    error: String,
) -> Response {
    (
        StatusCode::OK,
        Json(DemoApiResponse {
            ok: false,
            action: action.into(),
            message: message.into(),
            data: Some(data),
            error: Some(error),
        }),
    )
        .into_response()
}

fn demo_error(
    status: StatusCode,
    action: impl Into<String>,
    message: impl Into<String>,
    error: String,
) -> Response {
    (
        status,
        Json(DemoApiResponse::<Value> {
            ok: false,
            action: action.into(),
            message: message.into(),
            data: None,
            error: Some(error),
        }),
    )
        .into_response()
}
