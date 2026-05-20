use std::fs;

use crate::agent::AgentRegistration;
use crate::agent::config::AgentConfigFile;
use crate::event::alert::current_timestamp_secs;

pub fn build_registration(config: &AgentConfigFile) -> AgentRegistration {
    AgentRegistration {
        host_id: config.agent.host_id.clone(),
        role: config.agent.role.clone(),
        hostname: hostname(),
        ip: "127.0.0.1".to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        agent_version: env!("CARGO_PKG_VERSION").to_string(),
        started_at: current_timestamp_secs(),
        tags: vec!["rust-sysmonitor-ai".to_string()],
    }
}

fn hostname() -> String {
    match fs::read_to_string("/proc/sys/kernel/hostname") {
        Ok(value) => value.trim().to_string(),
        Err(_) => match std::env::var("HOSTNAME") {
            Ok(value) if !value.trim().is_empty() => value,
            _ => "unknown".to_string(),
        },
    }
}
