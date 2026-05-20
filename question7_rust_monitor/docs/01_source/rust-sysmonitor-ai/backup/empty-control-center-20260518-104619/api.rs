use std::net::SocketAddr;
use std::path::Path;

use axum::extract::rejection::JsonRejection;
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{StatusCode, header};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;

use crate::agent::{AgentRegistration, HeartbeatRequest};
use crate::config::RemediationConfig;
use crate::controller::config::{ControllerConfigFile, load_controller_config};
use crate::controller::dashboard::{
    APP_JS, CONTROL_CENTER_CSS, CONTROL_CENTER_HTML, CONTROL_CENTER_JS, INDEX_HTML, STYLE_CSS,
};
use crate::controller::demo;
use crate::controller::deployment::{
    DeploymentActionResponse, DeploymentFromTemplateRequest, DeploymentListResponse,
    DeploymentStatus, DeploymentTemplateListResponse, plan_from_template,
};
use crate::controller::models::{
    ControllerStatus, DashboardInfo, ErrorResponse, EventIngestResponse, EventListResponse,
    HealthResponse, HeartbeatResponse, RegisterResponse, RemediationDryRunRequest,
    RemediationDryRunResponse,
};
use crate::controller::policy::validate_task;
use crate::controller::ssh_executor::SshExecutor;
use crate::controller::state::ControllerState;
use crate::controller::task::{
    AgentTaskPollResponse, AuditListResponse, CreateTaskRequest, CreateTaskResponse, ExecutorKind,
    TaskListResponse, TaskResult,
};
use crate::error::{MonitorError, Result};
use crate::remediate::executor::execute_plan;
use crate::remediate::plan_remediation;

#[derive(Debug, Deserialize)]
struct EventsQuery {
    limit: Option<usize>,
}

#[derive(Debug, Deserialize)]
struct LimitQuery {
    limit: Option<usize>,
}

pub fn router(state: ControllerState) -> Router {
    Router::new()
        .route("/", get(dashboard_index))
        .route("/dashboard", get(dashboard_index))
        .route("/control-center", get(control_center_index))
        .route("/control-center/", get(control_center_index))
        .route("/demo", get(control_center_index))
        .route("/demo/", get(control_center_index))
        .route("/assets/app.js", get(dashboard_js))
        .route("/assets/style.css", get(dashboard_css))
        .route(
            "/control-center/assets/control_center.js",
            get(control_center_js),
        )
        .route(
            "/control-center/assets/control_center.css",
            get(control_center_css),
        )
        .route("/health", get(health))
        .route("/api/controller/status", get(controller_status_api))
        .route("/api/demo/status", get(demo::status))
        .route("/api/demo/collector/{name}", post(demo::collector))
        .route("/api/demo/explain", post(demo::explain))
        .route("/api/demo/remediate-dry-run", post(demo::remediate_dry_run))
        .route(
            "/api/demo/trigger/file-event",
            post(demo::trigger_file_event),
        )
        .route(
            "/api/demo/trigger/cpu-stress",
            post(demo::trigger_cpu_stress),
        )
        .route(
            "/api/demo/trigger/custom-fail",
            post(demo::trigger_custom_fail),
        )
        .route(
            "/api/demo/trigger/custom-recover",
            post(demo::trigger_custom_recover),
        )
        .route("/api/agents/register", post(register_agent))
        .route("/api/agents/heartbeat", post(agent_heartbeat))
        .route("/api/events", post(ingest_event).get(list_events))
        .route("/api/hosts", get(list_hosts))
        .route("/api/hosts/{host_id}", get(get_host))
        .route("/api/incidents", get(list_incidents))
        .route("/api/fleet/summary", get(fleet_summary))
        .route("/api/remediate/dry-run", post(remediate_dry_run))
        .route("/api/tasks", get(list_tasks).post(create_task))
        .route("/api/tasks/{task_id}", get(get_task))
        .route("/api/tasks/{task_id}/result", post(submit_task_result))
        .route("/api/agents/{host_id}/tasks/next", get(poll_agent_task))
        .route("/api/audit", get(list_audit))
        .route("/api/deployment-templates", get(list_deployment_templates))
        .route(
            "/api/deployment-templates/{template_id}",
            get(get_deployment_template),
        )
        .route("/api/deployments", get(list_deployments))
        .route(
            "/api/deployments/from-template",
            post(create_deployment_from_template),
        )
        .route(
            "/api/deployments/{deployment_id}/status",
            get(get_deployment),
        )
        .route(
            "/api/deployments/{deployment_id}/logs",
            get(get_deployment_logs),
        )
        .route(
            "/api/deployments/{deployment_id}/dry-run",
            post(dry_run_deployment),
        )
        .route(
            "/api/deployments/{deployment_id}/execute",
            post(execute_deployment),
        )
        .route(
            "/api/deployments/{deployment_id}/health-check",
            post(health_check_deployment),
        )
        .route(
            "/api/deployments/{deployment_id}/rollback",
            post(rollback_deployment),
        )
        .with_state(state)
}

