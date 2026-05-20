pub mod loader;
pub mod validate;

use serde::{Deserialize, Serialize};

pub use loader::load_config;
pub use validate::validate_config;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub runtime: RuntimeConfig,
    pub cpu: ThresholdCollectorConfig,
    pub memory: MemoryConfig,
    pub disk: DiskConfig,
    pub inode: ThresholdCollectorConfig,
    pub process: ProcessConfig,
    pub fd: FdConfig,
    pub zombie: ZombieConfig,
    pub file_watch: FileWatchConfig,
    pub network: NetworkConfig,
    pub iodelay: IoDelayConfig,
    pub custom: CustomConfig,
    pub ai: AiConfig,
    pub remediation: RemediationConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RuntimeConfig {
    pub pid_file: String,
    pub log_file: String,
    pub tick_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ThresholdCollectorConfig {
    pub enabled: bool,
    pub alarm: f64,
    pub resume: f64,
    pub period_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct MemoryConfig {
    pub enabled: bool,
    pub alarm: f64,
    pub resume: f64,
    pub period_secs: u64,
    pub window: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PeriodicCollectorConfig {
    pub enabled: bool,
    pub period_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct NetworkConfig {
    pub enabled: bool,
    pub period_secs: u64,
    pub watch_interfaces: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct IoDelayConfig {
    pub enabled: bool,
    pub period_secs: u64,
    pub busy_alarm: f64,
    pub busy_resume: f64,
    pub read_write_ops_alarm: u64,
    pub top_n: u64,
    pub devices: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomConfig {
    pub enabled: bool,
    pub period_secs: u64,
    pub items: Vec<CustomItemConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomItemConfig {
    pub name: String,
    pub enabled: bool,
    pub command: String,
    pub args: Vec<String>,
    pub timeout_secs: u64,
    pub expected_exit_code: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ProcessConfig {
    pub enabled: bool,
    pub period_secs: u64,
    pub process_count_alarm: u64,
    pub process_count_resume: u64,
    pub thread_count_alarm: u64,
    pub thread_count_resume: u64,
    pub top_n: u64,
    pub watch: Vec<ProcessWatchConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ProcessWatchConfig {
    pub enabled: bool,
    pub name: String,
    pub match_cmdline: String,
    pub service: String,
    pub severity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct FdConfig {
    pub enabled: bool,
    pub alarm: f64,
    pub resume: f64,
    pub period_secs: u64,
    pub top_n: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DiskConfig {
    pub enabled: bool,
    pub period_secs: u64,
    pub mounts: Vec<MountConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct MountConfig {
    pub path: String,
    pub alarm: f64,
    pub resume: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ZombieConfig {
    pub enabled: bool,
    pub alarm: u64,
    pub resume: u64,
    pub period_secs: u64,
    pub top_n: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct FileWatchConfig {
    pub enabled: bool,
    pub paths: Vec<FileWatchPath>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct FileWatchPath {
    pub path: String,
    pub events: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AiConfig {
    pub enabled: bool,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RemediationConfig {
    pub mode: String,
    pub dry_run_default: bool,
    pub cooldown_secs: u64,
    pub max_actions_per_hour: u64,
    pub allowlist: Vec<AllowlistActionConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AllowlistActionConfig {
    pub name: String,
    pub event_type: String,
    pub command: String,
    pub args: Vec<String>,
    pub requires_root: bool,
    pub risk: String,
    pub rollback_hint: String,
    pub timeout_secs: u64,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            runtime: RuntimeConfig::default(),
            cpu: ThresholdCollectorConfig::default(),
            memory: MemoryConfig::default(),
            disk: DiskConfig::default(),
            inode: ThresholdCollectorConfig {
                enabled: true,
                alarm: 90.0,
                resume: 80.0,
                period_secs: 30,
            },
            process: ProcessConfig::default(),
            fd: FdConfig::default(),
            zombie: ZombieConfig::default(),
            file_watch: FileWatchConfig::default(),
            network: NetworkConfig::default(),
            iodelay: IoDelayConfig::default(),
            custom: CustomConfig::default(),
            ai: AiConfig::default(),
            remediation: RemediationConfig::default(),
        }
    }
}

impl Default for RuntimeConfig {
    fn default() -> Self {
        Self {
            pid_file: "/tmp/rust-sysmonitor.pid".to_string(),
            log_file: "/tmp/rust-sysmonitor.log".to_string(),
            tick_secs: 5,
        }
    }
}

impl Default for ThresholdCollectorConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            alarm: 90.0,
            resume: 80.0,
            period_secs: 10,
        }
    }
}

impl Default for MemoryConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            alarm: 90.0,
            resume: 80.0,
            period_secs: 10,
            window: 3,
        }
    }
}

impl Default for PeriodicCollectorConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 10,
        }
    }
}

impl Default for NetworkConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 10,
            watch_interfaces: Vec::new(),
        }
    }
}

impl Default for IoDelayConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 10,
            busy_alarm: 80.0,
            busy_resume: 60.0,
            read_write_ops_alarm: 10_000,
            top_n: 10,
            devices: Vec::new(),
        }
    }
}

impl Default for CustomConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 30,
            items: Vec::new(),
        }
    }
}

