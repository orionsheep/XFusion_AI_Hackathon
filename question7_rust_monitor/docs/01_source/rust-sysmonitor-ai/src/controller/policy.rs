use crate::controller::config::ControllerConfigFile;
use crate::controller::models::HostState;
use crate::controller::task::{PermissionMode, PolicyDecision, RemoteTask, TaskRisk, TaskType};

pub fn validate_task(
    task: &RemoteTask,
    host: Option<&HostState>,
    config: &ControllerConfigFile,
) -> PolicyDecision {
    let mut safety_checks = base_safety_checks(task, config);
    let mode = task.permission_mode.clone();
    let normalized_command = normalized_command(task);
    let risk = inferred_risk(task);

    if host.is_none() && !matches!(task.executor, crate::controller::task::ExecutorKind::Ssh) {
        return reject(
            mode,
            risk,
            normalized_command,
            safety_checks,
            "host is not registered and agent executor cannot be assigned",
        );
    }

    if is_dangerous_task(task) && !matches!(mode, PermissionMode::Danger) {
        return reject(
            mode,
            TaskRisk::Critical,
            normalized_command,
            safety_checks,
            "dangerous command pattern is not allowed outside danger mode",
        );
    }

    match mode {
        PermissionMode::Safe => {
            if !task.dry_run {
                return reject(
                    PermissionMode::Safe,
                    risk,
                    normalized_command,
                    safety_checks,
                    "safe mode only allows dry-run tasks",
                );
            }
            safety_checks.push("safe mode: no remote mutation will be executed".to_string());
            safety_checks
                .push("safe mode: ssh, compose, and systemd tasks are dry-run only".to_string());
            allow(
                PermissionMode::Safe,
                risk,
                normalized_command,
                safety_checks,
                "safe mode dry-run accepted",
            )
        }
        PermissionMode::Ops => {
            validate_ops_task(task, risk, normalized_command, safety_checks, config)
        }
        PermissionMode::Danger => {
            if !task.confirm_danger {
                return reject(
                    PermissionMode::Danger,
                    TaskRisk::Critical,
                    normalized_command,
                    safety_checks,
                    "danger mode requires confirm_danger=true",
                );
            }
            safety_checks.push("danger mode: explicit confirm_danger was provided".to_string());
            safety_checks
                .push("danger mode: full audit log is required for this action".to_string());
            allow(
                PermissionMode::Danger,
                TaskRisk::Critical,
                normalized_command,
                safety_checks,
                "danger mode confirmed; task accepted for lab execution",
            )
        }
    }
}

fn validate_ops_task(
    task: &RemoteTask,
    risk: TaskRisk,
    normalized_command: Option<String>,
    mut safety_checks: Vec<String>,
    config: &ControllerConfigFile,
) -> PolicyDecision {
    if task.dry_run {
        safety_checks.push("ops mode dry-run: command will not be executed".to_string());
        return allow(
            PermissionMode::Ops,
            risk,
            normalized_command,
            safety_checks,
            "ops mode dry-run accepted",
        );
    }

    if !config.security.allow_execute || config.security.dry_run_only {
        return reject(
            PermissionMode::Ops,
            risk,
            normalized_command,
            safety_checks,
            "controller configuration does not allow real execution",
        );
    }

    match task.task_type {
        TaskType::WriteFile | TaskType::UploadFile | TaskType::DeployStaticSite => {
            let path = match task.file_path.as_deref() {
                Some(path) => path,
                None => {
                    return reject(
                        PermissionMode::Ops,
                        risk,
                        normalized_command,
                        safety_checks,
                        "file task requires file_path",
                    );
                }
            };
            if !is_path_under_allowed_deployment_dir(path, config) {
                return reject(
                    PermissionMode::Ops,
                    TaskRisk::High,
                    normalized_command,
                    safety_checks,
                    "ops mode only writes under controlled deployment directories",
                );
            }
            safety_checks.push(format!("ops mode: file path is controlled: {path}"));
            allow(
                PermissionMode::Ops,
                risk,
                normalized_command,
                safety_checks,
                "ops mode controlled file operation accepted",
            )
        }
        TaskType::DeployDockerCompose => {
            validate_ops_compose(task, risk, normalized_command, safety_checks, config)
        }
        TaskType::DeploySystemdService => {
            let service_name = task.service_name.as_deref().unwrap_or_default();
            if !is_allowed_service(service_name, config) {
                return reject(
                    PermissionMode::Ops,
                    TaskRisk::High,
                    normalized_command,
                    safety_checks,
                    "ops mode only allows systemctl for allowlisted service prefixes",
                );
            }
            if !is_systemctl_command(task) {
                return reject(
                    PermissionMode::Ops,
                    TaskRisk::High,
                    normalized_command,
                    safety_checks,
                    "systemd deployment task must use systemctl with controlled args",
                );
            }
            safety_checks.push(format!(
                "ops mode: service name is allowlisted: {service_name}"
            ));
            allow(
                PermissionMode::Ops,
                risk,
                normalized_command,
                safety_checks,
                "ops mode systemd operation accepted",
            )
        }
        TaskType::HealthCheck | TaskType::RunCommand | TaskType::SshCommand => {
            if !is_readonly_or_deploy_command(task, config) {
                return reject(
                    PermissionMode::Ops,
                    TaskRisk::High,
                    normalized_command,
                    safety_checks,
                    "ops mode command is not in the controlled command allowlist",
                );
            }
            safety_checks.push(
                "ops mode: command is constrained to health/deployment allowlist".to_string(),
            );
            allow(
                PermissionMode::Ops,
                risk,
                normalized_command,
                safety_checks,
                "ops mode command accepted",
            )
        }
        TaskType::DeployAppTemplate | TaskType::Rollback | TaskType::Batch => {
            safety_checks.push(
                "ops mode: orchestration task is controlled by deployment engine".to_string(),
            );
            allow(
                PermissionMode::Ops,
                risk,
                normalized_command,
                safety_checks,
                "ops mode orchestration task accepted",
            )
        }
    }
}