pub async fn run_controller(config_path: &Path) -> Result<()> {
    let config = load_controller_config(config_path)?;
    let addr: SocketAddr = config.controller.bind.parse().map_err(|err| {
        MonitorError::ConfigError(format!(
            "controller.bind must be a valid socket address: {err}"
        ))
    })?;
    let state = ControllerState::new(config);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|err| MonitorError::RuntimeError(format!("controller bind failed: {err}")))?;
    tracing::info!(bind = %addr, "controller listening");
    axum::serve(listener, router(state))
        .with_graceful_shutdown(controller_shutdown_signal())
        .await
        .map_err(|err| MonitorError::RuntimeError(format!("controller server failed: {err}")))
}

pub fn controller_status(config_path: &Path) -> Result<ControllerStatus> {
    let config = load_controller_config(config_path)?;
    Ok(ControllerStatus {
        status: "configured".to_string(),
        bind: config.controller.bind.clone(),
        dashboard_url: dashboard_url(&config),
        dashboard_enabled: config.controller.dashboard_enabled,
        dry_run_only: config.security.dry_run_only,
        permission_mode: config.security.permission_mode,
        ssh_executor_enabled: config.security.ssh_executor_enabled && config.ssh_executor.enabled,
        agent_executor_enabled: config.security.agent_executor_enabled,
    })
}

pub fn dashboard_info(config_path: &Path) -> Result<DashboardInfo> {
    let config = load_controller_config(config_path)?;
    Ok(DashboardInfo {
        title: config.dashboard.title.clone(),
        dashboard_url: dashboard_url(&config),
        refresh_secs: config.dashboard.refresh_secs,
    })
}

fn dashboard_url(config: &ControllerConfigFile) -> String {
    let bind = config.controller.bind.as_str();
    let port = match bind.rsplit(':').next() {
        Some(value) if !value.trim().is_empty() => value,
        _ => "8080",
    };
    format!("http://127.0.0.1:{port}/dashboard")
}

async fn dashboard_index() -> Html<&'static str> {
    Html(INDEX_HTML)
}

async fn control_center_index() -> Html<&'static str> {
    Html(CONTROL_CENTER_HTML)
}

async fn controller_shutdown_signal() {
    match tokio::signal::ctrl_c().await {
        Ok(()) => tracing::info!("controller shutdown signal received"),
        Err(err) => tracing::warn!(error = %err, "controller shutdown signal handler failed"),
    }
}

async fn dashboard_js() -> impl IntoResponse {
    (
        [(
            header::CONTENT_TYPE,
            "application/javascript; charset=utf-8",
        )],
        APP_JS,
    )
}

async fn dashboard_css() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        STYLE_CSS,
    )
}

async fn control_center_js() -> impl IntoResponse {
    (
        [(
            header::CONTENT_TYPE,
            "application/javascript; charset=utf-8",
        )],
        CONTROL_CENTER_JS,
    )
}

async fn control_center_css() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        CONTROL_CENTER_CSS,
    )
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".to_string(),
    })
}

