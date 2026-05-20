use rust_sysmonitor_ai::config::{
    AppConfig, CustomItemConfig, FileWatchPath, MountConfig, load_config, validate_config,
};

#[test]
fn default_config_file_is_valid() {
    let config = load_config(std::path::Path::new("config/sysmonitor.toml")).expect("load config");
    validate_config(&config).expect("validate config");
}

#[test]
fn alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.cpu.alarm = 70.0;
    config.cpu.resume = 80.0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn inode_alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.inode.alarm = 80.0;
    config.inode.resume = 80.0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn period_secs_must_be_positive() {
    let mut config = valid_config();
    config.disk.period_secs = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn process_period_secs_must_be_positive() {
    let mut config = valid_config();
    config.process.period_secs = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn memory_window_must_be_positive() {
    let mut config = valid_config();
    config.memory.window = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn disk_mounts_must_not_be_empty() {
    let mut config = valid_config();
    config.disk.mounts.clear();
    assert!(validate_config(&config).is_err());
}

#[test]
fn process_count_alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.process.process_count_alarm = 10;
    config.process.process_count_resume = 10;
    assert!(validate_config(&config).is_err());
}

#[test]
fn thread_count_alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.process.thread_count_alarm = 10;
    config.process.thread_count_resume = 10;
    assert!(validate_config(&config).is_err());
}

#[test]
fn process_top_n_must_be_positive() {
    let mut config = valid_config();
    config.process.top_n = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn process_watch_requires_name_and_match_cmdline() {
    let mut config = valid_config();
    config
        .process
        .watch
        .push(rust_sysmonitor_ai::config::ProcessWatchConfig {
            enabled: true,
            name: String::new(),
            match_cmdline: "demo".to_string(),
            service: String::new(),
            severity: "Warning".to_string(),
        });
    assert!(validate_config(&config).is_err());

    let mut config = valid_config();
    config
        .process
        .watch
        .push(rust_sysmonitor_ai::config::ProcessWatchConfig {
            enabled: true,
            name: "demo".to_string(),
            match_cmdline: String::new(),
            service: String::new(),
            severity: "Warning".to_string(),
        });
    assert!(validate_config(&config).is_err());
}

#[test]
fn fd_alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.fd.alarm = 70.0;
    config.fd.resume = 70.0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn fd_top_n_must_be_positive() {
    let mut config = valid_config();
    config.fd.top_n = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn zombie_alarm_must_be_greater_than_or_equal_to_resume() {
    let mut config = valid_config();
    config.zombie.alarm = 0;
    config.zombie.resume = 1;
    assert!(validate_config(&config).is_err());
}

#[test]
fn zombie_top_n_must_be_positive() {
    let mut config = valid_config();
    config.zombie.top_n = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn file_watch_path_and_events_are_required() {
    let mut config = valid_config();
    config.file_watch.paths.push(FileWatchPath {
        path: String::new(),
        events: vec!["create".to_string()],
    });
    assert!(validate_config(&config).is_err());

    let mut config = valid_config();
    config.file_watch.paths.push(FileWatchPath {
        path: "/tmp/demo".to_string(),
        events: Vec::new(),
    });
    assert!(validate_config(&config).is_err());
}

#[test]
fn network_period_secs_must_be_positive() {
    let mut config = valid_config();
    config.network.period_secs = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn iodelay_busy_alarm_must_be_greater_than_resume() {
    let mut config = valid_config();
    config.iodelay.busy_alarm = 60.0;
    config.iodelay.busy_resume = 60.0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn iodelay_top_n_must_be_positive() {
    let mut config = valid_config();
    config.iodelay.top_n = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn custom_item_requires_name_command_and_timeout() {
    let mut config = valid_config();
    config.custom.items.push(CustomItemConfig {
        name: String::new(),
        enabled: true,
        command: "/bin/true".to_string(),
        args: Vec::new(),
        timeout_secs: 5,
        expected_exit_code: 0,
    });
    assert!(validate_config(&config).is_err());

    let mut config = valid_config();
    config.custom.items.push(CustomItemConfig {
        name: "demo".to_string(),
        enabled: true,
        command: String::new(),
        args: Vec::new(),
        timeout_secs: 5,
        expected_exit_code: 0,
    });
    assert!(validate_config(&config).is_err());

    let mut config = valid_config();
    config.custom.items.push(CustomItemConfig {
        name: "demo".to_string(),
        enabled: true,
        command: "/bin/true".to_string(),
        args: Vec::new(),
        timeout_secs: 0,
        expected_exit_code: 0,
    });
    assert!(validate_config(&config).is_err());
}

#[test]
fn custom_period_secs_must_be_positive() {
    let mut config = valid_config();
    config.custom.period_secs = 0;
    assert!(validate_config(&config).is_err());
}

#[test]
fn custom_command_must_not_contain_shell_control() {
    for command in [
        "/bin/true;rm",
        "/bin/true && /bin/false",
        "/bin/true|cat",
        "$(id)",
    ] {
        let mut config = valid_config();
        config.custom.items.push(CustomItemConfig {
            name: "demo".to_string(),
            enabled: true,
            command: command.to_string(),
            args: Vec::new(),
            timeout_secs: 5,
            expected_exit_code: 0,
        });
        assert!(validate_config(&config).is_err());
    }
}

#[test]
fn remediation_allowlist_requires_safe_exact_command() {
    let mut config = valid_config();
    config.remediation.allowlist[0].command = "systemctl && id".to_string();
    assert!(validate_config(&config).is_err());

    let mut config = valid_config();
    config.remediation.allowlist[0].args = vec!["restart".to_string(), "demo;id".to_string()];
    assert!(validate_config(&config).is_err());
}

#[test]
fn remediation_mode_must_be_known() {
    let mut config = valid_config();
    config.remediation.mode = "unsafe".to_string();
    assert!(validate_config(&config).is_err());
}

fn valid_config() -> AppConfig {
    let mut config = AppConfig::default();
    config.disk.mounts.push(MountConfig {
        path: "/".to_string(),
        alarm: 90.0,
        resume: 80.0,
    });
    config
}
