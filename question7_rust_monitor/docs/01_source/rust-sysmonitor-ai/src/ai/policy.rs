use crate::ai::AiRiskLevel;
use crate::event::SystemEvent;

#[derive(Debug, Clone)]
pub struct AiPolicy {
    pub mode: String,
}

impl Default for AiPolicy {
    fn default() -> Self {
        Self {
            mode: "rules".to_string(),
        }
    }
}

pub fn suggest_actions(event: &SystemEvent, risk: &AiRiskLevel) -> Vec<String> {
    let mut actions = match event.event_type.as_str() {
        "cpu_usage_high" => vec![
            "检查 top CPU 进程，确认是否为压测、批处理或异常任务。".to_string(),
            "如果影响业务，优先考虑限流、扩容或迁移任务。".to_string(),
            "Stage 4 不会自动 kill 未知进程。".to_string(),
        ],
        "memory_usage_high" => vec![
            "检查 top RSS 进程和近期内存增长曲线。".to_string(),
            "确认是否存在内存泄漏、缓存异常增长或预期大任务。".to_string(),
            "必要时只 dry-run allowlist 内服务恢复，不自动 kill 未知进程。".to_string(),
        ],
        "disk_usage_high" => vec![
            "检查目标挂载点的大文件和目录增长。".to_string(),
            "检查日志增长和日志轮转是否正常。".to_string(),
            "只有命中 allowlist 的测试文件清理才允许 dry-run；未知路径不自动删除。".to_string(),
        ],
        "inode_usage_high" => vec![
            "检查小文件数量最多的目录。".to_string(),
            "清理临时文件、过期缓存或异常日志切片前先确认路径归属。".to_string(),
            "Stage 4 不自动递归删除未知目录。".to_string(),
        ],
        "fd_usage_high" => vec![
            "检查 top FD 进程和连接数。".to_string(),
            "确认是否存在连接泄漏或文件句柄未关闭。".to_string(),
            "Stage 4 不自动 kill 进程。".to_string(),
        ],
        "iodelay_high" => vec![
            "检查高 I/O 进程、数据库写入和日志刷盘压力。".to_string(),
            "确认是否为压测、备份或批量写入任务。".to_string(),
            "Stage 4 不自动停止服务或修改存储配置。".to_string(),
        ],
        "process_watch_down" | "process_down" => vec![
            "检查关键服务状态和最近日志。".to_string(),
            "如果服务命中 allowlist，可先执行 dry-run 重启计划。".to_string(),
            "默认不真实执行 restart，除非 remediation.mode=auto 且完全命中 allowlist。".to_string(),
        ],
        "zombie_process_high" => vec![
            "检查 zombie 列表中的 PPID 和父进程逻辑。".to_string(),
            "确认父进程是否未正确 wait 子进程。".to_string(),
            "Stage 4 不直接 kill zombie 子进程。".to_string(),
        ],
        "network_interface_down" => vec![
            "确认接口是否为测试 dummy/xmon 接口。".to_string(),
            "如果是真实业务接口，检查链路、驱动、地址配置和上游交换设备。".to_string(),
            "Stage 4 不自动修改真实网卡。".to_string(),
        ],
        "file_deleted" | "file_modified" | "file_renamed" | "file_created" => vec![
            "确认文件变更是否来自预期发布、日志轮转或配置管理。".to_string(),
            "检查监控路径是否承载关键配置或业务数据。".to_string(),
            "Stage 4 不自动回滚文件或删除未知路径。".to_string(),
        ],
        "custom_monitor_failed" => vec![
            "查看 custom monitor stdout/stderr 证据。".to_string(),
            "检查被监控服务或脚本依赖是否异常。".to_string(),
            "如果是 /tmp/sysmonitor-custom-fail 测试场景，可 dry-run allowlist 恢复计划。"
                .to_string(),
        ],
        "custom_monitor_timeout" => vec![
            "检查自定义命令是否卡住或依赖服务响应慢。".to_string(),
            "确认系统负载、I/O 压力和命令 timeout_secs 是否合理。".to_string(),
            "Stage 4 不会绕过 timeout 强制长期等待。".to_string(),
        ],
        event_type if event_type.contains("recovered") => vec![
            "继续观察后续采样，确认恢复状态稳定。".to_string(),
            "保留原始告警证据，便于复盘和趋势判断。".to_string(),
        ],
        _ => vec![
            "检查事件 source、severity、metrics 和 evidence。".to_string(),
            "保持 remediation 在 dry-run 或 suggest 模式，直到人工确认策略。".to_string(),
        ],
    };

    if matches!(risk, AiRiskLevel::High | AiRiskLevel::Critical) && actions.len() < 3 {
        actions.push("高风险事件需要人工确认影响范围后再执行处置。".to_string());
    }
    actions
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::SystemEvent;

    #[test]
    fn suggestion_rules_are_specific_and_safe() {
        let disk = suggest_actions(
            &SystemEvent::info("disk", "disk_usage_high", "disk"),
            &AiRiskLevel::Critical,
        );
        assert!(disk.len() >= 3);
        let process = suggest_actions(
            &SystemEvent::info("process", "process_down", "process"),
            &AiRiskLevel::Critical,
        );
        assert!(process.iter().any(|action| action.contains("服务状态")));
        let memory = suggest_actions(
            &SystemEvent::info("memory", "memory_usage_high", "memory"),
            &AiRiskLevel::High,
        );
        assert!(memory.iter().any(|action| action.contains("不自动 kill")));
        let fd = suggest_actions(
            &SystemEvent::info("fd", "fd_usage_high", "fd"),
            &AiRiskLevel::High,
        );
        assert!(fd.iter().any(|action| action.contains("不自动 kill")));
        let network = suggest_actions(
            &SystemEvent::info("network", "network_interface_down", "network"),
            &AiRiskLevel::Critical,
        );
        assert!(
            network
                .iter()
                .any(|action| action.contains("不自动修改真实网卡"))
        );
    }
}