async fn controller_status_api(State(state): State<ControllerState>) -> Json<ControllerStatus> {
    let config = state.config();
    Json(ControllerStatus {
        status: "running".to_string(),
        bind: config.controller.bind.clone(),
        dashboard_url: dashboard_url(&config),
        dashboard_enabled: config.controller.dashboard_enabled,
        dry_run_only: config.security.dry_run_only,
        permission_mode: config.security.permission_mode,
        ssh_executor_enabled: config.security.ssh_executor_enabled && config.ssh_executor.enabled,
        agent_executor_enabled: config.security.agent_executor_enabled,
    })
}

async fn register_agent(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<AgentRegistration>, JsonRejection>,
) -> std::result::Result<Json<RegisterResponse>, ApiError> {
    let Json(registration) = payload.map_err(ApiError::from_json_rejection)?;
    let host = state.register(registration);
    Ok(Json(RegisterResponse {
        accepted: true,
        host_id: host.host_id,
        message: "registered".to_string(),
    }))
}

async fn agent_heartbeat(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<HeartbeatRequest>, JsonRejection>,
) -> std::result::Result<Json<HeartbeatResponse>, ApiError> {
    let Json(heartbeat) = payload.map_err(ApiError::from_json_rejection)?;
    let _host = state.heartbeat(heartbeat);
    Ok(Json(HeartbeatResponse { accepted: true }))
}

async fn ingest_event(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<crate::agent::EventEnvelope>, JsonRejection>,
) -> std::result::Result<Json<EventIngestResponse>, ApiError> {
    let Json(envelope) = payload.map_err(ApiError::from_json_rejection)?;
    let event_id = state.ingest_event(envelope);
    Ok(Json(EventIngestResponse {
        accepted: true,
        event_id,
    }))
}

async fn list_hosts(
    State(state): State<ControllerState>,
) -> Json<Vec<crate::controller::models::HostState>> {
    Json(state.hosts())
}

async fn get_host(
    State(state): State<ControllerState>,
    AxumPath(host_id): AxumPath<String>,
) -> std::result::Result<Json<crate::controller::models::HostState>, ApiError> {
    state
        .host(&host_id)
        .map(Json)
        .ok_or_else(|| ApiError::not_found(format!("host not found: {host_id}")))
}

async fn list_events(
    State(state): State<ControllerState>,
    Query(query): Query<EventsQuery>,
) -> Json<EventListResponse> {
    let limit = match query.limit {
        Some(value) => value,
        None => 100,
    };
    Json(EventListResponse {
        events: state.recent_events(limit),
    })
}

async fn list_incidents(
    State(state): State<ControllerState>,
) -> Json<Vec<crate::controller::models::Incident>> {
    Json(state.incidents())
}

async fn fleet_summary(
    State(state): State<ControllerState>,
) -> Json<crate::controller::models::FleetSummary> {
    Json(state.fleet_summary())
}

async fn remediate_dry_run(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<RemediationDryRunRequest>, JsonRejection>,
) -> std::result::Result<Json<RemediationDryRunResponse>, ApiError> {
    let Json(request) = payload.map_err(ApiError::from_json_rejection)?;
    if request.host_id.trim().is_empty() {
        return Err(ApiError::bad_request("host_id must not be empty"));
    }
    if state.host(&request.host_id).is_none() {
        return Err(ApiError::not_found(format!(
            "host not found: {}",
            request.host_id
        )));
    }
    let event = match request.event {
        Some(event) => event,
        None => {
            let event_id = request
                .event_id
                .as_deref()
                .ok_or_else(|| ApiError::bad_request("event or event_id is required"))?;
            state
                .find_event(event_id)
                .map(|envelope| envelope.event)
                .ok_or_else(|| ApiError::not_found(format!("event not found: {event_id}")))?
        }
    };
    let remediation_config = RemediationConfig::default();
    let plan = plan_remediation(&event, &remediation_config);
    let execution_result = execute_plan(&plan, true, &remediation_config)
        .map_err(|err| ApiError::internal(format!("dry-run remediation failed: {err}")))?;
    Ok(Json(RemediationDryRunResponse {
        host_id: request.host_id,
        event_type: event.event_type,
        allowed: execution_result.allowed,
        dry_run: true,
        plan,
        execution_result,
    }))
}

