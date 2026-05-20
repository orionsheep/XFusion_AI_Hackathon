use std::env;
use std::time::Duration;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::agent::EventEnvelope;
use crate::ai::{AiRiskLevel, risk_rank};
use crate::controller::models::{FleetSummary, HostState, Incident};
use crate::controller::state::ControllerState;

const DEFAULT_MODEL_BASE_URL: &str = "http://218.28.9.108:50053/v1";
const DEFAULT_MODEL_NAME: &str = "xfusion/DeepSeek-V4-Flash";
const LIVE_FLEET_CONTROLLER_BASE: &str = "http://192.168.150.10:8080";
const CONTEXT_EVENT_LIMIT: usize = 50;
const CONTEXT_INCIDENT_LIMIT: usize = 10;
const CONTEXT_TEXT_LIMIT: usize = 14_000;
const MAX_MESSAGE_CHARS: usize = 4_000;
const MODEL_API_RETRY_ATTEMPTS: usize = 3;

#[derive(Debug, Clone)]
pub struct ModelApiConfig {
    pub base_url: String,
    pub model: String,
    pub api_key: Option<String>,
    pub timeout_secs: u64,
    pub api_style: ModelApiStyle,
}

impl ModelApiConfig {
    pub fn from_env() -> Self {
        let base_url = env::var("XFORGE_MODEL_BASE_URL")
            .or_else(|_| env::var("MODEL_BASE_URL"))
            .or_else(|_| env::var("OPENAI_BASE_URL"))
            .unwrap_or_else(|_| DEFAULT_MODEL_BASE_URL.to_string());
        let model = env::var("XFORGE_MODEL_NAME")
            .or_else(|_| env::var("MODEL_NAME"))
            .or_else(|_| env::var("OPENAI_MODEL"))
            .unwrap_or_else(|_| DEFAULT_MODEL_NAME.to_string());
        Self {
            api_style: ModelApiStyle::from_env_or_url(&base_url),
            base_url,
            model,
            api_key: model_api_key(),
            timeout_secs: 60,
        }
    }