fn validate_ops_compose(
    task: &RemoteTask,
    risk: TaskRisk,
    normalized_command: Option<String>,
    mut safety_checks: Vec<String>,
    config: &ControllerConfigFile,
) -> PolicyDecision {
    let working_dir = match task.working_dir.as_deref() {
        Some(working_dir) => working_dir,
        None => {
            return reject(
                PermissionMode::Ops,
                risk,
                normalized_command,
                safety_checks,
                "docker compose task requires working_dir",
            );
        }
    };
    if !working_dir.starts_with(&config.deployment.compose_dir) {
        return reject(
            PermissionMode::Ops,
            TaskRisk::High,
            normalized_command,
            safety_checks,
            "docker compose working_dir must be under deployment.compose_dir",
        );
    }
    if let Some(compose_yaml) = &task.compose_yaml {
        if let Some(reason) = compose_security_violation(compose_yaml) {
            return reject(
                PermissionMode::Ops,
                TaskRisk::Critical,
                normalized_command,
                safety_checks,
                reason,
            );
        }
    }
    if !is_docker_compose_command(task) {
        return reject(
            PermissionMode::Ops,
            TaskRisk::High,
            normalized_command,
            safety_checks,
            "ops mode only allows docker compose operations in controlled directories",
        );
    }
    safety_checks.push(format!(
        "ops mode: compose working_dir is controlled: {working_dir}"
    ));
    safety_checks.push("ops mode: compose file passed static safety checks".to_string());
    allow(
        PermissionMode::Ops,
        risk,
        normalized_command,
        safety_checks,
        "ops mode docker compose task accepted",
    )
}

pub fn is_dangerous_task(task: &RemoteTask) -> bool {
    let command_line = normalized_command(task)
        .unwrap_or_default()
        .to_ascii_lowercase();
    let file_path = task
        .file_path
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let script = task
        .script
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let combined = format!("{command_line} {file_path} {script}");
    combined.contains("rm -rf /")
        || combined.contains("curl | bash")
        || combined.contains("curl|bash")
        || combined.contains("wget | bash")
        || combined.contains("wget|bash")
        || combined.contains("kill -9")
        || combined.contains("pkill")
        || combined.contains(" ip link ")
        || combined.contains("/etc/ssh")
        || combined.contains("sudoers")
        || combined.contains("chmod 777 /")
        || combined.contains("bash -c")
        || combined.contains("sh -c")
        || combined.contains("privileged: true")
        || combined.contains("/var/run/docker.sock")
        || combined.contains("network_mode: host")
        || combined.contains("pid: host")
        || combined.contains("ipc: host")
}

