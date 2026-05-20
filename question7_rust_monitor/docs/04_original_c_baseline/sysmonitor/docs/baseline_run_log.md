# sysmonitor C 版运行基线

## 当前环境

记录文件：`../baseline_logs/environment_info.txt`

- OS：Ubuntu 24.04.4 LTS
- 架构：aarch64
- PID 1：systemd
- `systemctl is-system-running`：`running`
- 当前用户：`xfusion`
- 非交互 sudo：失败，`sudo: a password is required`
- systemd 中未安装 `sysmonitor.service`：`../baseline_logs/systemctl_status_sysmonitor.out`

## 可运行产物

用户态二进制已构建成功：

```sh
/home/xfusion/rust-sysmonitor-work/sysmonitor/sysmonitor-1.3.2/build/src/sysmonitor
```

运行时需要本地 `libboundscheck.so`：

```sh
LD_LIBRARY_PATH=/home/xfusion/rust-sysmonitor-work/libboundscheck/lib
```

## 前台运行尝试

执行命令：

```sh
LD_LIBRARY_PATH=/home/xfusion/rust-sysmonitor-work/libboundscheck/lib ./build/src/sysmonitor --normal
```

结果：失败，退出码 1。

实际输出保存于 `../baseline_logs/run_normal_no_install.out`：

```text
[sysmonitor] open '/etc/sysmonitor/w_log_conf' failed, errno [2]
[sysmonitor] parse '/etc/sysmonitor/w_log_conf' failed, default log path '/var/log/sysmonitor.log' will be used
[sysmonitor] open '/var/log/sysmonitor.log' failed, process will exit.errno[13]
```

结论：

- `--normal` 模式硬编码读取 `/etc/sysmonitor/w_log_conf`。
- 当前环境未安装 `/etc/sysmonitor` 配置。
- 当前用户无法创建 `/var/log/sysmonitor.log`，因此无法进入监控循环。

## daemon 运行尝试

执行命令：

```sh
LD_LIBRARY_PATH=/home/xfusion/rust-sysmonitor-work/libboundscheck/lib ./build/src/sysmonitor --daemon
```

结果：失败，退出码 1，标准输出为空。journal 记录保存于 `../baseline_logs/run_daemon_journal.out`：

```text
sysmonitor[855033]: sysmonitor[0]: open /etc/sysconfig/sysmonitor error [2]
```

结论：

- `--daemon` 模式在 daemonize 前解析 `/etc/sysconfig/sysmonitor`。
- 当前环境没有安装主配置，进程退出。
- 因为尚未成功 daemonize，没有进入 pidfile、线程启动和监控循环阶段。

## systemd 运行尝试

执行命令：

```sh
systemctl status sysmonitor --no-pager
```

结果保存于 `../baseline_logs/systemctl_status_sysmonitor.out`：

```text
Unit sysmonitor.service could not be found.
```

结论：

- 当前系统有 systemd，但未安装 sysmonitor service。
- 非 root 无法把 service、配置、脚本和内核模块安装到真实系统路径。

## 内核模块运行阻塞

`sysmonitor.ko` 构建尝试失败，日志见 `../baseline_logs/module_make.out`。关键错误：

```text
signo_catch.c:108:39: error: passing argument 1 of 'get_file_rcu' from incompatible pointer type
```

当前 Ubuntu 6.17 kernel header 中 `get_file_rcu` 签名与源码假设不兼容，且 `module/Makefile` 使用 `-Werror`。因此无法加载内核模块，也无法验证这些依赖内核模块的运行功能：

- signal monitor
- process fd monitor
- netcard/IP/route event monitor
- `/proc/sysmonitor` 事件通道

## Staging install 验证

为确认安装布局，执行了非 root staging install：

```sh
DESTDIR=/home/xfusion/rust-sysmonitor-work/install_root cmake --install build
```

结果：成功。安装清单见：

- `../baseline_logs/cmake_install_destdir.out`
- `../baseline_logs/install_tree.txt`

注意：C 源码硬编码读取 `/etc/...`、`/var/...`、`/usr/libexec/...`，所以 staging install 只能验证安装路径，不能直接用于运行。

## 当前阶段运行结论

当前环境无法完整运行原 C 版 sysmonitor，原因是：

1. 没有 root 权限执行真实安装。
2. `/etc/sysconfig/sysmonitor` 和 `/etc/sysmonitor/*` 未安装到真实路径。
3. 非 root 无法创建 `/var/log/sysmonitor.log` 和 `/var/run/sysmonitor.pid`。
4. 内核模块在当前 6.17 kernel header 下构建失败。
5. systemd service 未安装。

已经完成的运行验证：

- 二进制可启动并到达配置/日志初始化逻辑。
- `--normal` 的日志路径失败行为已记录。
- `--daemon` 的主配置缺失失败行为已通过 journal 记录。
- systemd service 缺失已记录。
- 安装文件布局已通过 `DESTDIR` 验证。

## 后续 Rust 可运行替代方案建议

Rust 重构应支持：

- `--foreground`：不 fork，不依赖 syslog，便于比赛演示和测试。
- `--config /path/to/config` 或 `--config-dir`：避免硬编码 `/etc`，同时保留 C 版默认路径。
- `--state-dir` 和 `--log-path`：允许非 root 运行到临时目录。
- capability/degraded mode：无 root、无 systemd、无内核模块时仍能运行 CPU/memory/disk/inode/file_event/procfs collector。
- collector capability report：启动时明确输出哪些 collector 启用、降级或不可用。

需要 root/openEuler 环境人工验证的命令：

```sh
cmake -S . -B build
cmake --build build --target sysmonitor
sudo cmake --install build
sudo systemctl daemon-reload
sudo systemctl start sysmonitor
sudo systemctl status sysmonitor --no-pager
sudo journalctl -u sysmonitor -n 100 --no-pager
sudo systemctl reload sysmonitor
sudo systemctl stop sysmonitor
```