impl Default for CustomItemConfig {
    fn default() -> Self {
        Self {
            name: String::new(),
            enabled: true,
            command: String::new(),
            args: Vec::new(),
            timeout_secs: 5,
            expected_exit_code: 0,
        }
    }
}

impl Default for ProcessConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 5,
            process_count_alarm: 4096,
            process_count_resume: 3500,
            thread_count_alarm: 8192,
            thread_count_resume: 7000,
            top_n: 10,
            watch: Vec::new(),
        }
    }
}

impl Default for ProcessWatchConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            name: String::new(),
            match_cmdline: String::new(),
            service: String::new(),
            severity: "Warning".to_string(),
        }
    }
}

impl Default for FdConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            alarm: 80.0,
            resume: 70.0,
            period_secs: 60,
            top_n: 10,
        }
    }
}

impl Default for DiskConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            period_secs: 30,
            mounts: Vec::new(),
        }
    }
}

impl Default for MountConfig {
    fn default() -> Self {
        Self {
            path: String::new(),
            alarm: 90.0,
            resume: 80.0,
        }
    }
}

impl Default for ZombieConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            alarm: 1,
            resume: 0,
            period_secs: 30,
            top_n: 10,
        }
    }
}

impl Default for FileWatchConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            paths: Vec::new(),
        }
    }
}

impl Default for FileWatchPath {
    fn default() -> Self {
        Self {
            path: String::new(),
            events: Vec::new(),
        }
    }
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            mode: "rules".to_string(),
        }
    }
}

impl Default for RemediationConfig {
    fn default() -> Self {
        Self {
            mode: "suggest".to_string(),
            dry_run_default: true,
            cooldown_secs: 300,
            max_actions_per_hour: 10,
            allowlist: default_allowlist(),
        }
    }
}

impl Default for AllowlistActionConfig {
    fn default() -> Self {
        Self {
            name: String::new(),
            event_type: String::new(),
            command: String::new(),
            args: Vec::new(),
            requires_root: false,
            risk: "medium".to_string(),
            rollback_hint: String::new(),
            timeout_secs: 10,
        }
    }
}

fn default_allowlist() -> Vec<AllowlistActionConfig> {
    vec![
        AllowlistActionConfig {
            name: "restart_demo_worker".to_string(),
            event_type: "process_watch_down".to_string(),
            command: "systemctl".to_string(),
            args: vec![
                "restart".to_string(),
                "rust-sysmonitor-demo-worker.service".to_string(),
            ],
            requires_root: true,
            risk: "medium".to_string(),
            rollback_hint: "systemctl status rust-sysmonitor-demo-worker.service".to_string(),
            timeout_secs: 30,
        },
        AllowlistActionConfig {
            name: "cleanup_test_disk_fill".to_string(),
            event_type: "disk_usage_high".to_string(),
            command: "rm".to_string(),
            args: vec![
                "-f".to_string(),
                "/mnt/sysmonitor-disk-test/fill.bin".to_string(),
            ],
            requires_root: false,
            risk: "medium".to_string(),
            rollback_hint: "No rollback for file deletion; only allowed for test fill.bin"
                .to_string(),
            timeout_secs: 10,
        },
        AllowlistActionConfig {
            name: "recover_custom_fail".to_string(),
            event_type: "custom_monitor_failed".to_string(),
            command: "rm".to_string(),
            args: vec!["-f".to_string(), "/tmp/sysmonitor-custom-fail".to_string()],
            requires_root: false,
            risk: "low".to_string(),
            rollback_hint: "touch /tmp/sysmonitor-custom-fail".to_string(),
            timeout_secs: 10,
        },
    ]
}
