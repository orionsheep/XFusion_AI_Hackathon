use std::path::Path;
use std::time::{Duration, Instant};

use tracing::{error, info, warn};

use crate::agent::EventEnvelope;
use crate::agent::config::{AgentConfigFile, load_agent_config};
use crate::agent::heartbeat::build_heartbeat;
use crate::agent::local_queue::LocalQueue;
use crate::agent::registration::build_registration;
use crate::agent::uploader::AgentUploader;
use crate::ai::{AiContext, analyze_event};
use crate::collectors::build_enabled_collectors;
use crate::config::{
    AppConfig, CustomItemConfig, FileWatchPath, MountConfig, load_config, validate_config,
};
use crate::controller::task::{RemoteTask, TaskResult, TaskStatus};
use crate::error::Result;
use crate::event::Severity;
use crate::event::alert::current_timestamp_secs;
use crate::runtime::lock::PidFileGuard;
use crate::runtime::signal::{SignalFlags, install_signal_handlers};

pub async fn run_agent(config_path: &Path) -> Result<()> {
    let agent_config = load_agent_config(config_path)?;
    let monitor_config = monitor_config_for_agent(&agent_config);
    let signals = install_signal_handlers()?;
    let _pid_guard = PidFileGuard::create(&agent_config.runtime.pid_file)?;
    let started_at = Instant::now();
    let uploader = AgentUploader::new(&agent_config.agent.controller_url);
    let mut queue = LocalQueue::new(agent_config.agent.offline_queue_limit);
    let mut collectors = if agent_config.collectors.enabled {
        build_enabled_collectors(&monitor_config)
    } else {
        Vec::new()
    };
    let registration = build_registration(&agent_config);

    info!(
        host_id = %agent_config.agent.host_id,
        controller_url = %agent_config.agent.controller_url,
        "starting rust-sysmonitor agent"
    );

    if let Err(err) = uploader.register(&registration).await {
        warn!(error = %err, "agent registration failed; local monitoring will continue");
    }

    let mut last_heartbeat_sent: Option<Instant> = None;
    let mut last_event_at: Option<u64> = None;
    let mut recent_events = Vec::new();

    while !signals.should_shutdown() {
        if heartbeat_due(last_heartbeat_sent, agent_config.agent.heartbeat_secs) {
            let heartbeat =
                build_heartbeat(&agent_config, started_at, collectors.len(), last_event_at);
            match uploader.heartbeat(&heartbeat).await {
                Ok(()) => {
                    last_heartbeat_sent = Some(Instant::now());
                    flush_queue(&uploader, &mut queue).await;
                    poll_and_execute_agent_task(&uploader, &agent_config).await;
                }
                Err(err) => {
                    warn!(error = %err, "agent heartbeat upload failed");
                    last_heartbeat_sent = Some(Instant::now());
                }
            }
        }

        let mut tick_events = 0usize;
        for collector in &mut collectors {
            match collector.collect() {
                Ok(events) => {
                    tick_events = tick_events.saturating_add(events.len());
                    for event in events {
                        log_event(collector.name(), &event);
                        let ai_report = if should_analyze_event(&event) {
                            let context = AiContext {
                                recent_events: recent_events.clone(),
                                host_id: Some(agent_config.agent.host_id.clone()),
                                role: Some(agent_config.agent.role.clone()),
                                config_summary: Some(
                                    "agent fleet local AI-lite analysis".to_string(),
                                ),
                                remediation: Some(monitor_config.remediation.clone()),
                            };
                            match analyze_event(&event, Some(&context)) {
                                Ok(report) => {
                                    log_ai_report(collector.name(), &event.id, &report);
                                    if agent_config.agent.upload_ai_reports {
                                        Some(report)
                                    } else {
                                        None
                                    }
                                }
                                Err(err) => {
                                    error!(
                                        collector = collector.name(),
                                        event_id = %event.id,
                                        error = %err,
                                        "agent AI analysis failed"
                                    );
                                    None
                                }
                            }
                        } else {
                            None
                        };

                        last_event_at = Some(event.timestamp);
                        recent_events.push(event.clone());
                        if recent_events.len() > 100 {
                            let _ = recent_events.remove(0);
                        }

                        if agent_config.agent.upload_events {
                            let envelope = EventEnvelope {
                                host_id: agent_config.agent.host_id.clone(),
                                role: agent_config.agent.role.clone(),
                                timestamp: current_timestamp_secs(),
                                event,
                                ai_report,
                            };
                            upload_or_queue(&uploader, &mut queue, envelope).await;
                        }
                    }
                }
                Err(err) => {
                    error!(collector = collector.name(), error = %err, "agent collector failed");
                }
            }
        }

        info!(
            tick_events,
            queued_events = queue.len(),
            dropped_queued_events = queue.dropped_count(),
            "agent tick complete"
        );
        sleep_agent_tick(
            Duration::from_secs(agent_config.runtime.tick_secs),
            &signals,
        )
        .await;
    }

    info!("shutdown signal received; agent exiting");
    Ok(())
}

async fn poll_and_execute_agent_task(uploader: &AgentUploader, agent_config: &AgentConfigFile) {
    match uploader.poll_task(&agent_config.agent.host_id).await {
        Ok(response) => {
            if let Some(task) = response.task {
                let result = execute_agent_task(&task, agent_config).await;
                if let Err(err) = uploader.submit_task_result(&result).await {
                    warn!(
                        task_id = %task.task_id,
                        error = %err,
                        "agent task result upload failed"
                    );
                }
            }
        }
        Err(err) => {
            warn!(error = %err, "agent task poll failed");
        }
    }
}