pub fn compose_security_violation(compose_yaml: &str) -> Option<&'static str> {
    let lower = compose_yaml.to_ascii_lowercase();
    if lower.contains("privileged: true") {
        return Some("docker compose privileged containers are rejected");
    }
    if lower.contains("/var/run/docker.sock") {
        return Some("docker compose cannot mount docker.sock");
    }
    if lower.contains("network_mode: host") {
        return Some("docker compose host networking requires danger mode");
    }
    if lower.contains("pid: host") || lower.contains("ipc: host") {
        return Some("docker compose host pid/ipc namespaces are rejected");
    }
    for line in lower.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("- /:") || trimmed == "- /" || trimmed.contains("source: / ") {
            return Some("docker compose cannot mount host root");
        }
    }
    None
}

fn base_safety_checks(task: &RemoteTask, config: &ControllerConfigFile) -> Vec<String> {
    vec![
        format!("permission_mode={:?}", task.permission_mode),
        format!("dry_run={}", task.dry_run),
        format!("executor={:?}", task.executor),
        format!("controller.dry_run_only={}", config.security.dry_run_only),
        "all actions produce an audit log entry".to_string(),
        "ssh and command execution use argv arrays, not shell string concatenation".to_string(),
    ]
}

fn is_path_under_allowed_deployment_dir(path: &str, config: &ControllerConfigFile) -> bool {
    path.starts_with(&config.deployment.base_dir)
        || path.starts_with("/tmp/rust-sysmonitor-demo/")
        || path.starts_with("/home/xfusion/rust-sysmonitor-deploy/")
}

fn is_allowed_service(service_name: &str, config: &ControllerConfigFile) -> bool {
    service_name.starts_with(&config.deployment.demo_service_prefix)
        || service_name.starts_with(&config.deployment.app_service_prefix)
}

fn is_systemctl_command(task: &RemoteTask) -> bool {
    task.command.as_deref() == Some("systemctl")
        && task.args.iter().any(|arg| {
            matches!(
                arg.as_str(),
                "start" | "stop" | "restart" | "reload" | "status" | "is-active"
            )
        })
}

fn is_docker_compose_command(task: &RemoteTask) -> bool {
    task.command.as_deref() == Some("docker")
        && task.args.first().map(|arg| arg.as_str()) == Some("compose")
        && task
            .args
            .iter()
            .any(|arg| matches!(arg.as_str(), "up" | "down" | "ps" | "logs"))
}

fn is_readonly_or_deploy_command(task: &RemoteTask, config: &ControllerConfigFile) -> bool {
    let command = task.command.as_deref().unwrap_or_default();
    match command {
        "ls" | "cat" | "test" | "curl" | "mkdir" | "cp" | "python3" | "uvicorn" | "celery" => true,
        "docker" => {
            is_docker_compose_command(task)
                && task
                    .working_dir
                    .as_deref()
                    .is_some_and(|dir| dir.starts_with(&config.deployment.compose_dir))
        }
        "systemctl" => task
            .service_name
            .as_deref()
            .is_some_and(|service| is_allowed_service(service, config)),
        _ => false,
    }
}

fn normalized_command(task: &RemoteTask) -> Option<String> {
    task.command.as_ref().map(|command| {
        let mut parts = Vec::with_capacity(task.args.len() + 1);
        parts.push(command.clone());
        parts.extend(task.args.clone());
        parts.join(" ")
    })
}

fn inferred_risk(task: &RemoteTask) -> TaskRisk {
    if is_dangerous_task(task) {
        return TaskRisk::Critical;
    }
    match task.task_type {
        TaskType::DeployDockerCompose | TaskType::DeploySystemdService | TaskType::Rollback => {
            TaskRisk::Medium
        }
        TaskType::SshCommand | TaskType::RunCommand => TaskRisk::Medium,
        TaskType::UploadFile | TaskType::WriteFile | TaskType::DeployStaticSite => TaskRisk::Low,
        TaskType::DeployAppTemplate | TaskType::Batch => TaskRisk::Medium,
        TaskType::HealthCheck => TaskRisk::Low,
    }
}

fn allow(
    mode: PermissionMode,
    risk: TaskRisk,
    normalized_command: Option<String>,
    safety_checks: Vec<String>,
    reason: impl Into<String>,
) -> PolicyDecision {
    PolicyDecision {
        allowed: true,
        reason: reason.into(),
        safety_checks,
        normalized_command,
        risk,
        mode,
    }
}