    fn without_key_for_display(&self) -> ModelApiDisplayConfig {
        ModelApiDisplayConfig {
            base_url: self.base_url.clone(),
            model: self.model.clone(),
            api_style: self.api_style.as_str().to_string(),
            model_configured: self.api_key.is_some(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModelApiStyle {
    ChatCompletions,
    Responses,
}

impl ModelApiStyle {
    fn from_env_or_url(base_url: &str) -> Self {
        let configured = env::var("XFORGE_MODEL_API_STYLE")
            .or_else(|_| env::var("MODEL_API_STYLE"))
            .or_else(|_| env::var("OPENAI_API_STYLE"))
            .ok()
            .map(|value| value.trim().to_ascii_lowercase());
        match configured.as_deref() {
            Some("responses") | Some("response") => Self::Responses,
            Some("chat") | Some("chat_completions") | Some("chat-completions") => {
                Self::ChatCompletions
            }
            _ if base_url.contains("jmrai.net") => Self::Responses,
            _ => Self::ChatCompletions,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::ChatCompletions => "chat_completions",
            Self::Responses => "responses",
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ModelApiDisplayConfig {
    pub base_url: String,
    pub model: String,
    pub api_style: String,
    pub model_configured: bool,
}

#[derive(Debug, Serialize)]
pub struct AiChatStatusResponse {
    pub enabled: bool,
    pub model_configured: bool,
    pub base_url: String,
    pub model: String,
    pub api_style: String,
    pub agent_mode: String,
    pub mode: String,
    pub note: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AiChatRequest {
    pub message: String,
    pub mode: Option<String>,
    pub host_id: Option<String>,
    pub incident_id: Option<String>,
    pub use_llm: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct AiChatResponse {
    pub ok: bool,
    pub mode: String,
    pub agent_mode: String,
    pub model: Option<String>,
    pub answer: String,
    pub intent: String,
    pub reasoning_steps_public: Vec<FleetOpsAgentStep>,
    pub tool_calls: Vec<FleetOpsToolCall>,
    pub agent_trace: FleetOpsAgentTrace,
    pub evidence: Vec<String>,
    pub used_context: AiChatUsedContext,
    pub suggested_actions: Vec<String>,
    pub safety_notes: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FleetOpsAgentStep {
    pub name: String,
    pub summary: String,
    pub status: String,
    pub evidence_count: usize,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FleetOpsToolCall {
    pub tool_name: String,
    pub input_summary: String,
    pub output_summary: String,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FleetOpsAgentTrace {
    pub steps: Vec<FleetOpsAgentStep>,
    pub tool_calls: Vec<FleetOpsToolCall>,
    pub safety_review: String,
}

#[derive(Debug, Serialize)]
pub struct AiChatUsedContext {
    pub hosts: usize,
    pub events: usize,
    pub incidents: usize,
    pub ai_reports: usize,
    pub selected_host: Option<String>,
    pub selected_incident: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone)]
struct FleetOpsContext {
    summary: Value,
    hosts: Vec<Value>,
    events: Vec<Value>,
    incidents: Vec<Value>,
    ai_lite_reports: Vec<Value>,
    selected_host_detail: Option<Value>,
    selected_incident_context: Option<Value>,
    source: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AiChatIntent {
    FleetStatus,
    HighestRiskHost,
    IncidentSummary,
    RootCause,
    RemediationSuggestion,
    HostDetail,
    RecentEventsSummary,
    SafetyQuestion,
    Unknown,
}

#[derive(Debug, Clone)]
struct LocalPreanalysis {
    intent: AiChatIntent,
    answer: String,
    evidence: Vec<String>,
    suggested_actions: Vec<String>,
}

#[derive(Debug, Serialize)]
struct ChatCompletionRequest {
    model: String,
    messages: Vec<ChatMessage>,
    stream: bool,
    temperature: f64,
    max_tokens: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct ChatMessage {
    role: String,
    content: String,
}

pub async fn status() -> Json<AiChatStatusResponse> {
    let config = ModelApiConfig::from_env();
    let display = config.without_key_for_display();
    Json(AiChatStatusResponse {
        enabled: true,
        model_configured: display.model_configured,
        base_url: display.base_url,
        model: display.model,
        api_style: display.api_style,
        agent_mode: agent_mode_name().to_string(),
        mode: if config.api_key.is_some() {
            "llm_available".to_string()
        } else {
            "fallback_no_api_key".to_string()
        },
        note: "API key is loaded from environment and never exposed".to_string(),
    })
}

pub async fn chat(
    State(state): State<ControllerState>,
    payload: Result<Json<AiChatRequest>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Json(request) = match payload {
        Ok(request) => request,
        Err(err) => {
            return invalid_response(format!("invalid JSON request body: {err}")).into_response();
        }
    };

    if request.message.trim().is_empty() {
        return invalid_response("message must not be empty").into_response();
    }
    if request.message.chars().count() > MAX_MESSAGE_CHARS {
        return invalid_response(format!(
            "message is too long; max {MAX_MESSAGE_CHARS} characters"
        ))
        .into_response();
    }

    let config = ModelApiConfig::from_env();
    let response = run_fleetops_agent_chat(request, &state, config).await;
    Json(response).into_response()
}

async fn run_fleetops_agent_chat(
    request: AiChatRequest,
    state: &ControllerState,
    config: ModelApiConfig,
) -> AiChatResponse {
    let intent = classify_user_intent(&request);
    let context = gather_context(state, &request).await;
    let preanalysis = local_preanalysis(intent, &request, &context);
    let mut evidence = build_evidence(&context);
    evidence.extend(preanalysis.evidence.clone());
    dedup_strings(&mut evidence);

    let used_context = used_context(&context);
    let mut tool_calls = build_tool_calls(&context, &preanalysis, &used_context);
    let mut reasoning_steps_public = vec![
        agent_step(
            "Intent Classification",
            format!("classified user intent as {}", intent_name(intent)),
            "done",
            vec![format!("intent={}", intent_name(intent))],
        ),
        agent_step(
            "Context Gathering",
            format!(
                "loaded Controller context: hosts={}, events={}, incidents={}, ai_reports={}",
                used_context.hosts,
                used_context.events,
                used_context.incidents,
                used_context.ai_reports
            ),
            "done",
            vec![
                format!("context_source={}", used_context.source),
                format!("hosts={}", used_context.hosts),
                format!("events={}", used_context.events),
                format!("incidents={}", used_context.incidents),
                format!("ai_reports={}", used_context.ai_reports),
            ],
        ),
        agent_step(
            "Tool Calls",
            format!(
                "ran {} read-only Controller tools and local analysis tools",
                tool_calls.len()
            ),
            "done",
            tool_calls
                .iter()
                .map(|tool| {
                    format!(
                        "{} => {}",
                        tool.tool_name,
                        truncate(&tool.output_summary, 120)
                    )
                })
                .collect(),
        ),
        agent_step(
            "Local Preanalysis",
            "ranked hosts, incidents and recent risky events before optional LLM reasoning",
            "done",
            preanalysis.evidence.clone(),
        ),
    ];

    let mut safety_notes = default_safety_notes();
    let (mode, mut answer, error, llm_step_status, llm_step_summary) = if request.use_llm
        == Some(false)
    {
        (
            "local_ai_lite".to_string(),
            preanalysis.answer.clone(),
            None::<String>,
            "skipped".to_string(),
            "model call skipped because request.use_llm=false".to_string(),
        )
    } else if config.api_key.is_none() {
        (
            "fallback_no_api_key".to_string(),
            format!(
                "当前模式：本地 fallback，无 API Key；没有调用外部模型。\n\n{}",
                preanalysis.answer
            ),
            None,
            "skipped".to_string(),
            "model call skipped because API key is not configured".to_string(),
        )
    } else {
        match chat_completion(
            &config,
            &system_prompt(),
            &user_prompt(&request, &context, &preanalysis),
        )
        .await
        {
            Ok(answer) => (
                "llm".to_string(),
                answer,
                None,
                "done".to_string(),
                format!("called OpenAI-compatible model {}", config.model),
            ),
            Err(err) => {
                safety_notes
                    .push("模型 API 当前不可用，已使用本地 FleetOps fallback 回答。".to_string());
                (
                    "fallback_api_error".to_string(),
                    format!(
                        "当前模式：模型调用失败，已使用本地 FleetOps fallback。\n\n{}",
                        preanalysis.answer
                    ),
                    Some(redact_error(err)),
                    "error".to_string(),
                    "model API failed; returned local FleetOps fallback".to_string(),
                )
            }
        }
    };

    reasoning_steps_public.push(agent_step(
        "LLM Reasoning",
        llm_step_summary,
        llm_step_status,
        vec![format!("model={}", config.model), format!("mode={mode}")],
    ));

    let review = filter_dangerous_ai_suggestions(&answer);
    let has_safety_risk = review.has_risk;
    if has_safety_risk {
        answer.push_str(
            "\n\n注意：上述动作如涉及真实执行，必须先通过 remediation dry-run 和 allowlist，由人工确认后才能执行。",
        );
    }
    safety_notes.extend(review.notes);
    dedup_strings(&mut safety_notes);
    let safety_summary = if has_safety_risk {
        "detected dangerous suggestion keywords; added dry-run/allowlist warning".to_string()
    } else {
        "checked command/SSH/allowlist boundary; no direct execution allowed".to_string()
    };
    if let Some(tool) = tool_calls
        .iter_mut()
        .find(|tool| tool.tool_name == "safety_review")
    {
        tool.output_summary = safety_summary.clone();
        tool.evidence = safety_notes.clone();
    }
    reasoning_steps_public.push(agent_step(
        "Safety Review",
        safety_summary.clone(),
        "done",
        safety_notes.clone(),
    ));
    reasoning_steps_public.push(agent_step(
        "Final Answer",
        format!("returned structured FleetOps answer with mode={mode}"),
        "done",
        vec![
            format!("answer_chars={}", answer.chars().count()),
            format!("suggested_actions={}", preanalysis.suggested_actions.len()),
        ],
    ));
    let agent_trace = FleetOpsAgentTrace {
        steps: reasoning_steps_public.clone(),
        tool_calls: tool_calls.clone(),
        safety_review: safety_summary,
    };

    AiChatResponse {
        ok: true,
        mode,
        agent_mode: agent_mode_name().to_string(),
        model: Some(config.model),
        answer,
        intent: intent_name(intent).to_string(),
        reasoning_steps_public,
        tool_calls,
        agent_trace,
        evidence,
        used_context,
        suggested_actions: preanalysis.suggested_actions,
        safety_notes,
        error,
    }
}

async fn gather_context(state: &ControllerState, request: &AiChatRequest) -> FleetOpsContext {
    let hosts = state.hosts();
    let events = state.recent_events(CONTEXT_EVENT_LIMIT);
    let incidents = state.incidents();
    let summary = state.fleet_summary();
    if !hosts.is_empty() || !events.is_empty() || !incidents.is_empty() {
        return typed_context(
            summary,
            hosts,
            events,
            incidents,
            request,
            "local-controller",
        );
    }

    match load_live_context(request).await {
        Some(context) => context,
        None => typed_context(summary, hosts, events, incidents, request, "local-empty"),
    }
}

fn typed_context(
    summary: FleetSummary,
    hosts: Vec<HostState>,
    events: Vec<EventEnvelope>,
    incidents: Vec<Incident>,
    request: &AiChatRequest,
    source: &str,
) -> FleetOpsContext {
    let hosts = hosts.into_iter().map(to_value).collect::<Vec<_>>();
    let events = events.into_iter().map(to_value).collect::<Vec<_>>();
    let incidents = incidents
        .into_iter()
        .take(CONTEXT_INCIDENT_LIMIT)
        .map(to_value)
        .collect::<Vec<_>>();
    build_context(
        serde_json::to_value(summary).unwrap_or_else(|_| json!({})),
        hosts,
        events,
        incidents,
        request,
        source,
    )
}

async fn load_live_context(request: &AiChatRequest) -> Option<FleetOpsContext> {
    let client = reqwest::Client::new();
    let summary = fetch_live_json(&client, "/api/fleet/summary").await?;
    let hosts = fetch_live_json(&client, "/api/hosts").await?;
    let events = fetch_live_json(&client, "/api/events?limit=50").await?;
    let incidents = fetch_live_json(&client, "/api/incidents").await?;
    let host_count = hosts.as_array().map_or(0, Vec::len);
    let event_count = events
        .get("events")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    if host_count == 0 && event_count == 0 {
        return None;
    }
    Some(build_context(
        summary,
        hosts.as_array().cloned().unwrap_or_default(),
        events
            .get("events")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default(),
        incidents
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .take(CONTEXT_INCIDENT_LIMIT)
            .collect(),
        request,
        "15vm-live-proxy",
    ))
}

fn build_context(
    summary: Value,
    hosts: Vec<Value>,
    events: Vec<Value>,
    incidents: Vec<Value>,
    request: &AiChatRequest,
    source: &str,
) -> FleetOpsContext {
    let selected_host_detail = request
        .host_id
        .as_deref()
        .and_then(|host_id| find_host(&hosts, host_id));
    let selected_incident_context = request
        .incident_id
        .as_deref()
        .and_then(|incident_id| find_incident(&incidents, incident_id));
    let ai_lite_reports = events
        .iter()
        .filter_map(|event| {
            event
                .get("ai_report")
                .filter(|report| !report.is_null())
                .cloned()
        })
        .collect::<Vec<_>>();
    FleetOpsContext {
        summary,
        hosts,
        events,
        incidents,
        ai_lite_reports,
        selected_host_detail,
        selected_incident_context,
        source: source.to_string(),
    }
}

async fn fetch_live_json(client: &reqwest::Client, path: &str) -> Option<Value> {
    let url = format!("{LIVE_FLEET_CONTROLLER_BASE}{path}");
    client
        .get(url)
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .ok()?
        .json::<Value>()
        .await
        .ok()
}

fn classify_user_intent(request: &AiChatRequest) -> AiChatIntent {
    if request.host_id.is_some() {
        return AiChatIntent::HostDetail;
    }
    if request.incident_id.is_some() {
        return AiChatIntent::IncidentSummary;
    }
    let text = request.message.to_ascii_lowercase();
    let has_any = |terms: &[&str]| terms.iter().any(|term| text.contains(term));
    if has_any(&[
        "dry-run",
        "dry run",
        "真实执行",
        "执行吗",
        "安全",
        "allowlist",
        "默认",
    ]) {
        AiChatIntent::SafetyQuestion
    } else if has_any(&["风险最高", "highest", "priority", "优先"]) {
        AiChatIntent::HighestRiskHost
    } else if has_any(&["incident", "故障单", "告警单"]) {
        AiChatIntent::IncidentSummary
    } else if has_any(&["root cause", "根因", "为什么"]) {
        AiChatIntent::RootCause
    } else if has_any(&["处置", "建议", "remediation", "处理"]) {
        AiChatIntent::RemediationSuggestion
    } else if has_any(&["event", "事件", "critical", "warning", "最近"]) {
        AiChatIntent::RecentEventsSummary
    } else if has_any(&["集群", "总体", "状态", "summary", "fleet"]) {
        AiChatIntent::FleetStatus
    } else {
        AiChatIntent::Unknown
    }
}

fn local_preanalysis(
    intent: AiChatIntent,
    request: &AiChatRequest,
    context: &FleetOpsContext,
) -> LocalPreanalysis {
    let total_hosts = summary_u64(context, "total_hosts", context.hosts.len() as u64);
    let online_hosts = summary_u64(context, "online_hosts", 0);
    let offline_hosts = summary_u64(context, "offline_hosts", 0);
    let warning_count = summary_u64(context, "warning_count", 0);
    let critical_count = summary_u64(context, "critical_count", 0);
    let top_host = selected_or_top_host(context);
    let recent_risky_events = risky_events(context)
        .into_iter()
        .take(5)
        .collect::<Vec<_>>();
    let recent_incident = selected_or_recent_incident(context);

    let top_host_line = top_host.as_ref().map_or_else(
        || "当前没有可用主机风险数据。".to_string(),
        |host| {
            format!(
                "当前优先关注主机是 `{}`，role={}，status={}，risk_level={}，event_count={}，warning_count={}，critical_count={}。",
                value_str(host, "host_id"),
                value_str(host, "normalized_role").if_unknown(value_str(host, "role")),
                value_str(host, "status"),
                value_str(host, "risk_level"),
                value_u64(host, "event_count"),
                value_u64(host, "warning_count"),
                value_u64(host, "critical_count")
            )
        },
    );
    let incident_line = recent_incident.as_ref().map_or_else(
        || "当前没有 active incident 数据。".to_string(),
        |incident| {
            format!(
                "最近 incident `{}`：risk_level={}，status={}，summary={}。",
                value_str(incident, "incident_id"),
                value_str(incident, "risk_level"),
                value_str(incident, "status"),
                value_str(incident, "summary")
            )
        },
    );
    let events_line = if recent_risky_events.is_empty() {
        "最近 50 条事件中没有 Critical/Warning 事件，当前看到的多为 Info 级采样事件。".to_string()
    } else {
        format!(
            "最近高风险事件：{}",
            recent_risky_events
                .iter()
                .map(event_brief)
                .collect::<Vec<_>>()
                .join("；")
        )
    };
    let intent_line = match intent {
        AiChatIntent::SafetyQuestion => {
            "处置建议不会由 AI 直接执行；本系统只允许通过 remediation dry-run 和 allowlist 做验证。"
        }
        AiChatIntent::HighestRiskHost => {
            "优先级判断基于 risk_level、critical_count、warning_count 和最近 incident。"
        }
        AiChatIntent::RootCause => {
            "根因判断优先引用 AI-lite report、event_type、severity、metrics 和 incident evidence。"
        }
        AiChatIntent::RemediationSuggestion => {
            "建议动作必须先 dry-run；真实执行需要人工确认和 allowlist 通过。"
        }
        _ => "分析基于 Controller 当前 fleet summary、hosts、events 和 incidents。",
    };

    let answer = format!(
        "当前判断：基于 Controller 数据，集群共有 {total_hosts} 台主机，在线 {online_hosts} 台，离线 {offline_hosts} 台；累计 warning_count={warning_count}，critical_count={critical_count}。\n\n关键证据：{top_host_line}\n{incident_line}\n{events_line}\n\n可能原因：如果存在 Warning/Critical 或 incident，应优先结合 event_type、metrics 和 AI-lite evidence 判断；如果当前只有 Info 事件，则证据显示集群处于采样观察状态。\n\n建议动作：先查看最高风险主机和最近 incident 的 evidence；需要处置时只运行 remediation dry-run，确认 safety_checks 和 allowlist，不直接执行命令。\n\n安全边界：{intent_line}\n\n用户问题：{}",
        request.message.trim()
    );

    let mut evidence = Vec::new();
    if let Some(host) = top_host {
        evidence.push(format!(
            "host={} role={} status={} risk={} warnings={} criticals={}",
            value_str(&host, "host_id"),
            value_str(&host, "normalized_role").if_unknown(value_str(&host, "role")),
            value_str(&host, "status"),
            value_str(&host, "risk_level"),
            value_u64(&host, "warning_count"),
            value_u64(&host, "critical_count")
        ));
    }
    if let Some(incident) = recent_incident {
        evidence.push(format!(
            "incident={} risk={} status={} summary={}",
            value_str(&incident, "incident_id"),
            value_str(&incident, "risk_level"),
            value_str(&incident, "status"),
            truncate(&value_str(&incident, "summary"), 160)
        ));
    }
    for event in recent_risky_events {
        evidence.push(event_brief(&event));
    }

    LocalPreanalysis {
        intent,
        answer,
        evidence,
        suggested_actions: vec![
            "刷新 Control Center 上下文，确认 heartbeat、events 和 incidents 是否继续变化。".to_string(),
            "对最高风险 host 或最近 incident 执行 AI-lite explain，保留 evidence。".to_string(),
            "需要处置时先运行 remediation dry-run，检查 executed=false、would_execute 和 safety_checks。".to_string(),
            "涉及真实变更时必须人工确认，并通过 allowlist/policy guard。".to_string(),
        ],
    }
}

async fn chat_completion(
    config: &ModelApiConfig,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let api_key = config
        .api_key
        .as_deref()
        .ok_or_else(|| "model API key is not configured".to_string())?;
    let client = reqwest::Client::builder()
        .no_proxy()
        .http1_only()
        .timeout(Duration::from_secs(config.timeout_secs))
        .build()
        .map_err(|err| format!("model API client build failed: {err}"))?;

    let mut last_error = None;
    for attempt in 1..=MODEL_API_RETRY_ATTEMPTS {
        match chat_completion_once(&client, config, api_key, system_prompt, user_prompt).await {
            Ok(answer) => return Ok(answer),
            Err(err) => {
                last_error = Some(err);
                if attempt < MODEL_API_RETRY_ATTEMPTS {
                    tokio::time::sleep(Duration::from_millis(250 * attempt as u64)).await;
                }
            }
        }
    }

    Err(format!(
        "model API request failed after {MODEL_API_RETRY_ATTEMPTS} attempts: {}",
        last_error.unwrap_or_else(|| "unknown error".to_string())
    ))
}

async fn chat_completion_once(
    client: &reqwest::Client,
    config: &ModelApiConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    match config.api_style {
        ModelApiStyle::ChatCompletions => {
            chat_completion_once_chat(client, config, api_key, system_prompt, user_prompt).await
        }
        ModelApiStyle::Responses => {
            chat_completion_once_responses(client, config, api_key, system_prompt, user_prompt)
                .await
        }
    }
}

async fn chat_completion_once_chat(
    client: &reqwest::Client,
    config: &ModelApiConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let url = format!("{}/chat/completions", config.base_url.trim_end_matches('/'));
    let body = ChatCompletionRequest {
        model: config.model.clone(),
        stream: false,
        temperature: 0.2,
        max_tokens: 900,
        messages: vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: user_prompt.to_string(),
            },
        ],
    };
    let response = client
        .post(url)
        .bearer_auth(api_key)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|err| format!("send failed: {}", sanitize_reqwest_error(&err)))?;
    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|err| format!("response read failed: {}", sanitize_reqwest_error(&err)))?;
    if !status.is_success() {
        return Err(format!("model API returned HTTP {status}"));
    }
    let value: Value =
        serde_json::from_str(&text).map_err(|err| format!("model API JSON parse failed: {err}"))?;
    parse_chat_completion_content(&value)
}

async fn chat_completion_once_responses(
    client: &reqwest::Client,
    config: &ModelApiConfig,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let url = format!("{}/responses", config.base_url.trim_end_matches('/'));
    let body = json!({
        "model": config.model,
        "instructions": system_prompt,
        "input": user_prompt,
        "stream": false,
        "store": false,
        "max_output_tokens": 900,
    });
    let response = client
        .post(url)
        .bearer_auth(api_key)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|err| format!("send failed: {}", sanitize_reqwest_error(&err)))?;
    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|err| format!("response read failed: {}", sanitize_reqwest_error(&err)))?;
    if !status.is_success() {
        return Err(format!("model API returned HTTP {status}"));
    }
    let value: Value =
        serde_json::from_str(&text).map_err(|err| format!("model API JSON parse failed: {err}"))?;
    parse_responses_content(&value)
}

fn parse_chat_completion_content(value: &Value) -> Result<String, String> {
    value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .map(|answer| answer.trim().to_string())
        .filter(|answer| !answer.is_empty())
        .ok_or_else(|| "model API response did not contain choices[0].message.content".to_string())
}

fn parse_responses_content(value: &Value) -> Result<String, String> {
    if let Some(answer) = value
        .get("output_text")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|answer| !answer.is_empty())
    {
        return Ok(answer.to_string());
    }

    let mut parts = Vec::new();
    if let Some(output) = value.get("output").and_then(Value::as_array) {
        for item in output {
            if let Some(content) = item.get("content").and_then(Value::as_array) {
                for part in content {
                    if let Some(text) = part
                        .get("text")
                        .or_else(|| part.get("output_text"))
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .filter(|text| !text.is_empty())
                    {
                        parts.push(text.to_string());
                    }
                }
            }
        }
    }

    if parts.is_empty() {
        Err("model API response did not contain responses output text".to_string())
    } else {
        Ok(parts.join("\n").trim().to_string())
    }
}

fn system_prompt() -> String {
    [
        "你是 Rust SysMonitor AI Fleet 的运维分析助手。",
        "你只能基于提供的 Controller 数据回答。",
        "你必须引用 evidence，例如 host_id、event_type、risk_level、metric、incident_id。",
        "如果证据不足，必须明确说“证据不足”。",
        "你不能执行命令。",
        "你不能 SSH。",
        "你不能建议绕过 allowlist。",
        "你不能建议直接执行 rm、kill、systemctl、ip、mount 等危险动作。",
        "如果需要处置，只能建议 remediation dry-run 或人工确认。",
        "请用中文回答。",
        "回答控制在 800 字以内，优先给出结论和证据。",
        "回答结构：",
        "1. 当前判断",
        "2. 关键证据",
        "3. 可能原因",
        "4. 建议动作",
        "5. 安全边界",
    ]
    .join("\n")
}

fn user_prompt(
    request: &AiChatRequest,
    context: &FleetOpsContext,
    preanalysis: &LocalPreanalysis,
) -> String {
    let mut context_json = json!({
        "user_question": request.message.trim(),
        "mode": request.mode.as_deref().unwrap_or("fleet"),
        "selected_host": request.host_id.as_deref(),
        "selected_incident": request.incident_id.as_deref(),
        "fleet_summary": compact_summary(&context.summary),
        "hosts": context.hosts.iter().map(compact_host).collect::<Vec<_>>(),
        "recent_events": context.events.iter().take(CONTEXT_EVENT_LIMIT).map(compact_event).collect::<Vec<_>>(),
        "incidents": context.incidents.iter().take(CONTEXT_INCIDENT_LIMIT).map(compact_incident).collect::<Vec<_>>(),
        "ai_lite_reports": context.ai_lite_reports.iter().take(8).cloned().collect::<Vec<_>>(),
        "local_preanalysis": {
            "intent": intent_name(preanalysis.intent),
            "answer": preanalysis.answer,
            "evidence": preanalysis.evidence,
            "suggested_actions": preanalysis.suggested_actions,
        }
    })
    .to_string();
    if context_json.len() > CONTEXT_TEXT_LIMIT {
        context_json.truncate(CONTEXT_TEXT_LIMIT);
        context_json.push_str("...[truncated]");
    }
    context_json
}

fn build_evidence(context: &FleetOpsContext) -> Vec<String> {
    let total_hosts = summary_u64(context, "total_hosts", context.hosts.len() as u64);
    let online_hosts = summary_u64(context, "online_hosts", 0);
    let warning_count = summary_u64(context, "warning_count", 0);
    let critical_count = summary_u64(context, "critical_count", 0);
    let mut evidence = vec![
        format!("context_source={}", context.source),
        format!("total_hosts={total_hosts}"),
        format!("online_hosts={online_hosts}"),
        format!("warning_count={warning_count}"),
        format!("critical_count={critical_count}"),
        format!("recent_events={}", context.events.len()),
        format!("incidents={}", context.incidents.len()),
        format!("ai_lite_reports={}", context.ai_lite_reports.len()),
    ];
    if let Some(host) = selected_or_top_host(context) {
        evidence.push(format!(
            "top_risk_host={} risk={} warnings={} criticals={}",
            value_str(&host, "host_id"),
            value_str(&host, "risk_level"),
            value_u64(&host, "warning_count"),
            value_u64(&host, "critical_count")
        ));
    }
    if let Some(incident) = selected_or_recent_incident(context) {
        evidence.push(format!(
            "recent_incident={} risk={} status={}",
            value_str(&incident, "incident_id"),
            value_str(&incident, "risk_level"),
            value_str(&incident, "status")
        ));
    }
    evidence
}

fn used_context(context: &FleetOpsContext) -> AiChatUsedContext {
    AiChatUsedContext {
        hosts: context.hosts.len(),
        events: context.events.len(),
        incidents: context.incidents.len(),
        ai_reports: context.ai_lite_reports.len(),
        selected_host: context
            .selected_host_detail
            .as_ref()
            .map(|host| value_str(host, "host_id")),
        selected_incident: context
            .selected_incident_context
            .as_ref()
            .map(|incident| value_str(incident, "incident_id")),
        source: context.source.clone(),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SafetyReview {
    pub has_risk: bool,
    pub notes: Vec<String>,
}

pub fn filter_dangerous_ai_suggestions(answer: &str) -> SafetyReview {
    let lower = answer.to_ascii_lowercase();
    let patterns = [
        "rm -rf",
        "kill -9",
        "pkill",
        "systemctl restart",
        "ip link",
        "ifconfig",
        "mount",
        "umount",
        "chmod 777",
        "sudo",
        "ssh",
        "curl | bash",
        "wget | sh",
        "绕过 allowlist",
        "关闭安全检查",
    ];
    let matches = patterns
        .iter()
        .filter(|pattern| lower.contains(&pattern.to_ascii_lowercase()))
        .map(|pattern| format!("模型回答包含需人工审核的动作或关键词：{pattern}"))
        .collect::<Vec<_>>();
    SafetyReview {
        has_risk: !matches.is_empty(),
        notes: matches,
    }
}

fn default_safety_notes() -> Vec<String> {
    vec![
        "AI 问答只读 Controller 数据，不执行命令。".to_string(),
        "前端不会接触模型 API Key；Key 仅从 Rust Controller 环境变量读取。".to_string(),
        "任何处置建议都必须先经过 remediation dry-run、allowlist 和人工确认。".to_string(),
    ]
}

fn agent_mode_name() -> &'static str {
    "agent_workflow_adapter"
}

fn agent_step(
    name: impl Into<String>,
    summary: impl Into<String>,
    status: impl Into<String>,
    evidence: Vec<String>,
) -> FleetOpsAgentStep {
    let evidence_count = evidence.len();
    FleetOpsAgentStep {
        name: name.into(),
        summary: summary.into(),
        status: status.into(),
        evidence_count,
        evidence,
    }
}

fn tool_call(
    tool_name: impl Into<String>,
    input_summary: impl Into<String>,
    output_summary: impl Into<String>,
    evidence: Vec<String>,
) -> FleetOpsToolCall {
    FleetOpsToolCall {
        tool_name: tool_name.into(),
        input_summary: input_summary.into(),
        output_summary: output_summary.into(),
        evidence,
    }
}

fn build_tool_calls(
    context: &FleetOpsContext,
    preanalysis: &LocalPreanalysis,
    used_context: &AiChatUsedContext,
) -> Vec<FleetOpsToolCall> {
    let top_host = selected_or_top_host(context);
    let recent_incident = selected_or_recent_incident(context);
    let risky_event_count = risky_events(context).len();
    vec![
        tool_call(
            "get_fleet_summary",
            "read fleet summary from Controller state or fixed 15 VM live proxy",
            format!(
                "total_hosts={}, online_hosts={}, offline_hosts={}, warning_count={}, critical_count={}",
                summary_u64(context, "total_hosts", context.hosts.len() as u64),
                summary_u64(context, "online_hosts", 0),
                summary_u64(context, "offline_hosts", 0),
                summary_u64(context, "warning_count", 0),
                summary_u64(context, "critical_count", 0)
            ),
            vec![format!("context_source={}", used_context.source)],
        ),
        tool_call(
            "list_hosts",
            "read host inventory and latest host risk counters",
            format!(
                "hosts={}, selected_or_top_host={}",
                used_context.hosts,
                top_host
                    .as_ref()
                    .map(|host| value_str(host, "host_id"))
                    .unwrap_or_else(|| "none".to_string())
            ),
            top_host
                .as_ref()
                .map(|host| {
                    vec![format!(
                        "host={} risk={} warnings={} criticals={}",
                        value_str(host, "host_id"),
                        value_str(host, "risk_level"),
                        value_u64(host, "warning_count"),
                        value_u64(host, "critical_count")
                    )]
                })
                .unwrap_or_default(),
        ),
        tool_call(
            "get_recent_events",
            format!("read up to {CONTEXT_EVENT_LIMIT} recent events"),
            format!(
                "events={}, risky_events={}",
                used_context.events, risky_event_count
            ),
            risky_events(context)
                .into_iter()
                .take(5)
                .map(|event| event_brief(&event))
                .collect(),
        ),
        tool_call(
            "get_incidents",
            format!("read up to {CONTEXT_INCIDENT_LIMIT} incidents"),
            format!(
                "incidents={}, selected_or_latest_incident={}",
                used_context.incidents,
                recent_incident
                    .as_ref()
                    .map(|incident| value_str(incident, "incident_id"))
                    .unwrap_or_else(|| "none".to_string())
            ),
            recent_incident
                .as_ref()
                .map(|incident| {
                    vec![format!(
                        "incident={} risk={} status={}",
                        value_str(incident, "incident_id"),
                        value_str(incident, "risk_level"),
                        value_str(incident, "status")
                    )]
                })
                .unwrap_or_default(),
        ),
        tool_call(
            "get_ai_lite_reports",
            "extract AI-lite reports attached to recent events",
            format!("ai_lite_reports={}", used_context.ai_reports),
            context
                .ai_lite_reports
                .iter()
                .take(3)
                .map(|report| truncate(&report.to_string(), 180))
                .collect(),
        ),
        tool_call(
            "local_preanalysis",
            "rank hosts, incidents and recent risky events before LLM call",
            format!("intent={}", intent_name(preanalysis.intent)),
            preanalysis.evidence.clone(),
        ),
        tool_call(
            "safety_review",
            "scan final answer for SSH, shell and unsafe remediation keywords",
            "pending until final answer is generated",
            Vec::new(),
        ),
    ]
}

fn invalid_response(message: impl Into<String>) -> (StatusCode, Json<AiChatResponse>) {
    (
        StatusCode::BAD_REQUEST,
        Json(AiChatResponse {
            ok: false,
            mode: "invalid_request".to_string(),
            agent_mode: agent_mode_name().to_string(),
            model: Some(ModelApiConfig::from_env().model),
            answer: String::new(),
            intent: "invalid_request".to_string(),
            reasoning_steps_public: vec![agent_step(
                "Request Validation",
                "request body was rejected before FleetOps Agent workflow started",
                "error",
                vec![],
            )],
            tool_calls: Vec::new(),
            agent_trace: FleetOpsAgentTrace {
                steps: vec![agent_step(
                    "Request Validation",
                    "request body was rejected before FleetOps Agent workflow started",
                    "error",
                    vec![],
                )],
                tool_calls: Vec::new(),
                safety_review: "not run because request was invalid".to_string(),
            },
            evidence: Vec::new(),
            used_context: AiChatUsedContext {
                hosts: 0,
                events: 0,
                incidents: 0,
                ai_reports: 0,
                selected_host: None,
                selected_incident: None,
                source: "none".to_string(),
            },
            suggested_actions: Vec::new(),
            safety_notes: default_safety_notes(),
            error: Some(message.into()),
        }),
    )
}

fn selected_or_top_host(context: &FleetOpsContext) -> Option<Value> {
    context
        .selected_host_detail
        .clone()
        .or_else(|| top_risk_host(context))
}

fn selected_or_recent_incident(context: &FleetOpsContext) -> Option<Value> {
    context
        .selected_incident_context
        .clone()
        .or_else(|| context.incidents.first().cloned())
}

fn top_risk_host(context: &FleetOpsContext) -> Option<Value> {
    if let Some(hosts) = context
        .summary
        .get("top_risk_hosts")
        .and_then(Value::as_array)
        .filter(|hosts| !hosts.is_empty())
    {
        return hosts.first().cloned();
    }
    context.hosts.iter().cloned().max_by_key(host_risk_rank)
}

fn host_risk_rank(host: &Value) -> u8 {
    let rank = match value_str(host, "risk_level").to_ascii_lowercase().as_str() {
        "critical" => risk_rank(&AiRiskLevel::Critical),
        "high" => risk_rank(&AiRiskLevel::High),
        "medium" | "warning" => risk_rank(&AiRiskLevel::Medium),
        _ => risk_rank(&AiRiskLevel::Low),
    };
    rank.saturating_mul(10)
        .saturating_add(value_u64(host, "critical_count").min(9) as u8)
        .saturating_add(value_u64(host, "warning_count").min(9) as u8)
        .saturating_add(value_u64(host, "event_count").min(9) as u8)
}

fn risky_events(context: &FleetOpsContext) -> Vec<Value> {
    context
        .events
        .iter()
        .filter(|event| {
            let severity = nested_str(event, &["event", "severity"]).to_ascii_lowercase();
            matches!(severity.as_str(), "critical" | "warning")
        })
        .cloned()
        .collect()
}

fn event_brief(event: &Value) -> String {
    let metric = event
        .get("event")
        .and_then(|inner| inner.get("metrics"))
        .and_then(Value::as_array)
        .and_then(|metrics| metrics.first())
        .map(|metric| {
            format!(
                "{}={}",
                value_str(metric, "name"),
                metric
                    .get("value")
                    .map_or("unknown".to_string(), Value::to_string)
            )
        })
        .unwrap_or_else(|| "metric=unavailable".to_string());
    format!(
        "host={} event_type={} severity={} source={} {metric}",
        value_str(event, "host_id"),
        nested_str(event, &["event", "event_type"]),
        nested_str(event, &["event", "severity"]),
        nested_str(event, &["event", "source"])
    )
}

fn compact_summary(summary: &Value) -> Value {
    json!({
        "total_hosts": summary.get("total_hosts"),
        "online_hosts": summary.get("online_hosts"),
        "offline_hosts": summary.get("offline_hosts"),
        "warning_count": summary.get("warning_count"),
        "critical_count": summary.get("critical_count"),
        "latest_event_count": summary.get("latest_event_count"),
    })
}

fn compact_host(host: &Value) -> Value {
    json!({
        "host_id": host.get("host_id"),
        "role": host.get("role"),
        "normalized_role": host.get("normalized_role"),
        "status": host.get("status"),
        "risk_level": host.get("risk_level"),
        "event_count": host.get("event_count"),
        "warning_count": host.get("warning_count"),
        "critical_count": host.get("critical_count"),
        "latest_metrics": host.get("latest_metrics"),
    })
}

fn compact_event(event: &Value) -> Value {
    json!({
        "host_id": event.get("host_id"),
        "role": event.get("role"),
        "timestamp": event.get("timestamp"),
        "event_type": nested_value(event, &["event", "event_type"]),
        "severity": nested_value(event, &["event", "severity"]),
        "source": nested_value(event, &["event", "source"]),
        "message": nested_value(event, &["event", "message"]),
        "metrics": nested_value(event, &["event", "metrics"]),
        "ai_report": event.get("ai_report"),
    })
}

fn compact_incident(incident: &Value) -> Value {
    json!({
        "incident_id": incident.get("incident_id"),
        "title": incident.get("title"),
        "risk_level": incident.get("risk_level"),
        "affected_hosts": incident.get("affected_hosts"),
        "event_types": incident.get("event_types"),
        "summary": incident.get("summary"),
        "status": incident.get("status"),
        "evidence": incident.get("evidence"),
    })
}

fn find_host(hosts: &[Value], host_id: &str) -> Option<Value> {
    hosts
        .iter()
        .find(|host| {
            value_str(host, "host_id") == host_id || value_str(host, "hostname") == host_id
        })
        .cloned()
}

fn find_incident(incidents: &[Value], incident_id: &str) -> Option<Value> {
    incidents
        .iter()
        .find(|incident| value_str(incident, "incident_id") == incident_id)
        .cloned()
}

fn summary_u64(context: &FleetOpsContext, key: &str, fallback: u64) -> u64 {
    context
        .summary
        .get(key)
        .and_then(Value::as_u64)
        .unwrap_or(fallback)
}

fn value_str(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string()
}

fn nested_str(value: &Value, path: &[&str]) -> String {
    nested_value(value, path)
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string()
}

fn nested_value<'a>(value: &'a Value, path: &[&str]) -> Option<&'a Value> {
    let mut current = value;
    for key in path {
        current = current.get(*key)?;
    }
    Some(current)
}

fn value_u64(value: &Value, key: &str) -> u64 {
    value.get(key).and_then(Value::as_u64).unwrap_or(0)
}

fn to_value<T: Serialize>(value: T) -> Value {
    serde_json::to_value(value).unwrap_or(Value::Null)
}

fn intent_name(intent: AiChatIntent) -> &'static str {
    match intent {
        AiChatIntent::FleetStatus => "fleet_status",
        AiChatIntent::HighestRiskHost => "highest_risk_host",
        AiChatIntent::IncidentSummary => "incident_summary",
        AiChatIntent::RootCause => "root_cause",
        AiChatIntent::RemediationSuggestion => "remediation_suggestion",
        AiChatIntent::HostDetail => "host_detail",
        AiChatIntent::RecentEventsSummary => "recent_events_summary",
        AiChatIntent::SafetyQuestion => "safety_question",
        AiChatIntent::Unknown => "unknown",
    }
}

fn dedup_strings(items: &mut Vec<String>) {
    let mut seen = std::collections::BTreeSet::new();
    items.retain(|item| seen.insert(item.clone()));
}

fn truncate(value: &str, limit: usize) -> String {
    if value.chars().count() <= limit {
        return value.to_string();
    }
    let mut output = value.chars().take(limit).collect::<String>();
    output.push_str("...");
    output
}

fn redact_error(error: String) -> String {
    let mut output = error;
    for name in [
        "XFORGE_MODEL_API_KEY",
        "MODEL_API_KEY",
        "Authorization",
        "Bearer",
    ] {
        output = output.replace(name, "[redacted]");
    }
    output
}

fn sanitize_reqwest_error(error: &reqwest::Error) -> String {
    let mut tags = Vec::new();
    if error.is_timeout() {
        tags.push("timeout");
    }
    if error.is_connect() {
        tags.push("connect");
    }
    if error.is_request() {
        tags.push("request");
    }
    if error.is_body() {
        tags.push("body");
    }
    if error.is_decode() {
        tags.push("decode");
    }

    let mut message = if tags.is_empty() {
        error.to_string()
    } else {
        format!("{}: {error}", tags.join(","))
    };
    if let Some(source) = std::error::Error::source(error) {
        message.push_str("; source=");
        message.push_str(&source.to_string());
    }
    redact_error(message)
}

trait UnknownFallback {
    fn if_unknown(self, fallback: String) -> String;
}

impl UnknownFallback for String {
    fn if_unknown(self, fallback: String) -> String {
        if matches!(self.as_str(), "" | "unknown" | "n/a" | "na" | "null" | "-") {
            fallback
        } else {
            self
        }
    }
}

#[cfg(not(test))]
fn model_api_key() -> Option<String> {
    env::var("XFORGE_MODEL_API_KEY")
        .or_else(|_| env::var("MODEL_API_KEY"))
        .or_else(|_| env::var("OPENAI_API_KEY"))
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

#[cfg(test)]
fn model_api_key() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_context() -> FleetOpsContext {
        build_context(
            json!({
                "total_hosts": 2,
                "online_hosts": 2,
                "offline_hosts": 0,
                "warning_count": 3,
                "critical_count": 1
            }),
            vec![
                json!({
                    "host_id": "vm-web-1",
                    "normalized_role": "web",
                    "status": "Online",
                    "risk_level": "Low",
                    "event_count": 2,
                    "warning_count": 0,
                    "critical_count": 0
                }),
                json!({
                    "host_id": "vm-db-1",
                    "normalized_role": "database",
                    "status": "Online",
                    "risk_level": "Critical",
                    "event_count": 9,
                    "warning_count": 2,
                    "critical_count": 1
                }),
            ],
            vec![json!({
                "host_id": "vm-db-1",
                "timestamp": 1,
                "event": {
                    "event_type": "disk_usage_high",
                    "severity": "Critical",
                    "source": "disk",
                    "message": "disk high",
                    "metrics": [{"name": "disk.usage", "value": 91.2}]
                },
                "ai_report": {
                    "root_cause": "test fill file",
                    "suggested_actions": ["dry-run cleanup"]
                }
            })],
            vec![json!({
                "incident_id": "inc-1",
                "risk_level": "Critical",
                "status": "open",
                "summary": "disk pressure on vm-db-1"
            })],
            &AiChatRequest {
                message: "哪台主机风险最高？".to_string(),
                mode: Some("fleet".to_string()),
                host_id: None,
                incident_id: None,
                use_llm: None,
            },
            "test",
        )
    }

    #[test]
    fn fallback_mentions_highest_risk_host() {
        let request = AiChatRequest {
            message: "哪台主机风险最高？".to_string(),
            mode: Some("fleet".to_string()),
            host_id: None,
            incident_id: None,
            use_llm: None,
        };
        let context = sample_context();
        let analysis = local_preanalysis(classify_user_intent(&request), &request, &context);
        assert!(analysis.answer.contains("vm-db-1"));
        assert!(analysis.answer.contains("remediation dry-run"));
    }

    #[test]
    fn fallback_answers_dry_run_safety_question() {
        let request = AiChatRequest {
            message: "这些处置建议会真实执行吗？".to_string(),
            mode: Some("fleet".to_string()),
            host_id: None,
            incident_id: None,
            use_llm: None,
        };
        let context = sample_context();
        let analysis = local_preanalysis(classify_user_intent(&request), &request, &context);
        assert!(
            analysis.answer.contains("不会由 AI 直接执行") || analysis.answer.contains("dry-run")
        );
        assert!(analysis.answer.contains("allowlist"));
    }

    #[test]
    fn safety_filter_detects_dangerous_suggestions() {
        let review = filter_dangerous_ai_suggestions("请 ssh 到机器后执行 rm -rf /tmp/demo");
        assert!(review.has_risk);
        assert!(review.notes.iter().any(|note| note.contains("ssh")));
        assert!(review.notes.iter().any(|note| note.contains("rm -rf")));
    }

    #[test]
    fn parses_openai_chat_completion_content() {
        let value = json!({
            "choices": [{
                "message": { "content": "答案" }
            }]
        });
        assert_eq!(
            parse_chat_completion_content(&value).expect("content"),
            "答案"
        );
    }

    #[test]
    fn parses_responses_api_content() {
        let value = json!({
            "output": [{
                "type": "message",
                "content": [{
                    "type": "output_text",
                    "text": "响应答案"
                }]
            }]
        });
        assert_eq!(
            parse_responses_content(&value).expect("content"),
            "响应答案"
        );
    }
}
