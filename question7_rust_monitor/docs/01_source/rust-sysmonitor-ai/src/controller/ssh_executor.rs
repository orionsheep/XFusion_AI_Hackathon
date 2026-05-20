use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tokio::process::Command;

use crate::controller::config::{SshExecutorConfig, TaskEngineConfig};
use crate::controller::models::HostState;
use crate::controller::task::{RemoteTask, SshExecutionOutput, TaskStatus};
use crate::error::{MonitorError, Result};

#[derive(Debug, Clone)]
pub struct SshExecutor {
    config: SshExecutorConfig,
    task_config: TaskEngineConfig,
}

impl SshExecutor {
    pub fn new(config: SshExecutorConfig, task_config: TaskEngineConfig) -> Self {
        Self {
            config,
            task_config,
        }
    }

    pub async fn execute_task(
        &self,
        task: &RemoteTask,
        host: &HostState,
    ) -> Result<SshExecutionOutput> {
        if !self.config.enabled {
            return Ok(SshExecutionOutput {
                exit_code: None,
                stdout: String::new(),
                stderr: String::new(),
                status: TaskStatus::Rejected,
                message: "ssh executor is disabled".to_string(),
                duration_ms: 0,
                evidence: vec!["ssh_executor.enabled=false".to_string()],
            });
        }

        match task.task_type {
            crate::controller::task::TaskType::WriteFile => {
                self.write_file(
                    &host.ip,
                    &self.config.default_user,
                    &self.config.private_key,
                    task.file_path.as_deref().unwrap_or_default(),
                    task.file_content.as_deref().unwrap_or_default(),
                    task.dry_run,
                )
                .await
            }
            crate::controller::task::TaskType::UploadFile => {
                self.write_file(
                    &host.ip,
                    &self.config.default_user,
                    &self.config.private_key,
                    task.file_path.as_deref().unwrap_or_default(),
                    task.file_content.as_deref().unwrap_or_default(),
                    task.dry_run,
                )
                .await
            }
            crate::controller::task::TaskType::DeployDockerCompose => {
                self.deploy_compose(task, host).await
            }
            _ => {
                let command = task.command.as_deref().ok_or_else(|| {
                    MonitorError::RuntimeError("ssh task command is required".to_string())
                })?;
                self.run_command(
                    &host.ip,
                    &self.config.default_user,
                    &self.config.private_key,
                    command,
                    &task.args,
                    task.timeout_secs,
                    task.dry_run,
                )
                .await
            }
        }
    }

    pub async fn run_command(
        &self,
        host_ip: &str,
        user: &str,
        key: &str,
        command: &str,
        args: &[String],
        timeout_secs: u64,
        dry_run: bool,
    ) -> Result<SshExecutionOutput> {
        let argv = self.ssh_argv(host_ip, user, key, command, args);
        if dry_run {
            return Ok(dry_run_output(argv));
        }
        run_program(
            "ssh",
            &argv[1..],
            timeout_secs,
            self.task_config.max_stdout_bytes,
            self.task_config.max_stderr_bytes,
        )
        .await
    }

    pub async fn upload_file(
        &self,
        host_ip: &str,
        user: &str,
        key: &str,
        local_path: &Path,
        remote_path: &str,
        dry_run: bool,
    ) -> Result<SshExecutionOutput> {
        let argv = self.scp_argv(host_ip, user, key, local_path, remote_path);
        if dry_run {
            return Ok(dry_run_output(argv));
        }
        run_program(
            "scp",
            &argv[1..],
            self.config.command_timeout_secs,
            self.task_config.max_stdout_bytes,
            self.task_config.max_stderr_bytes,
        )
        .await
    }