async fn list_tasks(
    State(state): State<ControllerState>,
    Query(query): Query<LimitQuery>,
) -> Json<TaskListResponse> {
    Json(TaskListResponse {
        tasks: state.tasks(query.limit.unwrap_or(100)),
    })
}

async fn get_task(
    State(state): State<ControllerState>,
    AxumPath(task_id): AxumPath<String>,
) -> std::result::Result<Json<crate::controller::task::RemoteTask>, ApiError> {
    state
        .task(&task_id)
        .map(Json)
        .ok_or_else(|| ApiError::not_found(format!("task not found: {task_id}")))
}

async fn create_task(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<CreateTaskRequest>, JsonRejection>,
) -> std::result::Result<Json<CreateTaskResponse>, ApiError> {
    let Json(request) = payload.map_err(ApiError::from_json_rejection)?;
    let config = state.config();
    let mode = request
        .permission_mode
        .clone()
        .unwrap_or_else(|| config.security.permission_mode.clone());
    let task = crate::controller::task::RemoteTask::from_request(
        request,
        mode,
        config.tasks.default_timeout_secs,
    );
    let host = state.host(&task.host_id);
    let decision = validate_task(&task, host.as_ref(), &config);
    let initial_result = state.insert_task_decision(task.clone(), decision.clone());
    let mut result = Some(initial_result);

    if decision.allowed && !task.dry_run && matches!(task.executor, ExecutorKind::Ssh) {
        if let Some(host) = host {
            let executor = SshExecutor::new(config.ssh_executor.clone(), config.tasks.clone());
            let output = executor
                .execute_task(&task, &host)
                .await
                .map_err(|err| ApiError::internal(format!("ssh task failed: {err}")))?;
            let execution_result = task_result_from_ssh_output(&task, output);
            state.store_task_result(execution_result.clone());
            result = Some(execution_result);
        } else {
            return Err(ApiError::not_found(format!(
                "host not found for ssh execution: {}",
                task.host_id
            )));
        }
    }

    let response_task = state.task(&task.task_id).unwrap_or(task);
    Ok(Json(CreateTaskResponse {
        task: response_task,
        decision,
        result,
    }))
}

async fn poll_agent_task(
    State(state): State<ControllerState>,
    AxumPath(host_id): AxumPath<String>,
) -> Json<AgentTaskPollResponse> {
    Json(AgentTaskPollResponse {
        task: state.poll_task_for_host(&host_id),
    })
}

async fn submit_task_result(
    State(state): State<ControllerState>,
    AxumPath(task_id): AxumPath<String>,
    payload: std::result::Result<Json<TaskResult>, JsonRejection>,
) -> std::result::Result<Json<TaskResult>, ApiError> {
    let Json(mut result) = payload.map_err(ApiError::from_json_rejection)?;
    if result.task_id != task_id {
        return Err(ApiError::bad_request("task_id in path and body must match"));
    }
    result.finished_at = crate::controller::task::now_string();
    state.store_task_result(result.clone());
    Ok(Json(result))
}

async fn list_audit(
    State(state): State<ControllerState>,
    Query(query): Query<LimitQuery>,
) -> Json<AuditListResponse> {
    Json(AuditListResponse {
        audit: state.audit_logs(query.limit.unwrap_or(100)),
    })
}

async fn list_deployment_templates(
    State(state): State<ControllerState>,
) -> Json<DeploymentTemplateListResponse> {
    Json(DeploymentTemplateListResponse {
        templates: state.deployment_templates(),
    })
}

async fn get_deployment_template(
    State(state): State<ControllerState>,
    AxumPath(template_id): AxumPath<String>,
) -> std::result::Result<Json<crate::controller::deployment::DeploymentTemplate>, ApiError> {
    state
        .deployment_template(&template_id)
        .map(Json)
        .ok_or_else(|| ApiError::not_found(format!("deployment template not found: {template_id}")))
}

async fn list_deployments(State(state): State<ControllerState>) -> Json<DeploymentListResponse> {
    Json(DeploymentListResponse {
        deployments: state.deployments(),
    })
}

