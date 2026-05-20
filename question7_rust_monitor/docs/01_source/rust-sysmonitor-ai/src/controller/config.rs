use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::controller::task::PermissionMode;
use crate::error::{MonitorError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ControllerConfigFile {
    pub controller: ControllerSettings,
    pub dashboard: DashboardSettings,
    pub security: ControllerSecurityConfig,
    pub ssh_executor: SshExecutorConfig,
    pub deployment: DeploymentConfig,
    pub tasks: TaskEngineConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ControllerSettings {
    pub bind: String,
    pub dashboard_enabled: bool,
    pub host_offline_after_secs: u64,
    pub event_retention_limit: usize,
    pub incident_retention_limit: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DashboardSettings {
    pub title: String,
    pub refresh_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ControllerSecurityConfig {
    pub permission_mode: PermissionMode,
    pub allow_execute: bool,
    pub dry_run_only: bool,
    pub require_allowlist: bool,
    pub require_confirm_danger: bool,
    pub ssh_executor_enabled: bool,
    pub agent_executor_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SshExecutorConfig {
    pub enabled: bool,
    pub default_user: String,
    pub private_key: String,
    pub connect_timeout_secs: u64,
    pub command_timeout_secs: u64,
    pub strict_host_key_checking: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DeploymentConfig {
    pub enabled: bool,
    pub base_dir: String,
    pub compose_dir: String,
    pub demo_service_prefix: String,
    pub app_service_prefix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct TaskEngineConfig {
    pub enabled: bool,
    pub default_timeout_secs: u64,
    pub max_concurrent_tasks_per_host: usize,
    pub max_stdout_bytes: usize,
    pub max_stderr_bytes: usize,
    pub task_retention_limit: usize,
}

impl Default for ControllerConfigFile {
    fn default() -> Self {
        Self {
            controller: ControllerSettings::default(),
            dashboard: DashboardSettings::default(),
            security: ControllerSecurityConfig::default(),
            ssh_executor: SshExecutorConfig::default(),
            deployment: DeploymentConfig::default(),
            tasks: TaskEngineConfig::default(),
        }
    }
}

impl Default for ControllerSettings {
    fn default() -> Self {
        Self {
            bind: "0.0.0.0:8080".to_string(),
            dashboard_enabled: true,
            host_offline_after_secs: 15,
            event_retention_limit: 5000,
            incident_retention_limit: 1000,
        }
    }
}

impl Default for DashboardSettings {
    fn default() -> Self {
        Self {
            title: "Rust SysMonitor AI Fleet".to_string(),
            refresh_secs: 3,
        }
    }
}

impl Default for ControllerSecurityConfig {
    fn default() -> Self {
        Self {
            permission_mode: PermissionMode::Safe,
            allow_execute: false,
            dry_run_only: true,
            require_allowlist: true,
            require_confirm_danger: true,
            ssh_executor_enabled: true,
            agent_executor_enabled: true,
        }
    }
}

impl Default for SshExecutorConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            default_user: "xfusion".to_string(),
            private_key: "/home/xfusion/rust-sysmonitor-work/multi-host-lab/keys/sysmon_vm_ed25519"
                .to_string(),
            connect_timeout_secs: 10,
            command_timeout_secs: 60,
            strict_host_key_checking: false,
        }
    }
}

impl Default for DeploymentConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            base_dir: "/opt/sysmonitor-deploy".to_string(),
            compose_dir: "/opt/sysmonitor-deploy/compose".to_string(),
            demo_service_prefix: "rust-sysmonitor-demo-".to_string(),
            app_service_prefix: "sysmon-app-".to_string(),
        }
    }
}

impl Default for TaskEngineConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            default_timeout_secs: 60,
            max_concurrent_tasks_per_host: 2,
            max_stdout_bytes: 8192,
            max_stderr_bytes: 8192,
            task_retention_limit: 5000,
        }
    }
}

pub fn load_controller_config(path: &Path) -> Result<ControllerConfigFile> {
    let content = fs::read_to_string(path).map_err(|err| {
        MonitorError::ConfigError(format!(
            "failed to read controller config {}: {err}",
            path.display()
        ))
    })?;
    let mut config: ControllerConfigFile = toml::from_str(&content)?;
    if config.ssh_executor.enabled && !Path::new(&config.ssh_executor.private_key).exists() {
        tracing::warn!(
            private_key = %config.ssh_executor.private_key,
            "ssh executor private key is missing; disabling ssh executor for this controller"
        );
        config.ssh_executor.enabled = false;
        config.security.ssh_executor_enabled = false;
    }
    validate_controller_config(&config)?;
    Ok(config)
}