async fn execute_agent_task(task: &RemoteTask, agent_config: &AgentConfigFile) -> TaskResult {
    let started = crate::controller::task::now_string();
    if task.dry_run {
        return TaskResult {
            task_id: task.task_id.clone(),
            host_id: agent_config.agent.host_id.clone(),
            executor: task.executor.clone(),
            status: TaskStatus::Success,
            exit_code: None,
            stdout: format!("agent dry-run would execute: {}", task.command_preview()),
            stderr: String::new(),
            message: "agent executor dry-run; no local command was executed".to_string(),
            started_at: started.clone(),
            finished_at: crate::controller::task::now_string(),
            duration_ms: 0,
            evidence: vec![
                "dry_run=true".to_string(),
                "agent executor is controlled by local agent security config".to_string(),
            ],
        };
    }
    if agent_config.security.dry_run_only || !agent_config.security.allow_remote_execute {
        return TaskResult {
            task_id: task.task_id.clone(),
            host_id: agent_config.agent.host_id.clone(),
            executor: task.executor.clone(),
            status: TaskStatus::Rejected,
            exit_code: None,
            stdout: String::new(),
            stderr: String::new(),
            message: "agent security rejects real remote execution".to_string(),
            started_at: started.clone(),
            finished_at: crate::controller::task::now_string(),
            duration_ms: 0,
            evidence: vec![
                format!(
                    "allow_remote_execute={}",
                    agent_config.security.allow_remote_execute
                ),
                format!("dry_run_only={}", agent_config.security.dry_run_only),
            ],
        };
    }
    TaskResult {
        task_id: task.task_id.clone(),
        host_id: agent_config.agent.host_id.clone(),
        executor: task.executor.clone(),
        status: TaskStatus::Rejected,
        exit_code: None,
        stdout: String::new(),
        stderr: String::new(),
        message: "Stage 6 agent executor keeps real local execution disabled unless a future allowlist executor is configured".to_string(),
        started_at: started,
        finished_at: crate::controller::task::now_string(),
        duration_ms: 0,
        evidence: vec!["agent executor fallback rejection".to_string()],
    }
}

fn monitor_config_for_agent(agent_config: &AgentConfigFile) -> AppConfig {
    let mut config = match load_config(Path::new("./config/sysmonitor.toml")) {
        Ok(config) => match validate_config(&config) {
            Ok(()) => config,
            Err(err) => {
                warn!(error = %err, "sysmonitor config is invalid; using built-in agent defaults");
                fallback_monitor_config()
            }
        },
        Err(err) => {
            warn!(error = %err, "sysmonitor config is unavailable; using built-in agent defaults");
            fallback_monitor_config()
        }
    };
    config.runtime.pid_file = agent_config.runtime.pid_file.clone();
    config.runtime.log_file = agent_config.runtime.log_file.clone();
    config.runtime.tick_secs = agent_config.runtime.tick_secs;
    config
}

fn fallback_monitor_config() -> AppConfig {
    let mut config = AppConfig::default();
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
            name: "custom_check_demo".to_string(),
            enabled: true,
            command: "/bin/true".to_string(),
            args: Vec::new(),
            timeout_secs: 5,
            expected_exit_code: 0,
        });
    }
    config
}

fn heartbeat_due(last_sent: Option<Instant>, heartbeat_secs: u64) -> bool {
    match last_sent {
        Some(last_sent) => last_sent.elapsed() >= Duration::from_secs(heartbeat_secs),
        None => true,
    }
}

async fn upload_or_queue(
    uploader: &AgentUploader,
    queue: &mut LocalQueue,
    envelope: EventEnvelope,
) {
    match uploader.upload_event(&envelope).await {
        Ok(()) => flush_queue(uploader, queue).await,
        Err(err) => {
            warn!(
                event_id = %envelope.event.id,
                error = %err,
                "agent event upload failed; queued locally"
            );
            queue.push(envelope);
        }
    }
}

async fn flush_queue(uploader: &AgentUploader, queue: &mut LocalQueue) {
    while let Some(envelope) = queue.pop_front() {
        match uploader.upload_event(&envelope).await {
            Ok(()) => {}
            Err(err) => {
                warn!(
                    event_id = %envelope.event.id,
                    error = %err,
                    "queued event upload failed; leaving remaining events queued"
                );
                queue.push_front(envelope);
                break;
            }
        }
    }
}

async fn sleep_agent_tick(duration: Duration, signals: &SignalFlags) {
    let started = Instant::now();
    while started.elapsed() < duration {
        if signals.should_shutdown() || signals.reload_requested() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

fn log_event(collector: &str, event: &crate::event::SystemEvent) {
    match serde_json::to_string(event) {
        Ok(event_json) => {
            info!(
                collector,
                event_json = %event_json,
                "agent collector produced event"
            );
        }
        Err(err) => {
            warn!(
                collector,
                error = %err,
                "agent collector event could not be serialized"
            );
        }
    }
}

fn log_ai_report(collector: &str, event_id: &str, report: &crate::ai::AiAnalysisReport) {
    match serde_json::to_string(report) {
        Ok(report_json) => {
            info!(
                collector,
                event_id,
                ai_report_json = %report_json,
                "agent AI analysis produced report"
            );
        }
        Err(err) => {
            warn!(
                collector,
                event_id,
                error = %err,
                "agent AI report could not be serialized"
            );
        }
    }
}

fn should_analyze_event(event: &crate::event::SystemEvent) -> bool {
    matches!(event.severity, Severity::Warning | Severity::Critical)
}