async fn create_deployment_from_template(
    State(state): State<ControllerState>,
    payload: std::result::Result<Json<DeploymentFromTemplateRequest>, JsonRejection>,
) -> std::result::Result<Json<crate::controller::deployment::DeploymentPlan>, ApiError> {
    let Json(request) = payload.map_err(ApiError::from_json_rejection)?;
    let config = state.config();
    if !config.deployment.enabled {
        return Err(ApiError::bad_request("deployment engine is disabled"));
    }
    let template = state
        .deployment_template(&request.template_id)
        .ok_or_else(|| {
            ApiError::not_found(format!("template not found: {}", request.template_id))
        })?;
    let mode = request
        .permission_mode
        .clone()
        .unwrap_or_else(|| config.security.permission_mode.clone());
    let plan = plan_from_template(&template, request, mode, config.tasks.default_timeout_secs);
    let decisions = plan
        .tasks
        .iter()
        .map(|task| {
            let host = state.host(&task.host_id);
            (
                task.task_id.clone(),
                validate_task(task, host.as_ref(), &config),
            )
        })
        .collect::<Vec<_>>();
    Ok(Json(state.insert_deployment(plan, decisions)))
}

async fn get_deployment(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<crate::controller::deployment::DeploymentPlan>, ApiError> {
    state
        .deployment(&deployment_id)
        .map(Json)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))
}

async fn get_deployment_logs(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<Vec<TaskResult>>, ApiError> {
    let deployment = state
        .deployment(&deployment_id)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))?;
    let mut results = Vec::new();
    for task in &deployment.tasks {
        if let Some(result) = state.task_result(&task.task_id) {
            results.push(result);
        }
    }
    Ok(Json(results))
}

async fn dry_run_deployment(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<DeploymentActionResponse>, ApiError> {
    let mut deployment = state
        .deployment(&deployment_id)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))?;
    deployment.dry_run = true;
    deployment.status = DeploymentStatus::DryRun;
    state.update_deployment(deployment.clone());
    Ok(Json(DeploymentActionResponse {
        deployment,
        message: "dry-run deployment recorded; no remote command was executed".to_string(),
    }))
}

async fn execute_deployment(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<DeploymentActionResponse>, ApiError> {
    let mut deployment = state
        .deployment(&deployment_id)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))?;
    let config = state.config();
    if matches!(
        config.security.permission_mode,
        crate::controller::task::PermissionMode::Safe
    ) {
        deployment.status = DeploymentStatus::Rejected;
        state.update_deployment(deployment.clone());
        return Err(ApiError::bad_request(
            "safe mode rejects real deployment execution",
        ));
    }
    deployment.status = DeploymentStatus::Running;
    state.update_deployment(deployment.clone());
    Ok(Json(DeploymentActionResponse {
        deployment,
        message: "deployment execution accepted; Stage 6 executes concrete SSH/Agent tasks through policy guard".to_string(),
    }))
}

async fn health_check_deployment(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<DeploymentActionResponse>, ApiError> {
    let deployment = state
        .deployment(&deployment_id)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))?;
    Ok(Json(DeploymentActionResponse {
        deployment,
        message: "health check tasks are represented in the deployment plan; no extra command was run by this endpoint".to_string(),
    }))
}

async fn rollback_deployment(
    State(state): State<ControllerState>,
    AxumPath(deployment_id): AxumPath<String>,
) -> std::result::Result<Json<DeploymentActionResponse>, ApiError> {
    let mut deployment = state
        .deployment(&deployment_id)
        .ok_or_else(|| ApiError::not_found(format!("deployment not found: {deployment_id}")))?;
    deployment.status = DeploymentStatus::RolledBack;
    deployment.summary = format!("{}; rollback stub recorded", deployment.summary);
    state.update_deployment(deployment.clone());
    Ok(Json(DeploymentActionResponse {
        deployment,
        message: "rollback stub recorded; Stage 6 does not pretend service recovery was verified"
            .to_string(),
    }))
}

