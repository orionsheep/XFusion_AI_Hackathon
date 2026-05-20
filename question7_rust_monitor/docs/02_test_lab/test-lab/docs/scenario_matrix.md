# rust-sysmonitor-ai test-lab scenario matrix

测试根目录：`/home/xfusion/rust-sysmonitor-work/test-lab`

| 场景编号 | 场景名称 | 覆盖评分点 | 触发脚本 | 预期 collector | 预期事件 | 预期 AI 分析 | 预期处置 | 恢复方式 | 证据文件路径 |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | CPU 高负载 | CPU 真实采集、阈值告警、趋势证据 | `scripts/trigger_cpu.sh --workers 8 --duration 120` | `cpu` | `cpu_usage_high` 或阈值告警 | 识别 CPU 饱和、定位 stress/高 CPU 进程、说明风险 | 建议排查 top/ps，默认不自动 kill | 等待脚本结束 | `evidence/stage3a/<ts>/once_cpu_during.json` |
| 2 | 内存高占用 | Memory 真实采集、可控压力、OOM 风险说明 | `python3 scripts/trigger_memory_heavy.py --gb 16 --duration 120` | `memory` | `memory_usage_high` | 区分真实分配和 cache，说明 OOM/性能风险 | 建议降低负载或停止异常进程，dry-run | 等待脚本释放内存 | `evidence/stage3a/<ts>/once_memory_during.json` |
| 3 | 磁盘空间不足 | Disk collector、loopback 隔离、安全恢复 | `scripts/trigger_disk_full.sh --mb 1500` | `disk` | `disk_usage_high` | 识别 `/mnt/sysmonitor-disk-test` 空间不足，说明隔离范围 | allowlist 可执行 `rm -f /mnt/sysmonitor-disk-test/fill.bin` | `scripts/recover_disk_full.sh` | `evidence/stage3a/<ts>/once_disk_after_fill.json` |
| 4 | inode 耗尽 | Inode collector、少 inode ext4、非根目录隔离 | `scripts/trigger_inode_exhaustion.sh --count 3500` | `inode` | `inode_usage_high` | 说明小文件导致 inode 耗尽，和磁盘容量不足不同 | 建议清理小文件，默认 dry-run | `scripts/recover_inode_exhaustion.sh` | `evidence/stage3a/<ts>/once_inode_after_fill.json` |
| 5 | 关键进程退出 | process watch、systemd 服务可恢复 | `scripts/trigger_process_down.sh --mode stop` | `process` | `process_watch_down` | 识别 demo worker 停止、影响 heartbeat | allowlist 可重启 demo service | `scripts/recover_demo_service.sh` | `evidence/stage3b/<ts>/once_process_down.json` |
| 6 | 线程数异常 | 进程线程数扫描、topN 证据 | `python3 scripts/trigger_thread_storm.py --threads 500 --duration 60` | `process` | `thread_count_high` 或 process summary 中线程异常 | 指出线程风暴 PID 和线程数，说明调度/内存风险 | 建议停止测试进程或排查线程泄漏 | 等待脚本退出 | `evidence/stage3b/<ts>/once_process_thread_storm.json` |
| 7 | FD 泄漏 | FD collector、`/proc/<pid>/fd`/`lsof` 证据 | `python3 scripts/trigger_fd_leak.py --count 5000 --duration 60` | `fd` | `fd_usage_high` 或 top FD process | 识别 FD 持有者、说明 too many open files 风险 | 建议重启泄漏进程或修复句柄关闭 | 等待脚本关闭文件 | `evidence/stage3b/<ts>/once_fd_leak.json` |
| 8 | 僵尸进程 | zombie collector、Z 状态进程识别 | `scripts/trigger_zombie.sh` | `zombie` | `zombie_process_detected` | 解释父进程未 wait 导致僵尸，给出父 PID | 建议修复父进程或重启父进程 | `pkill -f test-lab/scripts/zombie` 或 `scripts/cleanup_all.sh` | `evidence/stage3b/<ts>/once_zombie.json` |
| 9 | 文件新增/修改/删除 | file watch、inotify/轮询事件链路 | `scripts/trigger_file_event.sh` | `file_watch` | `file_created`/`file_modified`/`file_deleted` | 说明文件路径、操作类型、审计意义 | 默认仅建议，不自动恢复文件 | 无需恢复 | `evidence/stage3c/<ts>/once_file_watch.json` |
| 10 | dummy 网卡 up/down | network collector、网络事件、安全隔离 | `scripts/trigger_network_dummy.sh` | `network` | `network_interface_down` 或链路状态变化 | 说明 xmon0 为 dummy 网卡，不影响真实业务 NIC | 建议仅检查测试接口或重新创建 dummy | 脚本自动删除 xmon0 | `evidence/stage3c/<ts>/once_network.json` |
| 11 | I/O 延迟 | iodelay collector、fio 随机写、loopback 隔离 | `scripts/trigger_iodelay.sh` | `iodelay` | `io_latency_high` | 解释随机写导致延迟升高、队列深度和吞吐风险 | 建议降低 I/O 压力或迁移 workload | 等待 fio/dd 结束 | `evidence/stage3c/<ts>/once_iodelay.json` |
| 12 | custom monitor 异常 | 自定义检查、退出码转事件 | `scripts/trigger_custom_fail.sh` | `custom` | `custom_check_failed` | 解释自定义检查返回 FAIL，展示命令输出 | dry-run 建议执行恢复脚本 | `scripts/recover_custom_fail.sh` | `evidence/stage3c/<ts>/once_custom_fail.json` |
| 13 | 错误配置 | check-config、阈值校验、错误提示 | `scripts/create_bad_configs.sh` 后 `cargo run -- check-config --config configs/bad_alarm_resume.toml` | config validator | `ConfigError` | 说明 alarm 必须大于 resume | 不处置，仅提示修正配置 | 修改配置 | `logs/create_bad_configs.log` |
| 14 | 挂载点不存在 | collector failure 不崩溃、缺失 mount 证据 | `configs/missing_mount.toml` | `disk`/`inode` | `*_statvfs_error` 或配置/采集错误 | 说明挂载点不存在和数据不可采集 | 建议先执行 `scripts/setup_loopfs.sh` | 创建或修正挂载点 | `configs/missing_mount.toml` |
| 15 | daemon 优雅退出 | runtime、信号处理、日志落盘 | `scripts/run_stability_30min.sh` 结束时 SIGTERM | runtime daemon | graceful shutdown log | 说明退出原因、确认无 panic | 无需恢复 | 重新启动 daemon | `evidence/stability/<ts>/daemon.log` |
| 16 | SIGHUP reload | runtime reload、配置热加载 | `scripts/run_stability_30min.sh` 每轮 `kill -HUP` | runtime signal | reload attempt/log | 说明 reload 是否支持、失败也不应崩溃 | 建议修正配置并重试 reload | daemon 继续运行 | `evidence/stability/<ts>/run.log` |
| 17 | 重复异常一致性 | 状态机去抖、重复事件一致性 | 重复执行 Stage 3A/3B 脚本 | 对应 collector | 多次阈值告警/恢复 | 对比多次诊断是否一致，证据是否稳定 | dry-run 处置一致 | 对应 recover 脚本 | `evidence/stage*/<ts>/` |
| 18 | 30 分钟稳定性 | daemon 长跑、轻量扰动、无崩溃 | `scripts/run_stability_30min.sh` | all enabled collectors | 周期事件、轻量告警和恢复 | 总结长期运行风险和重复扰动表现 | dry-run，不做破坏性动作 | 脚本结束自动 SIGTERM | `evidence/stability/<ts>/` |
| 19 | AI explain | explain CLI、根因/风险/证据/建议 | `scripts/run_ai_closed_loop_scenarios.sh` | `ai` | explanation JSON | 输出诊断、风险、证据、建议 | 不执行处置 | 无需恢复 | `evidence/ai-closed-loop/<ts>/explain_*.json` |
| 20 | remediation dry-run | remediate CLI、安全 dry-run | `cargo run -- remediate --event fixtures/process_down_event.json --dry-run` | `remediation` | dry-run plan | 说明将执行何种动作、为什么不直接执行 | `executed=false` | 无需恢复 | `evidence/ai-closed-loop/<ts>/remediate_*.json` |
| 21 | allowlist 自动修复 demo service | 自动处置边界、allowlist 限制 | `scripts/recover_demo_service.sh` 或未来 active remediation | `process` + `remediation` | service recovered | 解释服务重启动作在 allowlist 内 | `systemctl restart rust-sysmonitor-demo-worker.service` | systemd Restart/手动 restart | `logs/recover_demo_service.log` |
| 22 | 磁盘清理建议或 allowlist 清理 | 磁盘处置、allowlist 安全边界 | `scripts/recover_disk_full.sh` 或未来 active remediation | `disk` + `remediation` | disk recovered | 解释只清理 loopback `fill.bin`，不触碰根目录 | `rm -f /mnt/sysmonitor-disk-test/fill.bin` | `scripts/recover_disk_full.sh` | `logs/recover_disk_full.log` |

执行顺序建议：

1. `scripts/install_tools_ubuntu.sh`
2. `scripts/setup_loopfs.sh`
3. `scripts/install_demo_service.sh`
4. 等 Rust Stage 3A/3B/3C collector 合并完成后执行分阶段场景脚本。
5. `scripts/collect_evidence.sh`
6. `scripts/cleanup_all.sh`

