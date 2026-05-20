# Stage 2 Snapshot

## Snapshot purpose

This snapshot captures the completed Stage 2 Rust project skeleton before entering Stage 3A real collector implementation. It provides a safe rollback point for the project structure, CLI, configuration loader, daemon skeleton, event model, collector stubs, AI explain stub, remediation dry-run stub, tests, docs, and systemd service file.

## Project path

`/home/xfusion/rust-sysmonitor-work/rust-sysmonitor-ai`

## Validation commands

- `cargo fmt --check`: passed, no formatter diff reported.
- `cargo build`: passed, dev profile completed.
- `cargo test`: passed, 5 integration tests passed.
- `cargo run -- --help`: passed, CLI lists `run`, `check-config`, `once`, `explain`, and `remediate`.
- `cargo run -- check-config --config ./config/sysmonitor.toml`: passed, configuration is valid.
- `cargo run -- once --collector cpu --config ./config/sysmonitor.toml`: passed, emitted a CPU collector stub JSON event.

## Current capability

- Rust 工程骨架完成。
- CLI 完成。
- 配置加载完成。
- daemon skeleton 完成。
- collector stub 完成。
- AI explain stub 完成。
- remediation dry-run stub 完成。
- 真实 collector 尚未实现。

## Next stage

下一阶段是 Stage 3A：

- CPU collector 读取 `/proc/stat`。
- Memory collector 读取 `/proc/meminfo`。
- Disk collector 使用 `statvfs`。
- Inode collector 使用 `statvfs`。

## Command outputs

### cargo fmt --check

```text
```

### cargo build

```text
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.02s
```

### cargo test

```text
    Finished `test` profile [unoptimized + debuginfo] target(s) in 0.04s
     Running unittests src/lib.rs (target/debug/deps/rust_sysmonitor_ai-84b5b706cbbb9307)

running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

     Running unittests src/main.rs (target/debug/deps/rust_sysmonitor-2302645d49c1fe7a)

running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

     Running tests/unit_cli.rs (target/debug/deps/unit_cli-f3f8550a811d90e6)

running 2 tests
test parses_remediate_dry_run ... ok
test parses_once_command ... ok

test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

     Running tests/unit_config.rs (target/debug/deps/unit_config-f9feea3375e58f08)

running 2 tests
test alarm_must_be_greater_than_resume ... ok
test default_config_file_is_valid ... ok

test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

     Running tests/unit_event_state.rs (target/debug/deps/unit_event_state-f9a20cf86e1fae72)

running 1 test
test threshold_state_machine_alarms_and_recovers ... ok

test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

   Doc-tests rust_sysmonitor_ai

running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

### cargo run -- --help

```text
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.02s
     Running `target/debug/rust-sysmonitor --help`
Rust skeleton for the openEuler sysmonitor rewrite

Usage: rust-sysmonitor <COMMAND>

Commands:
  run
  check-config
  once
  explain
  remediate
  help          Print this message or the help of the given subcommand(s)

Options:
  -h, --help  Print help
```

### check-config

```text
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.03s
     Running `target/debug/rust-sysmonitor check-config --config ./config/sysmonitor.toml`
2026-05-17T07:20:35.110276Z  INFO rust_sysmonitor: configuration is valid
```

### once cpu

```json
[
  {
    "id": "cpu-collector_ready-1779002435",
    "source": "cpu",
    "event_type": "collector_ready",
    "severity": "Info",
    "message": "CPU collector skeleton is ready",
    "metrics": [],
    "evidence": [],
    "timestamp": 1779002435
  }
]
```