    pub async fn write_file(
        &self,
        host_ip: &str,
        user: &str,
        key: &str,
        remote_path: &str,
        content: &str,
        dry_run: bool,
    ) -> Result<SshExecutionOutput> {
        if remote_path.trim().is_empty() {
            return Ok(SshExecutionOutput {
                exit_code: None,
                stdout: String::new(),
                stderr: "remote_path is empty".to_string(),
                status: TaskStatus::Failed,
                message: "write_file requires remote_path".to_string(),
                duration_ms: 0,
                evidence: Vec::new(),
            });
        }
        let parent = remote_parent(remote_path);
        let mkdir_args = vec!["-p".to_string(), parent.clone()];
        let mkdir_result = self
            .run_command(
                host_ip,
                user,
                key,
                "mkdir",
                &mkdir_args,
                self.config.command_timeout_secs,
                dry_run,
            )
            .await?;
        if dry_run {
            let mut output = mkdir_result;
            output.stdout.push_str(&format!(
                "\nwrite_file would upload {} bytes to {remote_path}",
                content.len()
            ));
            return Ok(output);
        }
        if !matches!(mkdir_result.status, TaskStatus::Success) {
            return Ok(mkdir_result);
        }
        let local_path = temp_file_for_content(content)?;
        let result = self
            .upload_file(host_ip, user, key, &local_path, remote_path, false)
            .await;
        let _remove_result = std::fs::remove_file(&local_path);
        result
    }

    pub fn ssh_argv(
        &self,
        host_ip: &str,
        user: &str,
        key: &str,
        command: &str,
        args: &[String],
    ) -> Vec<String> {
        let mut argv = vec![
            "ssh".to_string(),
            "-i".to_string(),
            key.to_string(),
            "-o".to_string(),
            format!("ConnectTimeout={}", self.config.connect_timeout_secs),
        ];
        if !self.config.strict_host_key_checking {
            argv.push("-o".to_string());
            argv.push("StrictHostKeyChecking=no".to_string());
            argv.push("-o".to_string());
            argv.push("UserKnownHostsFile=/dev/null".to_string());
        }
        argv.push(format!("{user}@{host_ip}"));
        argv.push("--".to_string());
        argv.push(command.to_string());
        argv.extend(args.iter().cloned());
        argv
    }

    fn scp_argv(
        &self,
        host_ip: &str,
        user: &str,
        key: &str,
        local_path: &Path,
        remote_path: &str,
    ) -> Vec<String> {
        let mut argv = vec![
            "scp".to_string(),
            "-i".to_string(),
            key.to_string(),
            "-o".to_string(),
            format!("ConnectTimeout={}", self.config.connect_timeout_secs),
        ];
        if !self.config.strict_host_key_checking {
            argv.push("-o".to_string());
            argv.push("StrictHostKeyChecking=no".to_string());
            argv.push("-o".to_string());
            argv.push("UserKnownHostsFile=/dev/null".to_string());
        }
        argv.push(local_path.display().to_string());
        argv.push(format!("{user}@{host_ip}:{remote_path}"));
        argv
    }

    async fn deploy_compose(
        &self,
        task: &RemoteTask,
        host: &HostState,
    ) -> Result<SshExecutionOutput> {
        let working_dir = task.working_dir.as_deref().unwrap_or_default();
        let compose_path = task.file_path.as_deref().unwrap_or_default();
        if task.dry_run {
            let mut output = dry_run_output(vec![
                "docker-compose-dry-run".to_string(),
                format!("write {compose_path}"),
                format!("working_dir={working_dir}"),
            ]);
            if let Some(compose_yaml) = &task.compose_yaml {
                output
                    .stdout
                    .push_str(&format!("\ncompose_yaml_bytes={}", compose_yaml.len()));
            }
            if let Some(env_file) = &task.env_file {
                output
                    .stdout
                    .push_str(&format!("\nenv_file_bytes={}", env_file.len()));
            }
            return Ok(output);
        }

        if let Some(compose_yaml) = &task.compose_yaml {
            let write_result = self
                .write_file(
                    &host.ip,
                    &self.config.default_user,
                    &self.config.private_key,
                    compose_path,
                    compose_yaml,
                    false,
                )
                .await?;
            if !matches!(write_result.status, TaskStatus::Success) {
                return Ok(write_result);
            }
        }
        if let Some(env_file) = &task.env_file {
            let env_path = format!("{working_dir}/.env");
            let write_result = self
                .write_file(
                    &host.ip,
                    &self.config.default_user,
                    &self.config.private_key,
                    &env_path,
                    env_file,
                    false,
                )
                .await?;
            if !matches!(write_result.status, TaskStatus::Success) {
                return Ok(write_result);
            }
        }
        let command = task.command.as_deref().unwrap_or("docker");
        self.run_command(
            &host.ip,
            &self.config.default_user,
            &self.config.private_key,
            command,
            &task.args,
            task.timeout_secs,
            false,
        )
        .await
    }
}

