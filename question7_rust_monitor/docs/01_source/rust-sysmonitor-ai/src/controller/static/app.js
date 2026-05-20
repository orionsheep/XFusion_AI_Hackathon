const refreshStatus = document.getElementById("refresh-status");

async function fetchJson(path) {
  const response = await fetch(path, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response.json();
}

function text(value) {
  if (value === null || value === undefined) return "";
  return String(value);
}

function time(value) {
  if (!value) return "";
  return new Date(value * 1000).toLocaleString();
}

function riskFromEvent(envelope) {
  return envelope.ai_report ? envelope.ai_report.risk_level : "Low";
}

function fillSummary(summary) {
  document.getElementById("total-hosts").textContent = text(summary.total_hosts);
  document.getElementById("online-hosts").textContent = text(summary.online_hosts);
  document.getElementById("offline-hosts").textContent = text(summary.offline_hosts);
  document.getElementById("warning-count").textContent = text(summary.warning_count);
  document.getElementById("critical-count").textContent = text(summary.critical_count);
  document.getElementById("event-count").textContent = text(summary.latest_event_count);
}

function fillControllerStatus(status) {
  document.getElementById("permission-mode").textContent = text(status.permission_mode);
  document.getElementById("dry-run-only").textContent = text(status.dry_run_only);
  document.getElementById("ssh-executor").textContent = text(status.ssh_executor_enabled);
  document.getElementById("agent-executor").textContent = text(status.agent_executor_enabled);
}

function fillHosts(hosts) {
  const body = document.getElementById("hosts-body");
  body.innerHTML = "";
  for (const host of hosts) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(host.host_id)}</td>
      <td>${text(host.role)}</td>
      <td><span class="badge ${text(host.status).toLowerCase()}">${text(host.status)}</span></td>
      <td><span class="risk ${text(host.risk_level).toLowerCase()}">${text(host.risk_level)}</span></td>
      <td>${time(host.last_heartbeat_at)}</td>
      <td>${text(host.event_count)}</td>
      <td>${text(host.warning_count)}</td>
      <td>${text(host.critical_count)}</td>
    `;
    body.appendChild(row);
  }
}

function fillEvents(payload) {
  const body = document.getElementById("events-body");
  body.innerHTML = "";
  for (const envelope of payload.events || []) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${time(envelope.timestamp)}</td>
      <td>${text(envelope.host_id)}</td>
      <td>${text(envelope.event.event_type)}</td>
      <td>${text(envelope.event.severity)}</td>
      <td><span class="risk ${text(riskFromEvent(envelope)).toLowerCase()}">${text(riskFromEvent(envelope))}</span></td>
      <td>${text(envelope.event.message)}</td>
    `;
    body.appendChild(row);
  }
}

function fillIncidents(incidents) {
  const body = document.getElementById("incidents-body");
  body.innerHTML = "";
  for (const incident of incidents) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(incident.incident_id)}</td>
      <td>${text(incident.title)}</td>
      <td><span class="risk ${text(incident.risk_level).toLowerCase()}">${text(incident.risk_level)}</span></td>
      <td>${text((incident.affected_hosts || []).join(", "))}</td>
      <td>${text(incident.status)}</td>
    `;
    body.appendChild(row);
  }
}

function fillTemplates(payload) {
  const body = document.getElementById("templates-body");
  body.innerHTML = "";
  for (const template of payload.templates || []) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(template.template_id)}</td>
      <td>${text(template.name)}</td>
      <td>${text(template.version)}</td>
      <td>${text((template.services || []).map((service) => service.service_name).join(", "))}</td>
    `;
    body.appendChild(row);
  }
}

function fillTasks(payload) {
  const body = document.getElementById("tasks-body");
  body.innerHTML = "";
  for (const task of payload.tasks || []) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(task.task_id)}</td>
      <td>${text(task.host_id)}</td>
      <td>${text(task.executor)}</td>
      <td>${text(task.task_type)}</td>
      <td>${text(task.status)}</td>
      <td>${text(task.dry_run)}</td>
      <td>${text(task.permission_mode)}</td>
    `;
    body.appendChild(row);
  }
}

function fillDeployments(payload) {
  const body = document.getElementById("deployments-body");
  body.innerHTML = "";
  for (const deployment of payload.deployments || []) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(deployment.deployment_id)}</td>
      <td>${text(deployment.template_id)}</td>
      <td>${text(deployment.status)}</td>
      <td>${text(deployment.dry_run)}</td>
      <td>${text((deployment.target_hosts || []).join(", "))}</td>
      <td>${text((deployment.steps || []).length)}</td>
    `;
    body.appendChild(row);
  }
}

function fillAudit(payload) {
  const body = document.getElementById("audit-body");
  body.innerHTML = "";
  for (const entry of payload.audit || []) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${text(entry.timestamp)}</td>
      <td>${text(entry.host_id)}</td>
      <td>${text(entry.permission_mode)}</td>
      <td>${text(entry.executor)}</td>
      <td>${text(entry.action)}</td>
      <td>${text(entry.allowed)}</td>
      <td>${text(entry.reason)}</td>
    `;
    body.appendChild(row);
  }
}

async function createDryRunDeployment() {
  const response = await fetch("/api/deployments/from-template", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      template_id: "fastapi-celery-redis-postgres",
      name: "dashboard dry-run deployment",
      dry_run: true,
      executor: "Ssh",
      permission_mode: "safe",
      confirm_danger: false,
    }),
  });
  if (!response.ok) {
    throw new Error(`dry-run deploy returned ${response.status}`);
  }
  return response.json();
}

async function refresh() {
  try {
    const [status, summary, hosts, events, incidents, templates, tasks, deployments, audit] = await Promise.all([
      fetchJson("/api/controller/status"),
      fetchJson("/api/fleet/summary"),
      fetchJson("/api/hosts"),
      fetchJson("/api/events?limit=50"),
      fetchJson("/api/incidents"),
      fetchJson("/api/deployment-templates"),
      fetchJson("/api/tasks?limit=50"),
      fetchJson("/api/deployments"),
      fetchJson("/api/audit?limit=50"),
    ]);
    fillControllerStatus(status);
    fillSummary(summary);
    fillHosts(hosts);
    fillEvents(events);
    fillIncidents(incidents);
    fillTemplates(templates);
    fillTasks(tasks);
    fillDeployments(deployments);
    fillAudit(audit);
    refreshStatus.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    refreshStatus.className = "status-pill ok";
  } catch (error) {
    refreshStatus.textContent = error.message;
    refreshStatus.className = "status-pill error";
  }
}

refresh();
setInterval(refresh, 3000);

document.getElementById("dry-run-template").addEventListener("click", async () => {
  try {
    await createDryRunDeployment();
    await refresh();
  } catch (error) {
    refreshStatus.textContent = error.message;
    refreshStatus.className = "status-pill error";
  }
});
