use crate::event::SystemEvent;

pub fn infer_root_cause(event: &SystemEvent) -> String {
    let evidence = event.evidence.join(" ");
    let evidence_lower = evidence.to_ascii_lowercase();
    let prefix = if event.evidence.is_empty() {
        "证据不足，以下为基于事件类型的初步判断。"
    } else {
        "基于事件证据的本地规则判断。"
    };

    match event.event_type.as_str() {
        "cpu_usage_high" => format!(
            "{prefix}系统 CPU 使用率超过阈值，可能由压测、计算任务、异常进程或服务负载升高导致。{}",
            missing_evidence_hint(&evidence_lower, "top cpu")
        ),
        "memory_usage_high" => {
            if evidence_lower.contains("top rss") || evidence_lower.contains("top memory") {
                format!(
                    "{prefix}证据中包含高 RSS/内存进程，疑似大内存进程、内存泄漏或缓存占用增长。"
                )
            } else {
                format!(
                    "{prefix}系统整体内存压力升高，可能是大内存进程、内存泄漏或缓存占用增长；当前事件未提供 top RSS 进程证据。"
                )
            }
        }
        "disk_usage_high" => disk_root_cause(prefix, &evidence_lower),
        "inode_usage_high" => format!(
            "{prefix}大量小文件、缓存碎片、日志切片或临时文件可能导致 inode 压力。建议检查目标挂载点下小文件数量最多的目录。"
        ),
        "fd_usage_high" => {
            if evidence_lower.contains("top fd process") {
                format!(
                    "{prefix}证据中包含 top FD 进程，疑似 FD 泄漏、连接泄漏或进程未关闭文件句柄。"
                )
            } else {
                format!(
                    "{prefix}系统 FD 使用率超过阈值，疑似 FD 泄漏或连接泄漏；当前事件未提供 top FD 进程证据。"
                )
            }
        }
        "iodelay_high" => {
            if evidence_lower.contains("test")
                || evidence_lower.contains("fio")
                || evidence_lower.contains("dd")
            {
                format!("{prefix}磁盘 I/O 压力升高，证据显示可能与测试设备或压测场景有关。")
            } else {
                format!(
                    "{prefix}磁盘 I/O 压力升高，可能由随机写、数据库写入、日志刷盘或磁盘繁忙导致。"
                )
            }
        }
        "process_count_high" => {
            format!("{prefix}系统进程数量超过阈值，可能存在进程风暴、任务堆积或服务异常拉起。")
        }
        "thread_count_high" => {
            format!("{prefix}系统线程数量超过阈值，可能存在应用线程池膨胀或线程泄漏。")
        }
        "process_watch_down" | "process_down" => {
            if evidence_lower.contains("service:") {
                format!(
                    "{prefix}关键服务或关键进程退出。证据包含 service 字段，建议检查 systemctl status 和服务日志；Stage 4 不会直接重启未知服务。"
                )
            } else {
                format!(
                    "{prefix}关键服务或关键进程退出。当前事件未提供 service 字段，应先确认进程名、启动方式和最近日志。"
                )
            }
        }
        "zombie_process_high" => format!(
            "{prefix}子进程退出后父进程未 wait，导致僵尸进程堆积。建议检查 PPID 和父进程逻辑。"
        ),
        "network_interface_down" => {
            if evidence_lower.contains("dummy")
                || evidence_lower.contains("xmon")
                || evidence_lower.contains("test")
            {
                format!("{prefix}网络接口状态变化，接口名显示可能是测试 dummy/xmon 场景。")
            } else {
                format!(
                    "{prefix}网络接口状态变化，若该接口承载业务流量，可能影响网络连通性。Stage 4 不会自动修改真实网卡。"
                )
            }
        }
        "file_deleted" | "file_modified" | "file_renamed" => format!(
            "{prefix}监控路径发生文件变更，可能是发布、配置变更、日志轮转或异常删除；需要结合路径重要性判断风险。"
        ),
        "custom_monitor_failed" => {
            format!("{prefix}自定义健康检查返回非预期状态，应查看 stdout/stderr 和对应服务状态。")
        }
        "custom_monitor_timeout" => {
            format!("{prefix}自定义健康检查超时，可能是被检查服务卡死、命令执行慢或系统负载过高。")
        }
        event_type if event_type.contains("recovered") => {
            format!("{prefix}事件显示此前风险已进入恢复路径，但仍应通过后续采样确认恢复是否稳定。")
        }
        _ => format!(
            "{prefix}未知事件类型 {}，只能根据 source、severity、metrics 和 evidence 做保守判断。",
            event.event_type
        ),
    }
}

fn disk_root_cause(prefix: &str, evidence_lower: &str) -> String {
    if evidence_lower.contains("/mnt/sysmonitor-disk-test") {
        format!(
            "{prefix}挂载点空间不足，路径显示可能是 `/mnt/sysmonitor-disk-test` 的测试 fill.bin 场景。"
        )
    } else if evidence_lower.contains("/var/log") || evidence_lower.contains("mount path: /var") {
        format!(
            "{prefix}挂载点空间不足，目标位于 /var 或 /var/log，日志增长或日志轮转异常风险较高。"
        )
    } else if evidence_lower.contains("postgres")
        || evidence_lower.contains("mysql")
        || evidence_lower.contains("db")
        || evidence_lower.contains("data")
    {
        format!("{prefix}挂载点空间不足，路径包含数据库或数据目录特征，可能影响数据库写入。")
    } else {
        format!("{prefix}挂载点空间不足，可能由日志、临时文件、缓存或业务数据增长过快导致。")
    }
}

fn missing_evidence_hint(evidence_lower: &str, needle: &str) -> &'static str {
    if evidence_lower.contains(needle) {
        ""
    } else {
        " 当前事件未提供 top 进程证据，需要结合进程级指标进一步确认。"
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::SystemEvent;

    fn event(event_type: &str, evidence: Vec<&str>) -> SystemEvent {
        let mut event = SystemEvent::info("test", event_type, "message");
        event.evidence = evidence.into_iter().map(str::to_string).collect();
        event
    }

    #[test]
    fn root_cause_rules_include_expected_terms() {
        assert!(
            infer_root_cause(&event("memory_usage_high", vec!["top RSS process"])).contains("内存")
        );
        assert!(
            infer_root_cause(&event("disk_usage_high", vec!["mount path: /var/log"]))
                .contains("日志")
        );
        assert!(
            infer_root_cause(&event(
                "disk_usage_high",
                vec!["mount path: /mnt/sysmonitor-disk-test"]
            ))
            .contains("fill.bin")
        );
        assert!(
            infer_root_cause(&event("fd_usage_high", vec!["top FD process: pid=1"])).contains("FD")
        );
        assert!(infer_root_cause(&event("zombie_process_high", vec![])).contains("wait"));
        assert!(
            infer_root_cause(&event("process_watch_down", vec!["service: demo"]))
                .contains("关键服务")
        );
        assert!(
            infer_root_cause(&event("network_interface_down", vec!["interface=dummy0"]))
                .contains("测试")
        );
        assert!(infer_root_cause(&event("iodelay_high", vec![])).contains("I/O"));
        assert!(infer_root_cause(&event("custom_monitor_failed", vec![])).contains("自定义"));
    }
}
