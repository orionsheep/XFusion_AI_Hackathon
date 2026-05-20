# 最终演示视频脚本

建议视频控制在 6-8 分钟。演示重点是 Rust 重构 sysmonitor、AI-lite 智能监控闭环和 15 VM Fleet 验证，不展示复杂部署平台或 Danger Mode。

## 0:00 - 0:30 项目介绍

一句话介绍：

```text
Rust SysMonitor AI Fleet 是对 openEuler C 版 sysmonitor 的 Rust 重构，实现了完整操作系统监控、AI-lite 本地异常分析、可解释处置 dry-run，并在 15 台 VM 上验证 Agent Fleet 多主机运行能力。
```

展示目录：

```bash
pwd
ls
```

## 0:30 - 1:20 构建与测试

展示命令：

```bash
cargo fmt --check
cargo build
cargo test
cargo build --release
```

讲解要点：

- Rust 工程可直接构建。
- 单元测试覆盖 collector、配置校验、AI-lite、remediation、controller API。
- 最终验证日志在 `final-evidence/01_build_test/`。

## 1:20 - 2:30 核心监控能力

展示 once collector：

```bash
cargo run -- once --collector cpu --config ./config/sysmonitor.toml
cargo run -- once --collector memory --config ./config/sysmonitor.toml
cargo run -- once --collector disk --config ./config/sysmonitor.toml
cargo run -- once --collector process --config ./config/sysmonitor.toml
cargo run -- once --collector fd --config ./config/sysmonitor.toml
cargo run -- once --collector zombie --config ./config/sysmonitor.toml
cargo run -- once --collector file_event --config ./config/sysmonitor.toml
cargo run -- once --collector network --config ./config/sysmonitor.toml
cargo run -- once --collector iodelay --config ./config/sysmonitor.toml
cargo run -- once --collector custom --config ./config/sysmonitor.toml
```

讲解要点：

- 这些 collector 读取真实 Linux 数据源，不是 stub。
- 覆盖 CPU、内存、磁盘、inode、进程、线程、FD、僵尸进程、文件事件、网络、I/O、自定义监控。
- 证据在 `final-evidence/02_collectors/`。

## 2:30 - 3:30 异常触发

选择 1-2 个场景即可：

```bash
# vm-ops-1 文件事件
ssh vm-ops-1 'mkdir -p /tmp/sysmonitor-demo; touch /tmp/sysmonitor-demo/demo.txt; echo hi >> /tmp/sysmonitor-demo/demo.txt; rm -f /tmp/sysmonitor-demo/demo.txt'

# custom monitor fail
ssh vm-ops-1 'touch /tmp/sysmonitor-custom-fail'
```

也可以直接展示已收集的 evidence：

```bash
jq . final-evidence/04_fleet_15vm/events.json
```

## 3:30 - 4:40 AI-lite 分析

展示命令：

```bash
cargo run -- explain --event ./tests/fixtures/high_disk_event.json
cargo run -- explain --event ./tests/fixtures/custom_failed_event.json
```

讲解输出字段：

- `risk_level`
- `diagnosis`
- `root_cause`
- `evidence`
- `suggested_actions`
- `explanation`

强调：

```text
AI-lite 是本地规则、趋势和证据链分析，不调用外部 LLM，也不是请求转发。
```

## 4:40 - 5:30 remediation dry-run

展示命令：

```bash
cargo run -- remediate --event ./tests/fixtures/high_disk_event.json --dry-run
cargo run -- remediate --event ./tests/fixtures/process_down_event.json --dry-run
```

重点讲解：

- `executed=false`
- `would_execute`
- `safety_checks`
- allowlist / policy 结果

说明：

```text
默认不自动 kill 进程、不删除未知路径、不修改网络接口。处置建议可解释，真实执行受 allowlist 限制。
```

## 5:30 - 6:40 15 VM Fleet Dashboard

打开：

```text
http://192.168.150.10:8080/dashboard
```

或展示 API：

```bash
curl http://192.168.150.10:8080/api/fleet/summary | jq .
curl http://192.168.150.10:8080/api/hosts | jq .
curl 'http://192.168.150.10:8080/api/events?limit=20' | jq .
curl http://192.168.150.10:8080/api/incidents | jq .
```

讲解要点：

- 15 台 VM 注册到 Controller。
- heartbeat 在线。
- events 持续上报。
- Dashboard 展示 fleet overview、host table、recent events、incidents。

## 6:40 - 7:20 最小远程 dry-run 验证

展示：

```bash
scripts/run_final_validation.sh --skip-local-checks
```

讲解：

- Safe Mode。
- dry-run only。
- 三类处置任务只生成计划和 audit。
- 危险 `rm -rf /` 被拒绝。

## 7:20 - 结束 总结

总结：

```text
本项目完成了 C sysmonitor 到 Rust 的安全重构，覆盖核心 OS 监控能力；在本地实现 AI-lite 异常分析、趋势判断、根因解释和 dry-run 处置闭环；并通过 15 VM Fleet 验证多主机真实运行能力。
```

最后强调：

- 复杂分布式部署平台不是主线。
- Claude Agent SDK / 外部 LLM 是 future work。
- 本次提交聚焦赛题核心：Rust 重构操作系统智能监控模块。
