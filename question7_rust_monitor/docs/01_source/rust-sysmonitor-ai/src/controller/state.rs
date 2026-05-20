use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

use parking_lot::RwLock;

use crate::agent::{AgentRegistration, EventEnvelope, HeartbeatRequest};
use crate::ai::{AiRiskLevel, risk_rank};
use crate::controller::config::ControllerConfigFile;
use crate::controller::deployment::{
    DeploymentPlan, DeploymentStatus, DeploymentTemplate, builtin_templates,
};
use crate::controller::event_store::{event_risk, is_critical, is_warning, max_risk, trim_events};
use crate::controller::host_registry::{
    host_from_event, host_from_registration, normalize_role, with_offline_status,
};
use crate::controller::incident::upsert_incident;
use crate::controller::models::{FleetSummary, HostLatestMetrics, HostState, Incident};
use crate::controller::task::{
    AuditLogEntry, PolicyDecision, RemoteTask, TaskResult, TaskStatus, task_result_from_decision,
};
use crate::event::alert::current_timestamp_secs;

#[derive(Debug)]
struct ControllerMemory {
    hosts: HashMap<String, HostState>,
    events: VecDeque<EventEnvelope>,
    incidents: VecDeque<Incident>,
    tasks: HashMap<String, RemoteTask>,
    task_results: HashMap<String, TaskResult>,
    host_task_queues: HashMap<String, VecDeque<String>>,
    deployments: HashMap<String, DeploymentPlan>,
    deployment_templates: HashMap<String, DeploymentTemplate>,
    audit_logs: VecDeque<AuditLogEntry>,
    started_at: u64,
    config: ControllerConfigFile,
}

#[derive(Debug, Clone)]
pub struct ControllerState {
    inner: Arc<RwLock<ControllerMemory>>,
}

impl ControllerState {
    pub fn new(config: ControllerConfigFile) -> Self {
        Self {
            inner: Arc::new(RwLock::new(ControllerMemory {
                hosts: HashMap::new(),
                events: VecDeque::new(),
                incidents: VecDeque::new(),
                tasks: HashMap::new(),
                task_results: HashMap::new(),
                host_task_queues: HashMap::new(),
                deployments: HashMap::new(),
                deployment_templates: builtin_templates()
                    .into_iter()
                    .map(|template| (template.template_id.clone(), template))
                    .collect(),
                audit_logs: VecDeque::new(),
                started_at: current_timestamp_secs(),
                config,
            })),
        }
    }

    pub fn config(&self) -> ControllerConfigFile {
        self.inner.read().config.clone()
    }

    pub fn started_at(&self) -> u64 {
        self.inner.read().started_at
    }

    pub fn register(&self, registration: AgentRegistration) -> HostState {
        let now = current_timestamp_secs();
        let mut memory = self.inner.write();
        let previous = memory.hosts.get(&registration.host_id).cloned();
        let mut host = host_from_registration(&registration, now);
        if let Some(previous) = previous {
            host.event_count = previous.event_count;
            host.warning_count = previous.warning_count;
            host.critical_count = previous.critical_count;
            host.last_event_at = previous.last_event_at;
            host.risk_level = previous.risk_level;
            host.registered_at = previous.registered_at;
            host.uptime_secs = previous.uptime_secs;
            host.latest_metrics = previous.latest_metrics;
        }
        host.normalized_role = normalize_role(&host.role, &host.host_id);
        memory.hosts.insert(host.host_id.clone(), host.clone());
        host
    }

