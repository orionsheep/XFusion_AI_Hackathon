use std::fs;
use std::time::Instant;

use crate::agent::config::AgentConfigFile;
use crate::agent::{AgentStatus, HeartbeatRequest};
use crate::event::alert::current_timestamp_secs;

pub fn build_heartbeat(
    config: &AgentConfigFile,
    started_at: Instant,
    collector_count: usize,
    last_event_at: Option<u64>,
) -> HeartbeatRequest {
    HeartbeatRequest {
        host_id: config.agent.host_id.clone(),
        timestamp: current_timestamp_secs(),
        uptime_secs: system_uptime_secs().unwrap_or_else(|| started_at.elapsed().as_secs()),
        status: AgentStatus::Online,
        collector_count,
        last_event_at,
    }
}

fn system_uptime_secs() -> Option<u64> {
    let contents = fs::read_to_string("/proc/uptime").ok()?;
    let first = contents.split_whitespace().next()?;
    let seconds = first.parse::<f64>().ok()?;
    if seconds.is_finite() && seconds >= 0.0 {
        Some(seconds.floor() as u64)
    } else {
        None
    }
}