fn task_result_from_ssh_output(
    task: &crate::controller::task::RemoteTask,
    output: crate::controller::task::SshExecutionOutput,
) -> TaskResult {
    let now = crate::controller::task::now_string();
    TaskResult {
        task_id: task.task_id.clone(),
        host_id: task.host_id.clone(),
        executor: task.executor.clone(),
        status: output.status,
        exit_code: output.exit_code,
        stdout: output.stdout,
        stderr: output.stderr,
        message: output.message,
        started_at: now.clone(),
        finished_at: now,
        duration_ms: output.duration_ms,
        evidence: output.evidence,
    }
}

#[derive(Debug)]
struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }

    fn not_found(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            message: message.into(),
        }
    }

    fn internal(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: message.into(),
        }
    }

    fn from_json_rejection(rejection: JsonRejection) -> Self {
        Self::bad_request(format!("invalid JSON request body: {rejection}"))
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = Json(ErrorResponse {
            error: self.message,
        });
        (self.status, body).into_response()
    }
}

#[cfg(test)]
mod tests {
    use axum::body::{Body, to_bytes};
    use axum::http::{Method, Request, StatusCode};
    use serde_json::json;
    use tower::ServiceExt;

    use super::*;
    use crate::agent::EventEnvelope;
    use crate::ai::{AiAnalysisReport, AiFinding, AiRiskLevel, TrendDirection, TrendSignal};
    use crate::controller::deployment::{DeploymentListResponse, DeploymentTemplateListResponse};
    use crate::controller::task::{AuditListResponse, CreateTaskResponse, TaskListResponse};
    use crate::event::{Severity, SystemEvent};

    fn test_router() -> Router {
        router(ControllerState::new(ControllerConfigFile::default()))
    }

    fn registration_json() -> serde_json::Value {
        json!({
            "host_id": "vm-1",
            "role": "app",
            "hostname": "vm-1",
            "ip": "127.0.0.1",
            "os": "linux",
            "arch": "x86_64",
            "agent_version": "0.1.0",
            "started_at": 1,
            "tags": []
        })
    }

    fn request(method: Method, uri: &str, body: serde_json::Value) -> Request<Body> {
        Request::builder()
            .method(method)
            .uri(uri)
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .expect("request")
    }