fn reject(
    mode: PermissionMode,
    risk: TaskRisk,
    normalized_command: Option<String>,
    safety_checks: Vec<String>,
    reason: impl Into<String>,
) -> PolicyDecision {
    PolicyDecision {
        allowed: false,
        reason: reason.into(),
        safety_checks,
        normalized_command,
        risk,
        mode,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::controller::config::ControllerConfigFile;
    use crate::controller::task::{CreateTaskRequest, ExecutorKind, RemoteTask};

    fn task(command: &str, args: Vec<&str>, mode: PermissionMode, dry_run: bool) -> RemoteTask {
        let selected_mode = mode.clone();
        RemoteTask::from_request(
            CreateTaskRequest {
                host_id: "vm-1".to_string(),
                executor: ExecutorKind::Ssh,
                task_type: TaskType::SshCommand,
                title: None,
                description: None,
                command: Some(command.to_string()),
                args: args.into_iter().map(str::to_string).collect(),
                script: None,
                file_path: None,
                file_content: None,
                compose_yaml: None,
                env_file: None,
                service_name: None,
                working_dir: None,
                timeout_secs: None,
                dry_run,
                confirm_danger: false,
                permission_mode: Some(mode),
                risk: None,
                created_by: None,
                metadata: Default::default(),
            },
            selected_mode,
            60,
        )
    }

    #[test]
    fn safe_mode_rejects_real_execute() {
        let config = ControllerConfigFile::default();
        let task = task("ls", vec!["/tmp"], PermissionMode::Safe, false);
        let decision = validate_task(&task, None, &config);
        assert!(!decision.allowed);
    }

    #[test]
    fn ops_mode_allows_controlled_write_and_rejects_ssh_path() {
        let mut config = ControllerConfigFile::default();
        config.security.permission_mode = PermissionMode::Ops;
        config.security.allow_execute = true;
        config.security.dry_run_only = false;
        let mut request = CreateTaskRequest {
            host_id: "vm-1".to_string(),
            executor: ExecutorKind::Ssh,
            task_type: TaskType::WriteFile,
            title: None,
            description: None,
            command: None,
            args: Vec::new(),
            script: None,
            file_path: Some("/opt/sysmonitor-deploy/demo/file.txt".to_string()),
            file_content: Some("ok".to_string()),
            compose_yaml: None,
            env_file: None,
            service_name: None,
            working_dir: None,
            timeout_secs: None,
            dry_run: false,
            confirm_danger: false,
            permission_mode: Some(PermissionMode::Ops),
            risk: None,
            created_by: None,
            metadata: Default::default(),
        };
        let allowed = RemoteTask::from_request(request.clone(), PermissionMode::Ops, 60);
        assert!(validate_task(&allowed, None, &config).allowed);
        request.file_path = Some("/etc/ssh/sshd_config".to_string());
        let rejected = RemoteTask::from_request(request, PermissionMode::Ops, 60);
        assert!(!validate_task(&rejected, None, &config).allowed);
    }

    #[test]
    fn danger_mode_requires_confirmation() {
        let config = ControllerConfigFile::default();
        let mut task = task("rm", vec!["-rf", "/"], PermissionMode::Danger, false);
        assert!(!validate_task(&task, None, &config).allowed);
        task.confirm_danger = true;
        assert!(validate_task(&task, None, &config).allowed);
    }

    #[test]
    fn rejects_common_danger_patterns() {
        let config = ControllerConfigFile::default();
        for (command, args) in [
            ("rm", vec!["-rf", "/"]),
            ("bash", vec!["-c", "echo bad"]),
            ("kill", vec!["-9", "1"]),
            (
                "curl",
                vec!["http://example.invalid/install.sh", "|", "bash"],
            ),
        ] {
            let task = task(command, args, PermissionMode::Ops, false);
            assert!(!validate_task(&task, None, &config).allowed);
        }
    }

    #[test]
    fn docker_compose_security_checks_work() {
        assert!(compose_security_violation("services:\n  app:\n    privileged: true\n").is_some());
        assert!(
            compose_security_violation(
                "services:\n  app:\n    volumes:\n      - /var/run/docker.sock:/sock\n"
            )
            .is_some()
        );
        assert!(compose_security_violation("services:\n  app:\n    image: busybox\n").is_none());
    }
}