    pub fn heartbeat(&self, heartbeat: HeartbeatRequest) -> HostState {
        let now = current_timestamp_secs();
        let mut memory = self.inner.write();
        let host = memory
            .hosts
            .entry(heartbeat.host_id.clone())
            .or_insert_with(|| HostState {
                host_id: heartbeat.host_id.clone(),
                role: "unknown".to_string(),
                normalized_role: normalize_role("unknown", &heartbeat.host_id),
                hostname: heartbeat.host_id.clone(),
                ip: "unknown".to_string(),
                os: "unknown".to_string(),
                arch: "unknown".to_string(),
                agent_version: "unknown".to_string(),
                status: heartbeat.status.clone(),
                registered_at: now,
                last_heartbeat_at: None,
                uptime_secs: None,
                last_event_at: None,
                risk_level: AiRiskLevel::Low,
                event_count: 0,
                warning_count: 0,
                critical_count: 0,
                latest_metrics: None,
            });
        host.status = heartbeat.status;
        host.normalized_role = normalize_role(&host.role, &host.host_id);
        host.last_heartbeat_at = Some(heartbeat.timestamp);
        host.uptime_secs = Some(heartbeat.uptime_secs);
        if heartbeat.last_event_at.is_some() {
            host.last_event_at = heartbeat.last_event_at;
        }
        host.clone()
    }

    pub fn ingest_event(&self, envelope: EventEnvelope) -> String {
        let now = current_timestamp_secs();
        let event_id = envelope.event.id.clone();
        let mut memory = self.inner.write();

        if !memory.hosts.contains_key(&envelope.host_id) {
            let host = host_from_event(&envelope, now);
            memory.hosts.insert(envelope.host_id.clone(), host);
        }

        if let Some(host) = memory.hosts.get_mut(&envelope.host_id) {
            host.last_event_at = Some(envelope.timestamp);
            host.event_count = host.event_count.saturating_add(1);
            host.normalized_role = normalize_role(&host.role, &host.host_id);
            if is_warning(&envelope) {
                host.warning_count = host.warning_count.saturating_add(1);
            }
            if is_critical(&envelope) {
                host.critical_count = host.critical_count.saturating_add(1);
            }
            let incoming_risk = event_risk(&envelope);
            host.risk_level = max_risk(&host.risk_level, &incoming_risk);
            update_latest_metrics(host, &envelope);
        }

        memory.events.push_back(envelope.clone());
        let event_limit = memory.config.controller.event_retention_limit;
        trim_events(&mut memory.events, event_limit);
        let incident_limit = memory.config.controller.incident_retention_limit;
        upsert_incident(&mut memory.incidents, incident_limit, &envelope, now);
        event_id
    }

    pub fn hosts(&self) -> Vec<HostState> {
        let memory = self.inner.read();
        let now = current_timestamp_secs();
        let mut hosts = memory
            .hosts
            .values()
            .cloned()
            .map(|host| {
                with_offline_status(host, now, memory.config.controller.host_offline_after_secs)
            })
            .collect::<Vec<_>>();
        hosts.sort_by(|left, right| left.host_id.cmp(&right.host_id));
        hosts
    }

    pub fn host(&self, host_id: &str) -> Option<HostState> {
        let memory = self.inner.read();
        let now = current_timestamp_secs();
        memory.hosts.get(host_id).cloned().map(|host| {
            with_offline_status(host, now, memory.config.controller.host_offline_after_secs)
        })
    }

    pub fn recent_events(&self, limit: usize) -> Vec<EventEnvelope> {
        let memory = self.inner.read();
        let take = limit.min(memory.events.len());
        memory.events.iter().rev().take(take).cloned().collect()
    }

    pub fn incidents(&self) -> Vec<Incident> {
        self.inner.read().incidents.iter().rev().cloned().collect()
    }

    pub fn find_event(&self, event_id: &str) -> Option<EventEnvelope> {
        self.inner
            .read()
            .events
            .iter()
            .rev()
            .find(|envelope| envelope.event.id == event_id)
            .cloned()
    }

