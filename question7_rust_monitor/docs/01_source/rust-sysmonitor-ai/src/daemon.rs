use std::time::Duration;

use tracing::{error, info, warn};

use crate::ai::{AiContext, analyze_event};
use crate::collectors::build_enabled_collectors;
use crate::config::AppConfig;
use crate::error::Result;
use crate::event::Severity;
use crate::runtime::lock::PidFileGuard;
use crate::runtime::scheduler::sleep_until_next_tick;
use crate::runtime::signal::install_signal_handlers;

pub fn run_daemon(config: AppConfig) -> Result<()> {
    info!(
        tick_secs = config.runtime.tick_secs,
        pid_file = %config.runtime.pid_file,
        "starting rust-sysmonitor daemon skeleton"
    );

    let signals = install_signal_handlers()?;
    let _pid_guard = PidFileGuard::create(&config.runtime.pid_file)?;
    let mut collectors = build_enabled_collectors(&config);
    let ai_context = AiContext {
        host_id: Some("local".to_string()),
        role: Some("single-host".to_string()),
        config_summary: Some("daemon runtime local AI-lite analysis".to_string()),
        remediation: Some(config.remediation.clone()),
        recent_events: Vec::new(),
    };

    if collectors.is_empty() {
        warn!("no collectors are enabled");
    }

    while !signals.should_shutdown() {
        if signals.reload_requested() {
            info!("SIGHUP reload requested; reload is reserved for a later stage");
            signals.clear_reload();
        }

        let mut event_count = 0usize;
        for collector in &mut collectors {
            match collector.collect() {
                Ok(events) => {
                    event_count += events.len();
                    for event in &events {
                        match serde_json::to_string(event) {
                            Ok(event_json) => {
                                info!(
                                    collector = collector.name(),
                                    event_json = %event_json,
                                    "collector produced event"
                                );
                            }
                            Err(err) => {
                                warn!(
                                    collector = collector.name(),
                                    error = %err,
                                    "collector event could not be serialized"
                                );
                            }
                        }
                        if should_analyze_event(event) {
                            match analyze_event(event, Some(&ai_context)) {
                                Ok(report) => match serde_json::to_string(&report) {
                                    Ok(report_json) => {
                                        info!(
                                            collector = collector.name(),
                                            event_id = %event.id,
                                            ai_report_json = %report_json,
                                            "ai analysis produced report"
                                        );
                                    }
                                    Err(err) => {
                                        warn!(
                                            collector = collector.name(),
                                            event_id = %event.id,
                                            error = %err,
                                            "ai analysis report could not be serialized"
                                        );
                                    }
                                },
                                Err(err) => {
                                    error!(
                                        collector = collector.name(),
                                        event_id = %event.id,
                                        error = %err,
                                        "ai analysis failed"
                                    );
                                }
                            }
                        }
                    }
                }
                Err(err) => {
                    error!(collector = collector.name(), error = %err, "collector failed");
                }
            }
        }
        info!(event_count, "daemon tick complete");
        sleep_until_next_tick(Duration::from_secs(config.runtime.tick_secs), &signals);
    }

    info!("shutdown signal received; daemon skeleton exiting");
    Ok(())
}

fn should_analyze_event(event: &crate::event::SystemEvent) -> bool {
    matches!(event.severity, Severity::Warning | Severity::Critical)
}
