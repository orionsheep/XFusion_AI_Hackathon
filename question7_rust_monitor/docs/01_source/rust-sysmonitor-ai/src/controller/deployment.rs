use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::controller::task::{
    CreateTaskRequest, ExecutorKind, PermissionMode, RemoteTask, TaskStatus, TaskType, new_id,
    now_string,
};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum DeploymentStatus {
    Pending,
    DryRun,
    Running,
    Success,
    Failed,
    Rejected,
    RolledBack,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum DeploymentMethod {
    DockerCompose,
    Systemd,
    StaticFile,
    Marker,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum HealthCheckType {
    Http,
    Tcp,
    Command,
    Systemd,
    Docker,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TemplateVariable {
    pub name: String,
    pub description: String,
    pub default_value: String,
    pub required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HealthCheckSpec {
    pub check_type: HealthCheckType,
    pub target: String,
    pub expected: String,
    pub timeout_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeploymentServiceSpec {
    pub service_name: String,
    pub service_type: String,
    pub target_role: String,
    pub target_hosts: Vec<String>,
    pub deployment_method: DeploymentMethod,
    pub artifacts: Vec<String>,
    pub env: BTreeMap<String, String>,
    pub ports: Vec<u16>,
    pub depends_on: Vec<String>,
    pub health_check: Option<HealthCheckSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeploymentTemplate {
    pub template_id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub services: Vec<DeploymentServiceSpec>,
    pub variables: Vec<TemplateVariable>,
    pub default_placement: BTreeMap<String, Vec<String>>,
    pub health_checks: Vec<HealthCheckSpec>,
    pub rollback_strategy: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeploymentStep {
    pub step_id: String,
    pub service_name: String,
    pub host_id: String,
    pub task_ids: Vec<String>,
    pub depends_on_steps: Vec<String>,
    pub status: TaskStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeploymentPlan {
    pub deployment_id: String,
    pub template_id: String,
    pub name: String,
    pub description: String,
    pub target_hosts: Vec<String>,
    pub steps: Vec<DeploymentStep>,
    pub tasks: Vec<RemoteTask>,
    pub dry_run: bool,
    pub status: DeploymentStatus,
    pub created_at: String,
    pub finished_at: Option<String>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeploymentFromTemplateRequest {
    pub template_id: String,
    pub name: Option<String>,
    #[serde(default)]
    pub variables: BTreeMap<String, String>,
    #[serde(default)]
    pub target_overrides: BTreeMap<String, Vec<String>>,
    #[serde(default = "default_true")]
    pub dry_run: bool,
    pub executor: Option<ExecutorKind>,
    pub permission_mode: Option<PermissionMode>,
    #[serde(default)]
    pub confirm_danger: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeploymentListResponse {
    pub deployments: Vec<DeploymentPlan>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeploymentTemplateListResponse {
    pub templates: Vec<DeploymentTemplate>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeploymentActionResponse {
    pub deployment: DeploymentPlan,
    pub message: String,
}

fn default_true() -> bool {
    true
}

pub fn builtin_templates() -> Vec<DeploymentTemplate> {
    let primary = fastapi_celery_redis_postgres_template(
        "fastapi-celery-redis-postgres",
        "FastAPI + Celery + Redis + PostgreSQL",
    );
    let nginx_alias = fastapi_celery_redis_postgres_template(
        "nginx-api-worker-redis-postgres",
        "Nginx + API + Worker + Redis + PostgreSQL",
    );
    let frontend_alias = fastapi_celery_redis_postgres_template(
        "frontend-backend-queue-db",
        "Frontend + Backend + Queue + Database",
    );
    vec![primary, nginx_alias, frontend_alias]
}

pub fn find_template(template_id: &str) -> Option<DeploymentTemplate> {
    builtin_templates()
        .into_iter()
        .find(|template| template.template_id == template_id)
}

pub fn plan_from_template(
    template: &DeploymentTemplate,
    request: DeploymentFromTemplateRequest,
    mode: PermissionMode,
    default_timeout_secs: u64,
) -> DeploymentPlan {
    let deployment_id = new_id("deployment");
    let executor = request.executor.unwrap_or(ExecutorKind::Ssh);
    let name = request
        .name
        .unwrap_or_else(|| format!("{} dry-run", template.name));
    let mut target_hosts = Vec::new();
    let mut steps = Vec::new();
    let mut tasks = Vec::new();
    let project = request
        .variables
        .get("project")
        .cloned()
        .unwrap_or_else(|| "fastapi-celery-demo".to_string());

    for service in &template.services {
        let hosts = request
            .target_overrides
            .get(&service.service_name)
            .cloned()
            .unwrap_or_else(|| service.target_hosts.clone());
        for host_id in hosts {
            if !target_hosts.contains(&host_id) {
                target_hosts.push(host_id.clone());
            }
            let mut task_ids = Vec::new();
            let service_tasks = tasks_for_service(
                &deployment_id,
                &project,
                service,
                &host_id,
                executor.clone(),
                mode.clone(),
                request.dry_run,
                request.confirm_danger,
                default_timeout_secs,
            );
            for task in service_tasks {
                task_ids.push(task.task_id.clone());
                tasks.push(task);
            }
            let depends_on_steps = service
                .depends_on
                .iter()
                .map(|dependency| format!("{deployment_id}-{dependency}"))
                .collect();
            steps.push(DeploymentStep {
                step_id: format!("{}-{}", deployment_id, service.service_name),
                service_name: service.service_name.clone(),
                host_id,
                task_ids,
                depends_on_steps,
                status: TaskStatus::Pending,
            });
        }
    }

    DeploymentPlan {
        deployment_id,
        template_id: template.template_id.clone(),
        name,
        description: template.description.clone(),
        target_hosts,
        steps,
        tasks,
        dry_run: request.dry_run,
        status: if request.dry_run {
            DeploymentStatus::DryRun
        } else {
            DeploymentStatus::Pending
        },
        created_at: now_string(),
        finished_at: None,
        summary: format!(
            "Generated {} task(s) from template {}",
            template.services.len(),
            template.template_id
        ),
    }
}

fn tasks_for_service(
    deployment_id: &str,
    project: &str,
    service: &DeploymentServiceSpec,
    host_id: &str,
    executor: ExecutorKind,
    mode: PermissionMode,
    dry_run: bool,
    confirm_danger: bool,
    timeout_secs: u64,
) -> Vec<RemoteTask> {
    let base_dir = format!("/opt/sysmonitor-deploy/compose/{project}");
    let service_dir = format!("{base_dir}/{}", service.service_name);
    let mut tasks = Vec::new();

    match service.deployment_method {
        DeploymentMethod::DockerCompose => {
            tasks.push(task_from_request(CreateTaskRequest {
                host_id: host_id.to_string(),
                executor: executor.clone(),
                task_type: TaskType::DeployDockerCompose,
                title: Some(format!("deploy compose {}", service.service_name)),
                description: Some(format!("compose deployment for {}", service.service_type)),
                command: Some("docker".to_string()),
                args: vec![
                    "compose".to_string(),
                    "-f".to_string(),
                    format!("{service_dir}/docker-compose.yml"),
                    "up".to_string(),
                    "-d".to_string(),
                ],
                script: None,
                file_path: Some(format!("{service_dir}/docker-compose.yml")),
                file_content: None,
                compose_yaml: Some(compose_yaml_for_service(service, project)),
                env_file: Some(env_file_for_service(service)),
                service_name: Some(service.service_name.clone()),
                working_dir: Some(service_dir.clone()),
                timeout_secs: Some(timeout_secs),
                dry_run,
                confirm_danger,
                permission_mode: Some(mode.clone()),
                risk: None,
                created_by: Some(format!("deployment:{deployment_id}")),
                metadata: BTreeMap::new(),
            }));
        }
        DeploymentMethod::Systemd | DeploymentMethod::StaticFile | DeploymentMethod::Marker => {
            tasks.push(task_from_request(CreateTaskRequest {
                host_id: host_id.to_string(),
                executor: executor.clone(),
                task_type: TaskType::WriteFile,
                title: Some(format!("write demo artifact {}", service.service_name)),
                description: Some("write controlled deployment demo file".to_string()),
                command: None,
                args: Vec::new(),
                script: None,
                file_path: Some(format!(
                    "/opt/sysmonitor-deploy/{project}/{}.txt",
                    service.service_name
                )),
                file_content: Some(format!(
                    "service={} type={} deployment={deployment_id}\n",
                    service.service_name, service.service_type
                )),
                compose_yaml: None,
                env_file: None,
                service_name: Some(service.service_name.clone()),
                working_dir: Some(format!("/opt/sysmonitor-deploy/{project}")),
                timeout_secs: Some(timeout_secs),
                dry_run,
                confirm_danger,
                permission_mode: Some(mode.clone()),
                risk: None,
                created_by: Some(format!("deployment:{deployment_id}")),
                metadata: BTreeMap::new(),
            }));
            tasks.push(task_from_request(CreateTaskRequest {
                host_id: host_id.to_string(),
                executor: executor.clone(),
                task_type: TaskType::DeploySystemdService,
                title: Some(format!("deploy service {}", service.service_name)),
                description: Some("controlled systemd demo service".to_string()),
                command: Some("systemctl".to_string()),
                args: vec![
                    "restart".to_string(),
                    format!("rust-sysmonitor-demo-{}.service", service.service_name),
                ],
                script: None,
                file_path: None,
                file_content: None,
                compose_yaml: None,
                env_file: None,
                service_name: Some(format!(
                    "rust-sysmonitor-demo-{}.service",
                    service.service_name
                )),
                working_dir: Some(format!("/opt/sysmonitor-deploy/{project}")),
                timeout_secs: Some(timeout_secs),
                dry_run,
                confirm_danger,
                permission_mode: Some(mode.clone()),
                risk: None,
                created_by: Some(format!("deployment:{deployment_id}")),
                metadata: BTreeMap::new(),
            }));
        }
    }

    if let Some(check) = &service.health_check {
        tasks.push(task_from_request(CreateTaskRequest {
            host_id: host_id.to_string(),
            executor: executor.clone(),
            task_type: TaskType::HealthCheck,
            title: Some(format!("health check {}", service.service_name)),
            description: Some(format!("{:?} health check", check.check_type)),
            command: Some(command_for_health_check(check)),
            args: args_for_health_check(check),
            script: None,
            file_path: None,
            file_content: None,
            compose_yaml: None,
            env_file: None,
            service_name: Some(service.service_name.clone()),
            working_dir: Some(service_dir),
            timeout_secs: Some(check.timeout_secs),
            dry_run,
            confirm_danger,
            permission_mode: Some(mode),
            risk: None,
            created_by: Some(format!("deployment:{deployment_id}")),
            metadata: BTreeMap::new(),
        }));
    }

    tasks
}

fn task_from_request(request: CreateTaskRequest) -> RemoteTask {
    let mode = request.permission_mode.clone().unwrap_or_default();
    let timeout = request.timeout_secs.unwrap_or(60);
    RemoteTask::from_request(request, mode, timeout)
}

fn fastapi_celery_redis_postgres_template(template_id: &str, name: &str) -> DeploymentTemplate {
    let mut placement = BTreeMap::new();
    placement.insert(
        "nginx".to_string(),
        vec!["vm-web-1".to_string(), "vm-web-2".to_string()],
    );
    placement.insert("api".to_string(), vec!["vm-app-1".to_string()]);
    placement.insert("worker".to_string(), vec!["vm-app-2".to_string()]);
    placement.insert("postgres".to_string(), vec!["vm-db-1".to_string()]);
    placement.insert("redis".to_string(), vec!["vm-cache-1".to_string()]);
    placement.insert("queue-marker".to_string(), vec!["vm-queue-1".to_string()]);

    let services = vec![
        service(
            "postgres",
            "postgres",
            "database-primary",
            vec!["vm-db-1"],
            DeploymentMethod::DockerCompose,
            vec![],
            vec![5432],
            HealthCheckSpec {
                check_type: HealthCheckType::Tcp,
                target: "127.0.0.1:5432".to_string(),
                expected: "open".to_string(),
                timeout_secs: 5,
            },
        ),
        service(
            "redis",
            "redis",
            "cache-primary",
            vec!["vm-cache-1"],
            DeploymentMethod::DockerCompose,
            vec!["postgres"],
            vec![6379],
            HealthCheckSpec {
                check_type: HealthCheckType::Tcp,
                target: "127.0.0.1:6379".to_string(),
                expected: "open".to_string(),
                timeout_secs: 5,
            },
        ),
        service(
            "api",
            "fastapi",
            "app-api",
            vec!["vm-app-1"],
            DeploymentMethod::Systemd,
            vec!["postgres", "redis"],
            vec![8000],
            HealthCheckSpec {
                check_type: HealthCheckType::Http,
                target: "http://127.0.0.1:8000/health".to_string(),
                expected: "ok".to_string(),
                timeout_secs: 5,
            },
        ),
        service(
            "worker",
            "celery",
            "app-worker",
            vec!["vm-app-2"],
            DeploymentMethod::Systemd,
            vec!["redis", "api"],
            Vec::new(),
            HealthCheckSpec {
                check_type: HealthCheckType::Command,
                target: "test -f /opt/sysmonitor-deploy/fastapi-celery-demo/worker.heartbeat"
                    .to_string(),
                expected: "exit_code=0".to_string(),
                timeout_secs: 5,
            },
        ),
        service(
            "nginx",
            "nginx",
            "web",
            vec!["vm-web-1", "vm-web-2"],
            DeploymentMethod::Systemd,
            vec!["api"],
            vec![80],
            HealthCheckSpec {
                check_type: HealthCheckType::Http,
                target: "http://127.0.0.1/".to_string(),
                expected: "200".to_string(),
                timeout_secs: 5,
            },
        ),
        service(
            "queue-marker",
            "worker",
            "message-queue",
            vec!["vm-queue-1"],
            DeploymentMethod::Marker,
            vec!["redis"],
            Vec::new(),
            HealthCheckSpec {
                check_type: HealthCheckType::Command,
                target: "test -f /opt/sysmonitor-deploy/fastapi-celery-demo/queue-marker.txt"
                    .to_string(),
                expected: "exit_code=0".to_string(),
                timeout_secs: 5,
            },
        ),
    ];

    let health_checks = services
        .iter()
        .filter_map(|service| service.health_check.clone())
        .collect();

    DeploymentTemplate {
        template_id: template_id.to_string(),
        name: name.to_string(),
        description: "Deploy a controlled distributed demo: Nginx, FastAPI, Celery worker, Redis, and PostgreSQL.".to_string(),
        version: "1.0.0".to_string(),
        services,
        variables: vec![TemplateVariable {
            name: "project".to_string(),
            description: "Deployment project directory name.".to_string(),
            default_value: "fastapi-celery-demo".to_string(),
            required: false,
        }],
        default_placement: placement,
        health_checks,
        rollback_strategy: "Stage 6 records rollback tasks and keeps rollback as a controlled stub unless an Ops-mode allowlisted action is selected.".to_string(),
    }
}

fn service(
    service_name: &str,
    service_type: &str,
    target_role: &str,
    hosts: Vec<&str>,
    method: DeploymentMethod,
    depends_on: Vec<&str>,
    ports: Vec<u16>,
    health_check: HealthCheckSpec,
) -> DeploymentServiceSpec {
    DeploymentServiceSpec {
        service_name: service_name.to_string(),
        service_type: service_type.to_string(),
        target_role: target_role.to_string(),
        target_hosts: hosts.into_iter().map(str::to_string).collect(),
        deployment_method: method,
        artifacts: vec![format!("{service_name}.generated")],
        env: default_env(),
        ports,
        depends_on: depends_on.into_iter().map(str::to_string).collect(),
        health_check: Some(health_check),
    }
}

fn default_env() -> BTreeMap<String, String> {
    let mut env = BTreeMap::new();
    env.insert(
        "DATABASE_URL".to_string(),
        "postgres://sysmon:sysmon@vm-db-1:5432/sysmon".to_string(),
    );
    env.insert(
        "REDIS_URL".to_string(),
        "redis://vm-cache-1:6379/0".to_string(),
    );
    env.insert(
        "CELERY_BROKER_URL".to_string(),
        "redis://vm-cache-1:6379/0".to_string(),
    );
    env.insert(
        "API_BASE_URL".to_string(),
        "http://vm-app-1:8000".to_string(),
    );
    env
}

fn compose_yaml_for_service(service: &DeploymentServiceSpec, project: &str) -> String {
    let image = match service.service_type.as_str() {
        "postgres" => "postgres:16-alpine",
        "redis" => "redis:7-alpine",
        _ => "busybox:stable",
    };
    let port_lines = service
        .ports
        .iter()
        .map(|port| format!("      - \"{port}:{port}\""))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "services:\n  {}:\n    image: {}\n    container_name: {}-{}\n    restart: unless-stopped\n    ports:\n{}\n",
        service.service_name, image, project, service.service_name, port_lines
    )
}

fn env_file_for_service(service: &DeploymentServiceSpec) -> String {
    service
        .env
        .iter()
        .map(|(key, value)| format!("{key}={value}"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn command_for_health_check(check: &HealthCheckSpec) -> String {
    match check.check_type {
        HealthCheckType::Http => "curl".to_string(),
        HealthCheckType::Tcp => "test".to_string(),
        HealthCheckType::Command => "test".to_string(),
        HealthCheckType::Systemd => "systemctl".to_string(),
        HealthCheckType::Docker => "docker".to_string(),
    }
}

fn args_for_health_check(check: &HealthCheckSpec) -> Vec<String> {
    match check.check_type {
        HealthCheckType::Http => vec!["-fsS".to_string(), check.target.clone()],
        HealthCheckType::Tcp => vec![
            "-n".to_string(),
            check
                .target
                .split(':')
                .next()
                .unwrap_or("127.0.0.1")
                .to_string(),
        ],
        HealthCheckType::Command => check
            .target
            .split_whitespace()
            .skip(1)
            .map(str::to_string)
            .collect(),
        HealthCheckType::Systemd => vec!["is-active".to_string(), check.target.clone()],
        HealthCheckType::Docker => vec!["compose".to_string(), "ps".to_string()],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fastapi_template_contains_expected_services() {
        let template = find_template("fastapi-celery-redis-postgres").expect("template");
        assert!(template.services.len() >= 5);
        assert!(
            template
                .services
                .iter()
                .any(|service| service.service_type == "fastapi")
        );
        assert!(
            template
                .services
                .iter()
                .any(|service| service.service_type == "celery")
        );
        assert!(
            template
                .services
                .iter()
                .any(|service| service.service_type == "redis")
        );
        assert!(
            template
                .services
                .iter()
                .any(|service| service.service_type == "postgres")
        );
        assert!(
            template
                .services
                .iter()
                .any(|service| !service.depends_on.is_empty())
        );
        assert!(!template.health_checks.is_empty());
    }

    #[test]
    fn dry_run_plan_assigns_expected_roles() {
        let template = find_template("fastapi-celery-redis-postgres").expect("template");
        let plan = plan_from_template(
            &template,
            DeploymentFromTemplateRequest {
                template_id: template.template_id.clone(),
                name: None,
                variables: BTreeMap::new(),
                target_overrides: BTreeMap::new(),
                dry_run: true,
                executor: Some(ExecutorKind::Ssh),
                permission_mode: Some(PermissionMode::Safe),
                confirm_danger: false,
            },
            PermissionMode::Safe,
            60,
        );
        assert!(plan.dry_run);
        assert!(plan.target_hosts.contains(&"vm-db-1".to_string()));
        assert!(plan.target_hosts.contains(&"vm-cache-1".to_string()));
        assert!(plan.target_hosts.contains(&"vm-app-1".to_string()));
        assert!(plan.target_hosts.contains(&"vm-app-2".to_string()));
        assert!(plan.target_hosts.contains(&"vm-web-1".to_string()));
        assert!(!plan.tasks.is_empty());
    }
}