    pub fn fleet_summary(&self) -> FleetSummary {
        let hosts = self.hosts();
        let events = self.recent_events(100);
        let incidents = self.incidents();
        let total_hosts = hosts.len();
        let online_hosts = hosts
            .iter()
            .filter(|host| matches!(host.status, crate::agent::AgentStatus::Online))
            .count();
        let offline_hosts = hosts
            .iter()
            .filter(|host| matches!(host.status, crate::agent::AgentStatus::Offline))
            .count();
        let degraded_hosts = hosts
            .iter()
            .filter(|host| matches!(host.status, crate::agent::AgentStatus::Degraded))
            .count();
        let warning_count = hosts.iter().map(|host| host.warning_count).sum();
        let critical_count = hosts.iter().map(|host| host.critical_count).sum();
        let mut top_risk_hosts = hosts
            .iter()
            .filter(|host| risk_rank(&host.risk_level) >= risk_rank(&AiRiskLevel::Medium))
            .cloned()
            .collect::<Vec<_>>();
        top_risk_hosts
            .sort_by(|left, right| risk_rank(&right.risk_level).cmp(&risk_rank(&left.risk_level)));
        top_risk_hosts.truncate(10);

        FleetSummary {
            total_hosts,
            online_hosts,
            offline_hosts,
            degraded_hosts,
            warning_count,
            critical_count,
            latest_event_count: events.len(),
            top_risk_hosts,
            recent_incidents: incidents.into_iter().take(10).collect(),
        }
    }

    pub fn deployment_templates(&self) -> Vec<DeploymentTemplate> {
        let mut templates = self
            .inner
            .read()
            .deployment_templates
            .values()
            .cloned()
            .collect::<Vec<_>>();
        templates.sort_by(|left, right| left.template_id.cmp(&right.template_id));
        templates
    }

    pub fn deployment_template(&self, template_id: &str) -> Option<DeploymentTemplate> {
        self.inner
            .read()
            .deployment_templates
            .get(template_id)
            .cloned()
    }

    pub fn insert_task_decision(
        &self,
        mut task: RemoteTask,
        decision: PolicyDecision,
    ) -> TaskResult {
        task.safety_checks = decision.safety_checks.clone();
        if !decision.allowed {
            task.status = TaskStatus::Rejected;
        } else if task.dry_run {
            task.status = TaskStatus::Success;
        } else if matches!(task.executor, crate::controller::task::ExecutorKind::Agent) {
            task.status = TaskStatus::Pending;
        } else {
            task.status = TaskStatus::Running;
        }
        let result = task_result_from_decision(&task, &decision);
        let audit = task.audit_entry(&decision, "task.create");
        let mut memory = self.inner.write();
        if matches!(task.executor, crate::controller::task::ExecutorKind::Agent)
            && decision.allowed
            && !task.dry_run
        {
            memory
                .host_task_queues
                .entry(task.host_id.clone())
                .or_default()
                .push_back(task.task_id.clone());
        }
        memory.tasks.insert(task.task_id.clone(), task.clone());
        memory
            .task_results
            .insert(task.task_id.clone(), result.clone());
        let audit_limit = memory.config.tasks.task_retention_limit;
        push_audit(&mut memory.audit_logs, audit_limit, audit);
        trim_tasks(&mut memory);
        result
    }

    pub fn store_task_result(&self, result: TaskResult) {
        let mut memory = self.inner.write();
        if let Some(task) = memory.tasks.get_mut(&result.task_id) {
            task.status = result.status.clone();
            task.finished_at = Some(result.finished_at.clone());
            if task.started_at.is_none() {
                task.started_at = Some(result.started_at.clone());
            }
        }
        memory.task_results.insert(result.task_id.clone(), result);
        trim_tasks(&mut memory);
    }

    pub fn task(&self, task_id: &str) -> Option<RemoteTask> {
        self.inner.read().tasks.get(task_id).cloned()
    }

    pub fn task_result(&self, task_id: &str) -> Option<TaskResult> {
        self.inner.read().task_results.get(task_id).cloned()
    }

    pub fn tasks(&self, limit: usize) -> Vec<RemoteTask> {
        let memory = self.inner.read();
        let mut tasks = memory.tasks.values().cloned().collect::<Vec<_>>();
        tasks.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        tasks.truncate(limit);
        tasks
    }

    pub fn task_results(&self, limit: usize) -> Vec<TaskResult> {
        let memory = self.inner.read();
        let mut results = memory.task_results.values().cloned().collect::<Vec<_>>();
        results.sort_by(|left, right| right.finished_at.cmp(&left.finished_at));
        results.truncate(limit);
        results
    }