async fn run_program(
    program: &str,
    args: &[String],
    timeout_secs: u64,
    max_stdout_bytes: usize,
    max_stderr_bytes: usize,
) -> Result<SshExecutionOutput> {
    let started = Instant::now();
    let mut command = Command::new(program);
    command.args(args);
    command.kill_on_drop(true);
    let output_future = command.output();
    match tokio::time::timeout(Duration::from_secs(timeout_secs), output_future).await {
        Ok(Ok(output)) => {
            let status = if output.status.success() {
                TaskStatus::Success
            } else {
                TaskStatus::Failed
            };
            Ok(SshExecutionOutput {
                exit_code: output.status.code(),
                stdout: truncate_bytes(&String::from_utf8_lossy(&output.stdout), max_stdout_bytes),
                stderr: truncate_bytes(&String::from_utf8_lossy(&output.stderr), max_stderr_bytes),
                status,
                message: format!("{program} exited with status {}", output.status),
                duration_ms: started.elapsed().as_millis(),
                evidence: vec![
                    format!("program={program}"),
                    format!("args={}", args.join(" ")),
                ],
            })
        }
        Ok(Err(err)) => Err(MonitorError::RuntimeError(format!(
            "failed to run {program}: {err}"
        ))),
        Err(_) => Ok(SshExecutionOutput {
            exit_code: None,
            stdout: String::new(),
            stderr: format!("command timed out after {timeout_secs}s"),
            status: TaskStatus::TimedOut,
            message: "ssh executor timeout".to_string(),
            duration_ms: started.elapsed().as_millis(),
            evidence: vec![
                format!("program={program}"),
                format!("timeout_secs={timeout_secs}"),
            ],
        }),
    }
}

fn dry_run_output(argv: Vec<String>) -> SshExecutionOutput {
    SshExecutionOutput {
        exit_code: None,
        stdout: format!("would_execute={}", argv.join(" ")),
        stderr: String::new(),
        status: TaskStatus::Success,
        message: "dry-run requested; command was not executed".to_string(),
        duration_ms: 0,
        evidence: vec![
            "dry_run=true".to_string(),
            format!("argv={}", argv.join(" ")),
        ],
    }
}

pub fn truncate_bytes(value: &str, max_bytes: usize) -> String {
    if value.len() <= max_bytes {
        return value.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}...[truncated]", &value[..end])
}

fn temp_file_for_content(content: &str) -> Result<PathBuf> {
    let path =
        std::env::temp_dir().join(format!("rust-sysmonitor-task-{}.tmp", uuid::Uuid::new_v4()));
    std::fs::write(&path, content)?;
    Ok(path)
}

fn remote_parent(remote_path: &str) -> String {
    match Path::new(remote_path).parent() {
        Some(parent) => parent.display().to_string(),
        None => "/tmp".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::controller::config::{SshExecutorConfig, TaskEngineConfig};

    fn executor() -> SshExecutor {
        SshExecutor::new(SshExecutorConfig::default(), TaskEngineConfig::default())
    }

    #[tokio::test]
    async fn dry_run_does_not_execute() {
        let result = executor()
            .run_command(
                "127.0.0.1",
                "xfusion",
                "/tmp/key",
                "echo",
                &["hello".to_string()],
                1,
                true,
            )
            .await
            .expect("dry-run");
        assert!(result.stdout.contains("would_execute"));
        assert_eq!(result.exit_code, None);
    }

    #[test]
    fn ssh_command_is_arrayized() {
        let argv = executor().ssh_argv(
            "127.0.0.1",
            "xfusion",
            "/tmp/key",
            "bash -c",
            &["echo unsafe".to_string()],
        );
        assert!(argv.contains(&"--".to_string()));
        assert!(argv.contains(&"bash -c".to_string()));
    }

    #[test]
    fn truncates_stdout_and_stderr() {
        let truncated = truncate_bytes("abcdef", 3);
        assert_eq!(truncated, "abc...[truncated]");
    }
}
