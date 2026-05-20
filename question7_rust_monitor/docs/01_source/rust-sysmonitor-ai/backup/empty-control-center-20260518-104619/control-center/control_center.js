const apiStatus = document.getElementById("api-status");

const state = {
  summary: null,
  hosts: [],
  events: [],
  incidents: [],
  lastError: null,
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function text(value) {
  return escapeHtml(value ?? "");
}

function pretty(value) {
  return JSON.stringify(value, null, 2);
}

function time(value) {
  if (!value) return "";
  const date = new Date(Number(value) * 1000);
  if (Number.isNaN(date.getTime())) return text(value);
  return date.toLocaleString();
}

function riskClass(value) {
  return String(value || "low").toLowerCase();
}

function statusClass(value) {
  return String(value || "offline").toLowerCase();
}

async function fetchJson(path) {
  const response = await fetch(path, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response.json();
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload || {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `${path} returned ${response.status}`);
  }
  return data;
}

async function postEmpty(path) {
  const response = await fetch(path, {
    method: "POST",
    headers: { accept: "application/json" },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `${path} returned ${response.status}`);
  }
  return data;
}

function setApiStatus(ok, message) {
  apiStatus.innerHTML = `<span class="dot ${ok ? "dot-ok" : "dot-error"}"></span>${escapeHtml(message)}`;
}

function renderSummary(summary) {
  const incidents = summary.recent_incidents || [];
  document.getElementById("total-hosts").textContent = summary.total_hosts ?? "-";
  document.getElementById("online-hosts").textContent = summary.online_hosts ?? "-";
  document.getElementById("offline-hosts").textContent = summary.offline_hosts ?? "-";
  document.getElementById("warning-count").textContent = summary.warning_count ?? "-";
  document.getElementById("critical-count").textContent = summary.critical_count ?? "-";
  document.getElementById("event-count").textContent = summary.latest_event_count ?? "-";
  document.getElementById("incident-count").textContent = incidents.length;
}

function renderHosts(hosts) {
  const body = document.getElementById("hosts-body");
  if (!hosts.length) {
    body.innerHTML = `<tr><td colspan="8" class="empty">No hosts registered yet.</td></tr>`;
    return;
  }
  body.innerHTML = hosts
    .map(
      (host) => `
        <tr>
          <td class="mono">${text(host.host_id)}</td>
          <td>${text(host.role)}</td>
          <td><span class="badge ${statusClass(host.status)}">${text(host.status)}</span></td>
          <td><span class="risk ${riskClass(host.risk_level)}">${text(host.risk_level)}</span></td>
          <td>${time(host.last_heartbeat_at)}</td>
          <td>${text(host.event_count)}</td>
          <td>${text(host.warning_count)}</td>
          <td>${text(host.critical_count)}</td>
        </tr>
      `,
    )
    .join("");
}

function renderEvents(events) {
  const body = document.getElementById("events-body");
  if (!events.length) {
    body.innerHTML = `<tr><td colspan="7" class="empty">No recent events.</td></tr>`;
    return;
  }
  body.innerHTML = events
    .map((envelope) => {
      const event = envelope.event || {};
      return `
        <tr>
          <td>${time(envelope.timestamp || event.timestamp)}</td>
          <td class="mono">${text(envelope.host_id)}</td>
          <td>${text(event.source)}</td>
          <td>${text(event.event_type)}</td>
          <td>${text(event.severity)}</td>
          <td>${envelope.ai_report ? "present" : "none"}</td>
          <td>${text(event.message)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderIncidents(incidents) {
  const list = document.getElementById("incidents-list");
  if (!incidents.length) {
    list.innerHTML = `<div class="empty">No incidents generated yet.</div>`;
    return;
  }
  list.innerHTML = incidents
    .map(
      (incident) => `
        <article class="incident-card">
          <h3>${text(incident.title)}</h3>
          <div class="incident-meta">
            <span class="mono">${text(incident.incident_id)}</span>
            · <span class="risk ${riskClass(incident.risk_level)}">${text(incident.risk_level)}</span>
            · hosts: ${text((incident.affected_hosts || []).join(", "))}
            · status: ${text(incident.status)}
          </div>
          <div class="incident-summary">${text(incident.summary)}</div>
          <ul class="incident-evidence">
            ${(incident.evidence || []).slice(0, 4).map((item) => `<li>${text(item)}</li>`).join("")}
          </ul>
        </article>
      `,
    )
    .join("");
}

function renderExplainSummary(response) {
  const report = response.data || {};
  document.getElementById("explain-summary").innerHTML = `
    <strong>Risk:</strong> <span class="risk ${riskClass(report.risk_level)}">${text(report.risk_level)}</span>
    &nbsp; <strong>Confidence:</strong> ${text(report.confidence)}
    <br /><strong>Diagnosis:</strong> ${text(report.diagnosis)}
    <br /><strong>Root Cause:</strong> ${text(report.root_cause)}
    <br /><strong>Suggested Actions:</strong> ${text((report.suggested_actions || []).join(" | "))}
    <br /><strong>Explanation:</strong> ${text(report.explanation)}
  `;
}

function renderRemediationSummary(response) {
  const data = response.data || {};
  const result = data.execution_result || {};
  const plan = data.plan || {};
  document.getElementById("remediation-summary").innerHTML = `
    <strong>Dry-run:</strong> ${text(result.dry_run)}
    &nbsp; <strong>Executed:</strong> ${text(result.executed)}
    &nbsp; <strong>Allowed:</strong> ${text(result.allowed)}
    <br /><strong>Plan:</strong> ${text(plan.plan_id)} · ${text(plan.reason)}
    <br /><strong>Would Execute:</strong> ${text((result.would_execute || []).join(" | "))}
    <br /><strong>Safety Checks:</strong> ${text((result.safety_checks || []).join(" | "))}
  `;
}

async function refreshFleet() {
  const [summary, hosts, eventsPayload, incidents] = await Promise.all([
    fetchJson("/api/fleet/summary"),
    fetchJson("/api/hosts"),
    fetchJson("/api/events?limit=100"),
    fetchJson("/api/incidents"),
  ]);
  state.summary = summary;
  state.hosts = hosts;
  state.events = eventsPayload.events || [];
  state.incidents = incidents;
  renderSummary(summary);
  renderHosts(hosts);
  renderEvents(state.events);
  renderIncidents(incidents);
}

async function refreshStatus() {
  const response = await fetchJson("/api/demo/status");
  const data = response.data || {};
  document.getElementById("safety-mode").textContent = data.safety_mode || "dry-run / allowlist";
}

async function refreshAll() {
  try {
    await Promise.all([refreshFleet(), refreshStatus()]);
    state.lastError = null;
    setApiStatus(true, `API live · ${new Date().toLocaleTimeString()}`);
  } catch (error) {
    state.lastError = error;
    setApiStatus(false, `API unavailable · ${error.message}`);
  }
}

function bindCollectorButtons() {
  document.querySelectorAll("[data-collector]").forEach((button) => {
    button.addEventListener("click", async () => {
      const collector = button.dataset.collector;
      const output = document.getElementById("collector-output");
      output.textContent = `Running ${collector}...`;
      try {
        const response = await postJson(`/api/demo/collector/${collector}`, {});
        output.textContent = pretty(response);
      } catch (error) {
        output.textContent = error.message;
      }
    });
  });
}

function bindExplainPanel() {
  document.getElementById("run-explain").addEventListener("click", async () => {
    const fixture = document.getElementById("explain-fixture").value;
    const output = document.getElementById("explain-output");
    output.textContent = `Running AI-lite explain for ${fixture}...`;
    try {
      const response = await postJson("/api/demo/explain", { fixture });
      renderExplainSummary(response);
      output.textContent = pretty(response);
    } catch (error) {
      output.textContent = error.message;
    }
  });
}

function bindRemediationPanel() {
  document.getElementById("run-remediation").addEventListener("click", async () => {
    const fixture = document.getElementById("remediation-fixture").value;
    const output = document.getElementById("remediation-output");
    output.textContent = `Running remediation dry-run for ${fixture}...`;
    try {
      const response = await postJson("/api/demo/remediate-dry-run", { fixture });
      renderRemediationSummary(response);
      output.textContent = pretty(response);
    } catch (error) {
      output.textContent = error.message;
    }
  });
}

function bindFaultButtons() {
  document.querySelectorAll("[data-trigger]").forEach((button) => {
    button.addEventListener("click", async () => {
      const endpoint = button.dataset.trigger;
      const output = document.getElementById("fault-output");
      output.textContent = `Running fixed safe action: ${endpoint}`;
      try {
        const response = await postEmpty(endpoint);
        output.textContent = pretty(response);
        setTimeout(refreshFleet, 3000);
      } catch (error) {
        output.textContent = error.message;
      }
    });
  });
}

bindCollectorButtons();
bindExplainPanel();
bindRemediationPanel();
bindFaultButtons();
refreshAll();
setInterval(refreshAll, 3000);