    pub fn poll_task_for_host(&self, host_id: &str) -> Option<RemoteTask> {
        let mut memory = self.inner.write();
        let task_id = memory
            .host_task_queues
            .get_mut(host_id)
            .and_then(VecDeque::pop_front)?;
        let assigned_at = crate::controller::task::now_string();
        let task = memory.tasks.get_mut(&task_id)?;
        task.status = TaskStatus::Assigned;
        task.assigned_at = Some(assigned_at);
        Some(task.clone())
    }

    pub fn insert_deployment(
        &self,
        mut plan: DeploymentPlan,
        decisions: Vec<(String, PolicyDecision)>,
    ) -> DeploymentPlan {
        let mut memory = self.inner.write();
        for task in &mut plan.tasks {
            if let Some((_, decision)) = decisions
                .iter()
                .find(|(task_id, _)| task_id == &task.task_id)
            {
                task.safety_checks = decision.safety_checks.clone();
                if !decision.allowed {
                    task.status = TaskStatus::Rejected;
                    plan.status = DeploymentStatus::Rejected;
                } else if task.dry_run {
                    task.status = TaskStatus::Success;
                }
                let result = task_result_from_decision(task, decision);
                let audit = task.audit_entry(decision, "deployment.plan");
                memory.tasks.insert(task.task_id.clone(), task.clone());
                memory.task_results.insert(task.task_id.clone(), result);
                let audit_limit = memory.config.tasks.task_retention_limit;
                push_audit(&mut memory.audit_logs, audit_limit, audit);
            }
        }
        if plan.status != DeploymentStatus::Rejected && plan.dry_run {
            plan.status = DeploymentStatus::DryRun;
        }
        memory
            .deployments
            .insert(plan.deployment_id.clone(), plan.clone());
        trim_tasks(&mut memory);
        plan
    }

    pub fn deployments(&self) -> Vec<DeploymentPlan> {
        let mut deployments = self
            .inner
            .read()
            .deployments
            .values()
            .cloned()
            .collect::<Vec<_>>();
        deployments.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        deployments
    }

    pub fn deployment(&self, deployment_id: &str) -> Option<DeploymentPlan> {
        self.inner.read().deployments.get(deployment_id).cloned()
    }

    pub fn update_deployment(&self, plan: DeploymentPlan) {
        self.inner
            .write()
            .deployments
            .insert(plan.deployment_id.clone(), plan);
    }

    pub fn audit_logs(&self, limit: usize) -> Vec<AuditLogEntry> {
        let memory = self.inner.read();
        memory
            .audit_logs
            .iter()
            .rev()
            .take(limit)
            .cloned()
            .collect()
    }
}

fn update_latest_metrics(host: &mut HostState, envelope: &EventEnvelope) {
    if envelope.event.metrics.is_empty() {
        return;
    }
    let metrics = host
        .latest_metrics
        .get_or_insert_with(HostLatestMetrics::default);
    for metric in &envelope.event.metrics {
        let updated_at = if metric.timestamp > 0 {
            metric.timestamp
        } else {
            envelope.timestamp
        };
        metrics.update_metric(&metric.name, metric.value, updated_at);
    }
}

fn push_audit(audit_logs: &mut VecDeque<AuditLogEntry>, limit: usize, entry: AuditLogEntry) {
    audit_logs.push_back(entry);
    while audit_logs.len() > limit {
        let _ = audit_logs.pop_front();
    }
}