    #[tokio::test]
    async fn health_returns_ok() {
        let response = test_router()
            .oneshot(
                Request::builder()
                    .uri("/health")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("response");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn register_heartbeat_and_hosts_work() {
        let app = test_router();
        let response = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/agents/register",
                registration_json(),
            ))
            .await
            .expect("register");
        assert_eq!(response.status(), StatusCode::OK);

        let heartbeat = json!({
            "host_id": "vm-1",
            "timestamp": 2,
            "uptime_secs": 1,
            "status": "Online",
            "collector_count": 4,
            "last_event_at": null
        });
        let response = app
            .clone()
            .oneshot(request(Method::POST, "/api/agents/heartbeat", heartbeat))
            .await
            .expect("heartbeat");
        assert_eq!(response.status(), StatusCode::OK);

        let response = app
            .oneshot(
                Request::builder()
                    .uri("/api/hosts")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("hosts");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn event_ingestion_creates_incident_and_summary() {
        let app = test_router();
        let _ = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/agents/register",
                registration_json(),
            ))
            .await
            .expect("register");
        let envelope = critical_envelope();
        let response = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/events",
                serde_json::to_value(envelope).expect("json"),
            ))
            .await
            .expect("event");
        assert_eq!(response.status(), StatusCode::OK);

        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/incidents")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("incidents");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let incidents: Vec<crate::controller::models::Incident> =
            serde_json::from_slice(&body).expect("incidents");
        assert_eq!(incidents.len(), 1);

        let response = app
            .oneshot(
                Request::builder()
                    .uri("/api/fleet/summary")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("summary");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn dashboard_route_is_accessible() {
        let response = test_router()
            .oneshot(
                Request::builder()
                    .uri("/dashboard")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("dashboard");
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn control_center_and_demo_routes_are_accessible() {
        for uri in ["/control-center", "/control-center/", "/demo", "/demo/"] {
            let response = test_router()
                .oneshot(
                    Request::builder()
                        .uri(uri)
                        .body(Body::empty())
                        .expect("request"),
                )
                .await
                .expect("control center");
            assert_eq!(response.status(), StatusCode::OK);
            let body = to_bytes(response.into_body(), usize::MAX)
                .await
                .expect("body");
            let html = String::from_utf8(body.to_vec()).expect("html");
            assert!(html.contains("Rust SysMonitor AI Fleet Control Center"));
        }
    }

    #[tokio::test]
    async fn demo_status_returns_ok() {
        let response = test_router()
            .oneshot(
                Request::builder()
                    .uri("/api/demo/status")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("demo status");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let value: serde_json::Value = serde_json::from_slice(&body).expect("status json");
        assert_eq!(value["ok"], true);
        assert_eq!(value["data"]["safety_mode"], "dry-run / allowlist");
    }

    #[tokio::test]
    async fn demo_collector_accepts_allowlist_and_rejects_invalid() {
        let app = test_router();
        let response = app
            .clone()
            .oneshot(request(Method::POST, "/api/demo/collector/cpu", json!({})))
            .await
            .expect("collector cpu");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let value: serde_json::Value = serde_json::from_slice(&body).expect("collector json");
        assert_eq!(value["ok"], true);

        let response = app
            .oneshot(request(
                Method::POST,
                "/api/demo/collector/invalid",
                json!({}),
            ))
            .await
            .expect("collector invalid");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn demo_explain_only_accepts_allowlist_fixture() {
        let app = test_router();
        let response = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/demo/explain",
                json!({ "fixture": "high_disk_event" }),
            ))
            .await
            .expect("explain");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let value: serde_json::Value = serde_json::from_slice(&body).expect("explain json");
        assert_eq!(value["ok"], true);
        assert_eq!(value["data"]["event_type"], "disk_usage_high");

        let response = app
            .oneshot(request(
                Method::POST,
                "/api/demo/explain",
                json!({ "fixture": "invalid_event" }),
            ))
            .await
            .expect("invalid explain");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn demo_remediate_dry_run_never_executes() {
        let response = test_router()
            .oneshot(request(
                Method::POST,
                "/api/demo/remediate-dry-run",
                json!({ "fixture": "high_disk_event" }),
            ))
            .await
            .expect("remediate");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let value: serde_json::Value = serde_json::from_slice(&body).expect("remediate json");
        assert_eq!(value["ok"], true);
        assert_eq!(value["data"]["execution_result"]["executed"], false);
    }

    #[tokio::test]
    async fn demo_trigger_rejects_dynamic_command_body() {
        let response = test_router()
            .oneshot(request(
                Method::POST,
                "/api/demo/trigger/file-event?dry_run=true",
                json!({ "command": "whoami" }),
            ))
            .await
            .expect("trigger");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let value: serde_json::Value = serde_json::from_slice(&body).expect("trigger json");
        assert_eq!(value["ok"], false);
    }

    #[tokio::test]
    async fn remediation_dry_run_api_returns_plan() {
        let app = test_router();
        let _ = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/agents/register",
                registration_json(),
            ))
            .await
            .expect("register");
        let envelope = critical_envelope();
        let event = envelope.event.clone();
        let _ = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/events",
                serde_json::to_value(envelope).expect("json"),
            ))
            .await
            .expect("event");
        let response = app
            .oneshot(request(
                Method::POST,
                "/api/remediate/dry-run",
                json!({
                    "host_id": "vm-1",
                    "event_id": null,
                    "event": event
                }),
            ))
            .await
            .expect("dry-run");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let output: RemediationDryRunResponse = serde_json::from_slice(&body).expect("dry-run");
        assert!(!output.execution_result.executed);
        assert!(!output.execution_result.would_execute.is_empty());
    }

    #[tokio::test]
    async fn deployment_templates_and_task_apis_work() {
        let app = test_router();
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/deployment-templates")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("templates");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let templates: DeploymentTemplateListResponse =
            serde_json::from_slice(&body).expect("templates");
        assert!(
            templates
                .templates
                .iter()
                .any(|template| template.template_id == "fastapi-celery-redis-postgres")
        );

        let response = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/tasks",
                json!({
                    "host_id": "vm-1",
                    "executor": "Ssh",
                    "task_type": "SshCommand",
                    "command": "ls",
                    "args": ["/tmp"],
                    "dry_run": true,
                    "permission_mode": "safe"
                }),
            ))
            .await
            .expect("create task");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let output: CreateTaskResponse = serde_json::from_slice(&body).expect("task output");
        assert!(output.decision.allowed);
        assert!(output.result.is_some());

        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/tasks")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("tasks");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let tasks: TaskListResponse = serde_json::from_slice(&body).expect("tasks");
        assert_eq!(tasks.tasks.len(), 1);

        let response = app
            .oneshot(
                Request::builder()
                    .uri("/api/audit")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("audit");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let audit: AuditListResponse = serde_json::from_slice(&body).expect("audit");
        assert_eq!(audit.audit.len(), 1);
        assert_eq!(
            audit.audit[0].permission_mode,
            crate::controller::task::PermissionMode::Safe
        );
    }

    #[tokio::test]
    async fn deployment_from_template_dry_run_generates_audit() {
        let app = test_router();
        let response = app
            .clone()
            .oneshot(request(
                Method::POST,
                "/api/deployments/from-template",
                json!({
                    "template_id": "fastapi-celery-redis-postgres",
                    "name": "test dry-run",
                    "dry_run": true,
                    "executor": "Ssh",
                    "permission_mode": "safe",
                    "confirm_danger": false
                }),
            ))
            .await
            .expect("deployment");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let deployment: crate::controller::deployment::DeploymentPlan =
            serde_json::from_slice(&body).expect("deployment");
        assert!(deployment.dry_run);
        assert!(deployment.tasks.len() >= 5);

        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/deployments")
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("deployments");
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let deployments: DeploymentListResponse =
            serde_json::from_slice(&body).expect("deployments");
        assert_eq!(deployments.deployments.len(), 1);

        let execute_path = format!("/api/deployments/{}/execute", deployment.deployment_id);
        let response = app
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri(execute_path)
                    .body(Body::empty())
                    .expect("request"),
            )
            .await
            .expect("safe execute");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn invalid_json_returns_structured_error() {
        let response = test_router()
            .oneshot(
                Request::builder()
                    .method(Method::POST)
                    .uri("/api/agents/register")
                    .header("content-type", "application/json")
                    .body(Body::from("{bad json"))
                    .expect("request"),
            )
            .await
            .expect("response");
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        let body = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        let error: ErrorResponse = serde_json::from_slice(&body).expect("error");
        assert!(error.error.contains("invalid JSON"));
    }

    fn critical_envelope() -> EventEnvelope {
        let mut event = SystemEvent::info("disk", "disk_usage_high", "disk high");
        event.severity = Severity::Critical;
        event.evidence = vec!["mount path: /mnt/sysmonitor-disk-test".to_string()];
        EventEnvelope {
            host_id: "vm-1".to_string(),
            role: "app".to_string(),
            timestamp: event.timestamp,
            event: event.clone(),
            ai_report: Some(AiAnalysisReport {
                event_id: event.id.clone(),
                event_type: event.event_type.clone(),
                source: event.source.clone(),
                risk_level: AiRiskLevel::Critical,
                confidence: 0.9,
                diagnosis: "disk high".to_string(),
                root_cause: "test fill file".to_string(),
                trend: Some(TrendSignal {
                    metric_name: "disk.usage".to_string(),
                    direction: TrendDirection::Rising,
                    slope: 1.0,
                    confidence: 0.8,
                    prediction: "disk pressure may continue".to_string(),
                    evidence: Vec::new(),
                }),
                findings: vec![AiFinding {
                    finding_type: "capacity".to_string(),
                    severity: AiRiskLevel::Critical,
                    title: "disk high".to_string(),
                    description: "disk high".to_string(),
                    evidence: Vec::new(),
                    confidence: 0.9,
                }],
                evidence: Vec::new(),
                suggested_actions: vec!["check disk".to_string()],
                remediation_plan: None,
                explanation: "local ai-lite report".to_string(),
                generated_at: event.timestamp,
            }),
        }
    }
}
