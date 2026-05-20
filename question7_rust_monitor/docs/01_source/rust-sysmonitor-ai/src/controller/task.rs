use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::event::alert::current_timestamp_secs;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PermissionMode {
    Safe,
    Ops,
    Danger,
}

impl Default for PermissionMode {
    fn default() -> Self {
        Self::Safe
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskStatus {
    Pending,
    Assigned,
    Running,
    Success,
    Failed,
    TimedOut,
    Rejected,
    Cancelled,
    RolledBack,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskType {
    RunCommand,
    SshCommand,
    UploadFile,
    WriteFile,
    DeploySystemdService,
    DeployDockerCompose,
    DeployStaticSite,
    DeployAppTemplate,
    HealthCheck,
    Rollback,
    Batch,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ExecutorKind {
    Agent,
    Ssh,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub enum TaskRisk {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RemoteTask {
    pub task_id: String,
    pub host_id: String,
    pub executor: ExecutorKind,
    pub task_type: TaskType,
    pub title: String,
    pub description: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub script: Option<String>,
    pub file_path: Option<String>,
    pub file_content: Option<String>,
    pub compose_yaml: Option<String>,
    pub env_file: Option<String>,
    pub service_name: Option<String>,
    pub working_dir: Option<String>,
    pub timeout_secs: u64,
    pub dry_run: bool,
    pub confirm_danger: bool,
    pub permission_mode: PermissionMode,
    pub risk: TaskRisk,
    pub status: TaskStatus,
    pub created_at: String,
    pub assigned_at: Option<String>,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub created_by: String,
    pub safety_checks: Vec<String>,
    pub audit_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TaskResult {
    pub task_id: String,
    pub host_id: String,
    pub executor: ExecutorKind,
    pub status: TaskStatus,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub message: String,
    pub started_at: String,
    pub finished_at: String,
    pub duration_ms: u128,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AuditLogEntry {
    pub audit_id: String,
    pub task_id: String,
    pub host_id: String,
    pub executor: ExecutorKind,
    pub permission_mode: PermissionMode,
    pub action: String,
    pub requester: String,
    pub dry_run: bool,
    pub confirm_danger: bool,
    pub allowed: bool,
    pub reason: String,
    pub command_preview: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PolicyDecision {
    pub allowed: bool,
    pub reason: String,
    pub safety_checks: Vec<String>,
    pub normalized_command: Option<String>,
    pub risk: TaskRisk,
    pub mode: PermissionMode,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CreateTaskRequest {
    pub host_id: String,
    pub executor: ExecutorKind,
    pub task_type: TaskType,
    pub title: Option<String>,
    pub description: Option<String>,
    pub command: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    pub script: Option<String>,
    pub file_path: Option<String>,
    pub file_content: Option<String>,
    pub compose_yaml: Option<String>,
    pub env_file: Option<String>,
    pub service_name: Option<String>,
    pub working_dir: Option<String>,
    pub timeout_secs: Option<u64>,
    #[serde(default)]
    pub dry_run: bool,
    #[serde(default)]
    pub confirm_danger: bool,
    pub permission_mode: Option<PermissionMode>,
    pub risk: Option<TaskRisk>,
    pub created_by: Option<String>,
    #[serde(default)]
    pub metadata: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CreateTaskResponse {
    pub task: RemoteTask,
    pub decision: PolicyDecision,
    pub result: Option<TaskResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TaskListResponse {
    pub tasks: Vec<RemoteTask>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AuditListResponse {
    pub audit: Vec<AuditLogEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AgentTaskPollResponse {
    pub task: Option<RemoteTask>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SshExecutionOutput {
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub status: TaskStatus,
    pub message: String,
    pub duration_ms: u128,
    pub evidence: Vec<String>,
}

pub fn new_id(prefix: &str) -> String {
    format!("{prefix}-{}", Uuid::new_v4())
}

pub fn now_string() -> String {
    current_timestamp_secs().to_string()
}

impl RemoteTask {
    pub fn from_request(
        request: CreateTaskRequest,
        permission_mode: PermissionMode,
        default_timeout_secs: u64,
    ) -> Self {
        let task_id = new_id("task");
        let audit_id = new_id("audit");
        let title = request
            .title
            .unwrap_or_else(|| format!("{:?} on {}", request.task_type, request.host_id));
        Self {
            task_id,
            host_id: request.host_id,
            executor: request.executor,
            task_type: request.task_type,
            title,
            description: request.description.unwrap_or_default(),
            command: request.command,
            args: request.args,
            script: request.script,
            file_path: request.file_path,
            file_content: request.file_content,
            compose_yaml: request.compose_yaml,
            env_file: request.env_file,
            service_name: request.service_name,
            working_dir: request.working_dir,
            timeout_secs: request.timeout_secs.unwrap_or(default_timeout_secs),
            dry_run: request.dry_run,
            confirm_danger: request.confirm_danger,
            permission_mode,
            risk: request.risk.unwrap_or(TaskRisk::Low),
            status: TaskStatus::Pending,
            created_at: now_string(),
            assigned_at: None,
            started_at: None,
            finished_at: None,
            created_by: request
                .created_by
                .unwrap_or_else(|| "controller-api".to_string()),
            safety_checks: Vec::new(),
            audit_id,
        }
    }

    pub fn command_preview(&self) -> String {
        let mut parts = Vec::new();
        if let Some(command) = &self.command {
            parts.push(command.clone());
        }
        parts.extend(self.args.clone());
        if let Some(path) = &self.file_path {
            parts.push(format!("file_path={path}"));
        }
        if let Some(service) = &self.service_name {
            parts.push(format!("service={service}"));
        }
        if let Some(working_dir) = &self.working_dir {
            parts.push(format!("working_dir={working_dir}"));
        }
        if parts.is_empty() {
            format!("{:?}", self.task_type)
        } else {
            parts.join(" ")
        }
    }

    pub fn audit_entry(&self, decision: &PolicyDecision, action: &str) -> AuditLogEntry {
        AuditLogEntry {
            audit_id: self.audit_id.clone(),
            task_id: self.task_id.clone(),
            host_id: self.host_id.clone(),
            executor: self.executor.clone(),
            permission_mode: decision.mode.clone(),
            action: action.to_string(),
            requester: self.created_by.clone(),
            dry_run: self.dry_run,
            confirm_danger: self.confirm_danger,
            allowed: decision.allowed,
            reason: decision.reason.clone(),
            command_preview: self.command_preview(),
            timestamp: now_string(),
        }
    }
}

pub fn task_result_from_decision(task: &RemoteTask, decision: &PolicyDecision) -> TaskResult {
    let now = now_string();
    TaskResult {
        task_id: task.task_id.clone(),
        host_id: task.host_id.clone(),
        executor: task.executor.clone(),
        status: if decision.allowed {
            TaskStatus::Success
        } else {
            TaskStatus::Rejected
        },
        exit_code: None,
        stdout: if decision.allowed && task.dry_run {
            format!("dry-run: {}", task.command_preview())
        } else {
            String::new()
        },
        stderr: String::new(),
        message: decision.reason.clone(),
        started_at: now.clone(),
        finished_at: now,
        duration_ms: 0,
        evidence: decision.safety_checks.clone(),
    }
}