pub fn validate_controller_config(config: &ControllerConfigFile) -> Result<()> {
    if config.controller.bind.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "controller.bind must not be empty".to_string(),
        ));
    }
    if config.controller.host_offline_after_secs == 0 {
        return Err(MonitorError::ConfigError(
            "controller.host_offline_after_secs must be greater than 0".to_string(),
        ));
    }
    if config.controller.event_retention_limit == 0 {
        return Err(MonitorError::ConfigError(
            "controller.event_retention_limit must be greater than 0".to_string(),
        ));
    }
    if config.controller.incident_retention_limit == 0 {
        return Err(MonitorError::ConfigError(
            "controller.incident_retention_limit must be greater than 0".to_string(),
        ));
    }
    if config.dashboard.refresh_secs == 0 {
        return Err(MonitorError::ConfigError(
            "dashboard.refresh_secs must be greater than 0".to_string(),
        ));
    }
    if matches!(config.security.permission_mode, PermissionMode::Safe)
        && !config.security.dry_run_only
    {
        return Err(MonitorError::ConfigError(
            "safe permission mode requires security.dry_run_only = true".to_string(),
        ));
    }
    if matches!(config.security.permission_mode, PermissionMode::Danger)
        && !config.security.require_confirm_danger
    {
        return Err(MonitorError::ConfigError(
            "danger permission mode requires security.require_confirm_danger = true".to_string(),
        ));
    }
    if config.ssh_executor.connect_timeout_secs == 0 {
        return Err(MonitorError::ConfigError(
            "ssh_executor.connect_timeout_secs must be greater than 0".to_string(),
        ));
    }
    if config.ssh_executor.command_timeout_secs == 0 {
        return Err(MonitorError::ConfigError(
            "ssh_executor.command_timeout_secs must be greater than 0".to_string(),
        ));
    }
    if !config
        .deployment
        .base_dir
        .starts_with("/opt/sysmonitor-deploy")
    {
        return Err(MonitorError::ConfigError(
            "deployment.base_dir must start with /opt/sysmonitor-deploy".to_string(),
        ));
    }
    if !config
        .deployment
        .compose_dir
        .starts_with(&config.deployment.base_dir)
    {
        return Err(MonitorError::ConfigError(
            "deployment.compose_dir must be inside deployment.base_dir".to_string(),
        ));
    }
    if config.tasks.default_timeout_secs == 0 {
        return Err(MonitorError::ConfigError(
            "tasks.default_timeout_secs must be greater than 0".to_string(),
        ));
    }
    if config.tasks.max_concurrent_tasks_per_host == 0 {
        return Err(MonitorError::ConfigError(
            "tasks.max_concurrent_tasks_per_host must be greater than 0".to_string(),
        ));
    }
    if config.tasks.task_retention_limit == 0 {
        return Err(MonitorError::ConfigError(
            "tasks.task_retention_limit must be greater than 0".to_string(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn controller_bind_must_not_be_empty() {
        let mut config = ControllerConfigFile::default();
        config.controller.bind = String::new();
        assert!(validate_controller_config(&config).is_err());
    }

    #[test]
    fn controller_retention_limits_must_be_positive() {
        let mut config = ControllerConfigFile::default();
        config.controller.event_retention_limit = 0;
        assert!(validate_controller_config(&config).is_err());

        let mut config = ControllerConfigFile::default();
        config.controller.incident_retention_limit = 0;
        assert!(validate_controller_config(&config).is_err());
    }

    #[test]
    fn default_permission_mode_is_safe() {
        let config = ControllerConfigFile::default();
        assert_eq!(config.security.permission_mode, PermissionMode::Safe);
        assert!(validate_controller_config(&config).is_ok());
    }

    #[test]
    fn danger_mode_requires_confirm_guard() {
        let mut config = ControllerConfigFile::default();
        config.security.permission_mode = PermissionMode::Danger;
        config.security.require_confirm_danger = false;
        assert!(validate_controller_config(&config).is_err());
    }

    #[test]
    fn deployment_dirs_are_constrained() {
        let mut config = ControllerConfigFile::default();
        config.deployment.base_dir = "/tmp/not-safe".to_string();
        assert!(validate_controller_config(&config).is_err());

        let mut config = ControllerConfigFile::default();
        config.deployment.compose_dir = "/tmp/not-under-base".to_string();
        assert!(validate_controller_config(&config).is_err());
    }
}