fn trim_tasks(memory: &mut ControllerMemory) {
    let limit = memory.config.tasks.task_retention_limit;
    if memory.tasks.len() <= limit {
        return;
    }
    let mut task_ids = memory
        .tasks
        .values()
        .map(|task| (task.created_at.clone(), task.task_id.clone()))
        .collect::<Vec<_>>();
    task_ids.sort_by(|left, right| left.0.cmp(&right.0));
    let remove_count = memory.tasks.len().saturating_sub(limit);
    for (_, task_id) in task_ids.into_iter().take(remove_count) {
        let _ = memory.tasks.remove(&task_id);
        let _ = memory.task_results.remove(&task_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent::{AgentStatus, EventEnvelope};
    use crate::event::{MetricSnapshot, Severity, SystemEvent};

    fn registration(host_id: &str) -> AgentRegistration {
        AgentRegistration {
            host_id: host_id.to_string(),
            role: "app".to_string(),
            hostname: host_id.to_string(),
            ip: "127.0.0.1".to_string(),
            os: "linux".to_string(),
            arch: "x86_64".to_string(),
            agent_version: "0.1.0".to_string(),
            started_at: 1,
            tags: Vec::new(),
        }
    }

    fn envelope(host_id: &str, event_type: &str, severity: Severity) -> EventEnvelope {
        let mut event = SystemEvent::info("test", event_type, "message");
        event.severity = severity;
        EventEnvelope {
            host_id: host_id.to_string(),
            role: "app".to_string(),
            timestamp: event.timestamp,
            event,
            ai_report: None,
        }
    }

    fn metrics_envelope(host_id: &str) -> EventEnvelope {
        let timestamp = current_timestamp_secs();
        let mut event = SystemEvent::info("metrics", "host_metrics", "latest host metrics");
        event.timestamp = timestamp;
        event.metrics = vec![
            MetricSnapshot::new("cpu.usage", 12.3, "%", timestamp),
            MetricSnapshot::new("memory.usage", 45.6, "%", timestamp),
            MetricSnapshot::new("disk.usage", 78.9, "%", timestamp),
            MetricSnapshot::new("fd.used", 321.0, "count", timestamp),
            MetricSnapshot::new("fd.usage", 1.5, "%", timestamp),
            MetricSnapshot::new("zombie.count", 2.0, "count", timestamp),
            MetricSnapshot::new("process.count", 88.0, "count", timestamp),
            MetricSnapshot::new("thread.count", 377.0, "count", timestamp),
            MetricSnapshot::new("iodelay.busy_percent", 3.2, "%", timestamp),
        ];
        EventEnvelope {
            host_id: host_id.to_string(),
            role: "unknown".to_string(),
            timestamp,
            event,
            ai_report: None,
        }
    }

    #[test]
    fn register_heartbeat_and_event_update_host() {
        let state = ControllerState::new(ControllerConfigFile::default());
        state.register(registration("vm-1"));
        state.heartbeat(HeartbeatRequest {
            host_id: "vm-1".to_string(),
            timestamp: current_timestamp_secs(),
            uptime_secs: 10,
            status: AgentStatus::Online,
            collector_count: 3,
            last_event_at: None,
        });
        state.ingest_event(envelope("vm-1", "cpu_usage_high", Severity::Warning));
        let host = state.host("vm-1").expect("host");
        assert_eq!(host.event_count, 1);
        assert_eq!(host.warning_count, 1);
        assert_eq!(host.uptime_secs, Some(10));
    }

    #[test]
    fn event_metrics_update_host_latest_metrics_and_normalized_role() {
        let state = ControllerState::new(ControllerConfigFile::default());
        state.ingest_event(metrics_envelope("vm-db-1"));

        let host = state.host("vm-db-1").expect("host");
        assert_eq!(host.normalized_role, "database");
        let metrics = host.latest_metrics.expect("latest metrics");
        assert_eq!(metrics.cpu_usage, Some(12.3));
        assert_eq!(metrics.memory_usage, Some(45.6));
        assert_eq!(metrics.disk_usage, Some(78.9));
        assert_eq!(metrics.fd_used, Some(321.0));
        assert_eq!(metrics.fd_usage, Some(1.5));
        assert_eq!(metrics.zombie_count, Some(2.0));
        assert_eq!(metrics.process_count, Some(88.0));
        assert_eq!(metrics.thread_count, Some(377.0));
        assert_eq!(metrics.iodelay_busy_percent, Some(3.2));
        assert_eq!(metrics.raw_metrics.get("cpu.usage"), Some(&12.3));
    }

    #[test]
    fn event_retention_limit_is_applied() {
        let mut config = ControllerConfigFile::default();
        config.controller.event_retention_limit = 2;
        let state = ControllerState::new(config);
        state.ingest_event(envelope("vm-1", "e1", Severity::Info));
        state.ingest_event(envelope("vm-1", "e2", Severity::Info));
        state.ingest_event(envelope("vm-1", "e3", Severity::Info));
        assert_eq!(state.recent_events(10).len(), 2);
    }
}
