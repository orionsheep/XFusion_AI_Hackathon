# sysmonitor C 版构建基线

## 工作区与源码

- 工作目录：`/home/xfusion/rust-sysmonitor-work`
- 原仓库：`https://atomgit.com/openeuler/sysmonitor.git`
- 拉取结果：AtomGit 拉取成功，源码目录为 `sysmonitor/sysmonitor-1.3.2`
- 源码结构记录：
  - `../baseline_logs/source_tree.txt`
  - `../baseline_logs/root_ls.txt`
  - `../baseline_logs/build_files.txt`
  - `../baseline_logs/config_service_files.txt`

## 源码结构概览

| 类型 | 路径 | 说明 |
|---|---|---|
| 用户态 C 源码 | `sysmonitor-1.3.2/src/*.c` | 主 daemon、配置解析、线程调度、各监控功能 |
| 用户态头文件 | `sysmonitor-1.3.2/src/*.h` | 常量、结构体、模块接口 |
| 内核模块源码 | `sysmonitor-1.3.2/module/*.c` | signal、fd、net device/net route 事件采集，导出 `/proc/sysmonitor` |
| 默认配置 | `sysmonitor-1.3.2/conf/*` | 主配置、各 collector 配置、process/custom 配置模板 |
| systemd service | `sysmonitor-1.3.2/service/sysmonitor.service` | `ExecStart=/usr/bin/sysmonitor --daemon`，reload 发送 `SIGUSR2` |
| CMake | `sysmonitor-1.3.2/CMakeLists.txt`, `sysmonitor-1.3.2/src/CMakeLists.txt` | 用户态程序构建和安装规则 |
| 内核模块 Makefile | `sysmonitor-1.3.2/module/Makefile` | `make -C /lib/modules/$(uname -r)/build ... modules` |
| RPM spec | `sysmonitor-kmod.spec` | openEuler 打包依赖、安装路径、内核模块构建流程 |
| 用户文档 | `docs/zh/sysmonitor_user_guide.md` | 功能、配置、日志示例、systemctl 操作说明 |

## 构建方式

用户态程序使用 CMake 构建：

```sh
cmake -S . -B build
cmake --build build --target sysmonitor
```

`src/CMakeLists.txt` 定义：

- 产物：`sysmonitor`
- 源文件：`common.c custom.c disk.c fsmonitor.c filemonitor.c process.c sys_resources.c sys_event.c sysmonitor.c zombie.c monitor_thread.c`
- 链接库：`boundscheck pthread`
- 安装路径：
  - 二进制：`/usr/bin/sysmonitor`
  - 主配置：`/etc/sysconfig/sysmonitor`
  - 功能配置：`/etc/sysmonitor/*`
  - 自定义配置：`/etc/sysmonitor.d/*`
  - systemd：`/usr/lib/systemd/system/sysmonitor.service`
  - 脚本：`/usr/libexec/sysmonitor/*`
  - IO daemon：`/usr/sbin/iomonitor_daemon`

内核模块使用 `module/Makefile` 构建，产物为 `sysmonitor.ko`，安装到 `/lib/modules/sysmonitor/sysmonitor.ko`。

## 依赖识别

来自 `sysmonitor-kmod.spec` 和真实构建结果：

| 依赖 | 用途 | 当前环境情况 |
|---|---|---|
| `cmake`, `gcc`, `g++`, `make` | 用户态构建 | 已存在 |
| `libboundscheck` / `securec.h` | 安全 C 函数头文件和 `libboundscheck.so` | Ubuntu apt 源无包，已从 `https://atomgit.com/openeuler/libboundscheck.git` 拉取并本地构建 |
| `pthread` | 线程 | glibc 提供 |
| kernel headers | 构建 `sysmonitor.ko` | 存在，但当前 6.17 内核 API 不兼容 |
| `CUnit`, `CUnit-devel` | 测试 | spec 中要求；本阶段只构建用户态目标，未构建测试 |
| `systemd`, `bash`, `dhcp`, `gawk`, `kmod`, `logrotate`, `net-tools`, `which`, `file`, `iotop`, `python3` | 运行/脚本/RPM 运行依赖 | 未完整安装验证 |

## 实际构建记录

| 命令 | 结果 | 日志 |
|---|---|---|
| `cmake -S . -B build` | 成功。输出包含 `rpm: command not found` 和 fuzz engine 缺失警告，不影响用户态配置生成 | `../baseline_logs/cmake_configure.out` |
| `cmake --build build` | 失败。首个错误为 `fatal error: securec.h: No such file or directory` | `../baseline_logs/cmake_build.out` |
| `git clone https://atomgit.com/openeuler/libboundscheck.git` | 成功 | 终端输出 |
| `make` in `libboundscheck` | 成功生成 `lib/libboundscheck.so` | `../baseline_logs/libboundscheck_make.out` |
| `CPATH=... LIBRARY_PATH=... cmake --build build --target sysmonitor` | 成功生成用户态二进制 | `../baseline_logs/cmake_build_sysmonitor_with_local_boundscheck.out` |
| `make` in `sysmonitor-1.3.2/module` | 失败。当前 kernel header 中 `get_file_rcu` 期望 `struct file **`，源码传入 `struct file *`，且 `-Werror` 使其终止 | `../baseline_logs/module_make.out` |
| `DESTDIR=/home/xfusion/rust-sysmonitor-work/install_root cmake --install build` | 成功完成 staging install | `../baseline_logs/cmake_install_destdir.out`, `../baseline_logs/install_tree.txt` |

## 构建产物

- 用户态二进制：`/home/xfusion/rust-sysmonitor-work/sysmonitor/sysmonitor-1.3.2/build/src/sysmonitor`
- 文件类型：`ELF 64-bit LSB pie executable, ARM aarch64`
- 动态库：`libboundscheck.so` 需要通过 `LD_LIBRARY_PATH=/home/xfusion/rust-sysmonitor-work/libboundscheck/lib` 提供
- `ldd` 记录：`../baseline_logs/sysmonitor_ldd_with_local_boundscheck.out`

## 源码修改记录

本阶段没有修改原始 C 源码。构建中产生了 `build/` 和部分 `module/` 编译中间文件；这些是构建产物，不是源码修复。

当前 C 源码没有为了构建做 patch，因此没有 C 源码 diff 需要记录。
