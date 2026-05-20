use crate::config::{
    AllowlistActionConfig, AppConfig, CustomConfig, FdConfig, IoDelayConfig, NetworkConfig,
    ProcessConfig, RemediationConfig, ThresholdCollectorConfig,
};
use crate::error::{MonitorError, Result};

pub fn validate_config(config: &AppConfig) -> Result<()> {
    ensure_positive("runtime.tick_secs", config.runtime.tick_secs)?;
    validate_threshold_collector("cpu", &config.cpu)?;
    validate_memory(config)?;
    validate_threshold_collector("inode", &config.inode)?;
    validate_process(&config.process)?;
    validate_fd(&config.fd)?;
    validate_zombie(config)?;
    validate_disk(config)?;
    validate_file_watch(config)?;
    validate_network(&config.network)?;
    validate_iodelay(&config.iodelay)?;
    validate_custom(&config.custom)?;
    validate_remediation(&config.remediation)?;
    Ok(())
}

fn validate_threshold_collector(name: &str, config: &ThresholdCollectorConfig) -> Result<()> {
    ensure_positive(&format!("{name}.period_secs"), config.period_secs)?;
    ensure_alarm_gt_resume(name, config.alarm, config.resume)
}

fn validate_memory(config: &AppConfig) -> Result<()> {
    ensure_positive("memory.period_secs", config.memory.period_secs)?;
    ensure_positive("memory.window", config.memory.window)?;
    ensure_alarm_gt_resume("memory", config.memory.alarm, config.memory.resume)
}

fn validate_process(config: &ProcessConfig) -> Result<()> {
    ensure_positive("process.period_secs", config.period_secs)?;
    ensure_positive("process.top_n", config.top_n)?;
    if config.process_count_alarm <= config.process_count_resume {
        return Err(MonitorError::ConfigError(
            "process.process_count_alarm must be greater than process.process_count_resume"
                .to_string(),
        ));
    }
    if config.thread_count_alarm <= config.thread_count_resume {
        return Err(MonitorError::ConfigError(
            "process.thread_count_alarm must be greater than process.thread_count_resume"
                .to_string(),
        ));
    }
    for watch in &config.watch {
        if watch.name.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "process.watch[].name must not be empty".to_string(),
            ));
        }
        if watch.match_cmdline.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "process.watch[].match_cmdline must not be empty".to_string(),
            ));
        }
    }
    Ok(())
}

fn validate_fd(config: &FdConfig) -> Result<()> {
    ensure_positive("fd.period_secs", config.period_secs)?;
    ensure_positive("fd.top_n", config.top_n)?;
    ensure_alarm_gt_resume("fd", config.alarm, config.resume)
}

fn validate_zombie(config: &AppConfig) -> Result<()> {
    ensure_positive("zombie.period_secs", config.zombie.period_secs)?;
    ensure_positive("zombie.top_n", config.zombie.top_n)?;
    if config.zombie.alarm < config.zombie.resume {
        return Err(MonitorError::ConfigError(
            "zombie.alarm must be greater than or equal to zombie.resume".to_string(),
        ));
    }
    Ok(())
}

fn validate_disk(config: &AppConfig) -> Result<()> {
    ensure_positive("disk.period_secs", config.disk.period_secs)?;
    if config.disk.mounts.is_empty() {
        return Err(MonitorError::ConfigError(
            "disk.mounts must not be empty".to_string(),
        ));
    }
    for mount in &config.disk.mounts {
        if mount.path.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "disk.mounts[].path must not be empty".to_string(),
            ));
        }
        ensure_alarm_gt_resume("disk.mounts[]", mount.alarm, mount.resume)?;
    }
    Ok(())
}

fn validate_file_watch(config: &AppConfig) -> Result<()> {
    for path in &config.file_watch.paths {
        if path.path.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "file_watch.paths[].path must not be empty".to_string(),
            ));
        }
        if path.events.is_empty() {
            return Err(MonitorError::ConfigError(
                "file_watch.paths[].events must not be empty".to_string(),
            ));
        }
    }
    Ok(())
}

fn validate_network(config: &NetworkConfig) -> Result<()> {
    ensure_positive("network.period_secs", config.period_secs)
}

fn validate_iodelay(config: &IoDelayConfig) -> Result<()> {
    ensure_positive("iodelay.period_secs", config.period_secs)?;
    ensure_positive("iodelay.top_n", config.top_n)?;
    if config.busy_alarm <= config.busy_resume {
        return Err(MonitorError::ConfigError(
            "iodelay.busy_alarm must be greater than iodelay.busy_resume".to_string(),
        ));
    }
    Ok(())
}

fn validate_custom(config: &CustomConfig) -> Result<()> {
    ensure_positive("custom.period_secs", config.period_secs)?;
    for item in &config.items {
        if item.name.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "custom.items[].name must not be empty".to_string(),
            ));
        }
        if item.command.trim().is_empty() {
            return Err(MonitorError::ConfigError(
                "custom.items[].command must not be empty".to_string(),
            ));
        }
        if contains_shell_control(&item.command) {
            return Err(MonitorError::ConfigError(format!(
                "custom item '{}' command must not contain shell control characters",
                item.name
            )));
        }
        ensure_positive("custom.items[].timeout_secs", item.timeout_secs)?;
    }
    Ok(())
}

fn validate_remediation(config: &RemediationConfig) -> Result<()> {
    ensure_positive("remediation.cooldown_secs", config.cooldown_secs)?;
    ensure_positive(
        "remediation.max_actions_per_hour",
        config.max_actions_per_hour,
    )?;
    let mode = config.mode.trim().to_ascii_lowercase();
    if !matches!(mode.as_str(), "suggest" | "dryrun" | "dry-run" | "auto") {
        return Err(MonitorError::ConfigError(
            "remediation.mode must be suggest, dry-run, or auto".to_string(),
        ));
    }
    for action in &config.allowlist {
        validate_allowlist_action(action)?;
    }
    Ok(())
}

fn validate_allowlist_action(action: &AllowlistActionConfig) -> Result<()> {
    if action.name.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "remediation.allowlist[].name must not be empty".to_string(),
        ));
    }
    if action.event_type.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "remediation.allowlist[].event_type must not be empty".to_string(),
        ));
    }
    if action.command.trim().is_empty() {
        return Err(MonitorError::ConfigError(
            "remediation.allowlist[].command must not be empty".to_string(),
        ));
    }
    if contains_shell_control(&action.command) {
        return Err(MonitorError::ConfigError(format!(
            "remediation allowlist action '{}' command must not contain shell control characters",
            action.name
        )));
    }
    for arg in &action.args {
        if contains_shell_control(arg) {
            return Err(MonitorError::ConfigError(format!(
                "remediation allowlist action '{}' args must not contain shell control characters",
                action.name
            )));
        }
    }
    ensure_positive("remediation.allowlist[].timeout_secs", action.timeout_secs)?;
    Ok(())
}

pub fn contains_shell_control(command: &str) -> bool {
    let forbidden = [";", "&&", "||", "|", "`", "$(", ">", "<"];
    forbidden.iter().any(|pattern| command.contains(pattern))
}

fn ensure_positive(name: &str, value: u64) -> Result<()> {
    if value == 0 {
        return Err(MonitorError::ConfigError(format!(
            "{name} must be greater than 0"
        )));
    }
    Ok(())
}

fn ensure_alarm_gt_resume(name: &str, alarm: f64, resume: f64) -> Result<()> {
    if alarm <= resume {
        return Err(MonitorError::ConfigError(format!(
            "{name}.alarm must be greater than {name}.resume"
        )));
    }
    Ok(())
}
