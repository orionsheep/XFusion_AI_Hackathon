use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{MonitorError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentConfigFile {
    pub agent: AgentSettings,
    pub runtime: AgentRuntimeConfig,
    pub collectors: AgentCollectorsConfig,
    pub security: AgentSecurityConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentSettings {
    pub host_id: String,
    pub role: String,
    pub controller_url: String,
    pub agent_port: u16,
    pub heartbeat_secs: u64,
    pub upload_events: bool,
    pub upload_ai_reports: bool,
    pub offline_queue_limit: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentRuntimeConfig {
    pub pid_file: String,
    pub log_file: String,
    pub tick_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentCollectorsConfig {
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentSecurityConfig {
    pub allow_remote_execute: bool,
    pub dry_run_only: bool,
}

impl Default for AgentConfigFile {
    fn default() -> Self {
        Self {
            agent: AgentSettings::default(),
            runtime: AgentRuntimeConfig::default(),
            collectors: AgentCollectorsConfig::default(),
            security: AgentSecurityConfig::default(),
        }
    }
}

impl Default for AgentSettings {
    fn default() -> Self {
        Self {
            host_id: "local-agent".to_string(),
            role: "standalone".to_string(),
            controller_url: "http://127.0.0.1:8080".to_string(),
            agent_port: 9100,
            heartbeat_secs: 5,
            upload_events: true,
            upload_ai_reports: true,
            offline_queue_limit: 1000,
        }
    }
}

impl Default for AgentRuntimeConfig {
    fn default() -> Self {
        Self {
            pid_file: "/tmp/rust-sysmonitor-agent.pid".to_string(),
            log_file: "/tmp/rust-sysmonitor-agent.log".to_string(),
            tick_secs: 5,
        }
    }
}

impl Default for AgentCollectorsConfig {
    fn default() -> Self {
        Self { enabled: true }
    }
}

impl Default for AgentSecurityConfig {
    fn default() -> Self {
        Self {
            allow_remote_execute: false,
            dry_run_only: true,
        }
    }
}

pub fn load_agent_config(path: &Path) -> Result<AgentConfigFile> {
    let content = fs::read_to_string(path).map_err(|err| {
        MonitorError::ConfigError(format!(
            "failed to read agent config {}: {err}",
            path.display()
        ))
    })?;
    let config: AgentConfigFile = toml::from_str(&content)?;
    validate_agent_config(&config)?;
    Ok(config)
}

pub fn validate_agent_config(config: &AgentConfigFile) -> Result<()> {
    if config.agent.host_id.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "agent.host_id must not be empty".to_string(),
        ));
    }
    if config.agent.controller_url.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "agent.controller_url must not be empty".to_string(),
        ));
    }
    if config.agent.heartbeat_secs == 0 {
        return Err(MonitorError::ConfigError(
            "agent.heartbeat_secs must be greater than 0".to_string(),
        ));
    }
    if config.agent.offline_queue_limit == 0 {
        return Err(MonitorError::ConfigError(
            "agent.offline_queue_limit must be greater than 0".to_string(),
        ));
    }
    if config.runtime.tick_secs == 0 {
        return Err(MonitorError::ConfigError(
            "runtime.tick_secs must be greater than 0".to_string(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_host_id_must_not_be_empty() {
        let mut config = AgentConfigFile::default();
        config.agent.host_id = String::new();
        assert!(validate_agent_config(&config).is_err());
    }

    #[test]
    fn controller_url_must_not_be_empty() {
        let mut config = AgentConfigFile::default();
        config.agent.controller_url = String::new();
        assert!(validate_agent_config(&config).is_err());
    }

    #[test]
    fn heartbeat_secs_must_be_positive() {
        let mut config = AgentConfigFile::default();
        config.agent.heartbeat_secs = 0;
        assert!(validate_agent_config(&config).is_err());
    }

    #[test]
    fn queue_limit_must_be_positive() {
        let mut config = AgentConfigFile::default();
        config.agent.offline_queue_limit = 0;
        assert!(validate_agent_config(&config).is_err());
    }
}
