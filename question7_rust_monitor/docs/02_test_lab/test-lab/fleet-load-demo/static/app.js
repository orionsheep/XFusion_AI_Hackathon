const state = {
  selectedTargets: new Set(["local"]),
  targets: [],
  lastStatus: null,
  busy: false,
  actionText: "",
  actionUntil: 0,
};

const $ = (id) => document.getElementById(id);

function token() {
  return $("tokenInput").value.trim() || localStorage.getItem("loadDemoToken") || "";
}

function saveToken() {
  const value = $("tokenInput").value.trim();
  if (value) {
    localStorage.setItem("loadDemoToken", value);
  }
}

async function api(path, options = {}) {
  const headers = {
    Accept: "application/json",
    ...(options.headers || {}),
  };
  if (options.body) {
    headers["Content-Type"] = "application/json";
  }
  const apiToken = token();
  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`;
  }
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return data;
}

function numberInput(id, fallback) {
  const value = Number($(id).value);
  return Number.isFinite(value) ? value : fallback;
}

function paramsFor(kind) {
  const duration = numberInput("durationInput", 90);
  if (kind === "cpu") {
    return {
      duration_sec: duration,
      workers: numberInput("cpuWorkersInput", 1),
      percent: numberInput("cpuPercentInput", 30),
    };
  }
  if (kind === "cpu_surge") {
    return {
      duration_sec: duration,
      percent: 90,
    };
  }
  if (kind === "memory") {
    return { duration_sec: duration, mb: numberInput("memoryInput", 128) };
  }
  if (kind === "disk") {
    return { duration_sec: duration, mb: numberInput("diskInput", 64) };
  }
  if (kind === "http") {
    return { duration_sec: duration, qps: numberInput("qpsInput", 5), threads: 1, spin_ms: 2 };
  }
  return { duration_sec: duration };
}

function selectedTargetIds() {
  const ids = [...state.selectedTargets].filter((id) => state.targets.some((target) => target.id === id));
  if (ids.length) {
    return ids;
  }
  const online = state.targets.filter((target) => target.ok && target.id !== "local").map((target) => target.id);
  return online.length ? online : ["local"];
}

function setBusy(busy) {
  state.busy = busy;
  document.querySelectorAll("button").forEach((button) => {
    button.disabled = busy;
  });
}

function showStatus(message, ttlMs = 5000) {
  state.actionText = message;
  state.actionUntil = Date.now() + ttlMs;
  $("statusText").textContent = message;
}

function percentBar(id, percent) {
  $(id).style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function average(values) {
  if (!values.length) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function onlineTargets() {
  return state.targets.filter((target) => target.ok);
}

function selectedOnlineCount() {
  const onlineIds = new Set(onlineTargets().map((target) => target.id));
  return [...state.selectedTargets].filter((id) => onlineIds.has(id)).length;
}

function renderFleetStatus(targets) {
  const online = targets.filter((target) => target.status && target.status.ok);
  if (!online.length) {
    $("nodeLine").textContent = "没有可用 VM agent";
    $("cpuMetric").textContent = "0%";
    $("memMetric").textContent = "0%";
    $("diskMetric").textContent = "0%";
    $("taskMetric").textContent = "0";
    percentBar("cpuBar", 0);
    percentBar("memBar", 0);
    percentBar("diskBar", 0);
    percentBar("taskBar", 0);
    return;
  }
  const cpu = average(online.map((target) => Number(target.status.metrics.cpu_percent) || 0));
  const memory = average(online.map((target) => Number(target.status.metrics.memory.used_percent) || 0));
  const disk = average(online.map((target) => Number(target.status.metrics.disk.used_percent) || 0));
  const running = online.reduce(
    (sum, target) => sum + target.status.tasks.filter((task) => task.status === "running").length,
    0,
  );
  const taskCap = online.reduce((sum, target) => sum + (Number(target.status.caps.max_active_tasks) || 0), 0);
  const cpuCount = online.reduce((sum, target) => sum + (Number(target.status.node.cpu_count) || 0), 0);
  const maxPercent = Math.max(...online.map((target) => Number(target.status.caps.max_cpu_percent) || 0));
  const maxWorkers = online.reduce((sum, target) => sum + (Number(target.status.caps.max_cpu_workers) || 0), 0);
  const durationMax = Math.min(...online.map((target) => Number(target.status.caps.max_duration_sec) || 300));

  $("nodeLine").textContent =
    `${online.length}/${targets.length} VM 在线 · 已选 ${selectedOnlineCount() || online.length} 台 · ${cpuCount} vCPU`;
  $("cpuMetric").textContent = `${cpu.toFixed(1)}%`;
  $("memMetric").textContent = `${memory.toFixed(1)}%`;
  $("diskMetric").textContent = `${disk.toFixed(1)}%`;
  $("taskMetric").textContent = `${running}/${taskCap}`;
  percentBar("cpuBar", cpu);
  percentBar("memBar", memory);
  percentBar("diskBar", disk);
  percentBar("taskBar", (running / Math.max(1, taskCap)) * 100);
  $("capsLine").textContent =
    `集群 CPU 拉升上限 ${maxPercent}% · 可用 worker 合计 ${maxWorkers} · 单次最长 ${durationMax}s`;

  $("durationInput").max = durationMax;
  $("cpuPercentInput").max = maxPercent || 95;
}

function renderTargets(targets) {
  state.targets = targets.map((entry) => ({
    id: entry.id,
    name: entry.name,
    url: entry.url,
    ok: Boolean(entry.status && entry.status.ok),
    status: entry.status,
  }));
  if (!state.selectedTargets.size) {
    const vmTargets = state.targets.filter((target) => target.id !== "local" && target.ok).map((target) => target.id);
    state.selectedTargets = new Set(vmTargets.length ? vmTargets : ["local"]);
  }
  if (state.selectedTargets.size === 1 && state.selectedTargets.has("local")) {
    const vmTargets = state.targets.filter((target) => target.id !== "local" && target.ok).map((target) => target.id);
    if (vmTargets.length) {
      state.selectedTargets = new Set(vmTargets);
    }
  }

  $("targetsList").innerHTML = state.targets
    .map((target) => {
      const checked = state.selectedTargets.has(target.id) ? "checked" : "";
      const pill = target.ok ? '<span class="pill">在线</span>' : '<span class="pill down">离线</span>';
      const running = target.ok ? target.status.tasks.filter((task) => task.status === "running").length : 0;
      const cpu = target.ok ? `${target.status.metrics.cpu_percent}% CPU` : "无法连接";
      return `
        <label class="target-row">
          <input type="checkbox" data-target="${target.id}" ${checked} />
          <span>
            <span class="target-name">${escapeHtml(target.name)}</span>
            <span class="target-meta">${escapeHtml(target.url)} · ${cpu} · ${running} tasks</span>
          </span>
          ${pill}
        </label>
      `;
    })
    .join("");

  document.querySelectorAll("[data-target]").forEach((checkbox) => {
    checkbox.addEventListener("change", (event) => {
      const id = event.target.dataset.target;
      if (event.target.checked) {
        state.selectedTargets.add(id);
      } else {
        state.selectedTargets.delete(id);
      }
    });
  });
}

function renderTasks(targets) {
  const tasks = targets
    .filter((target) => target.status && target.status.ok)
    .flatMap((target) =>
      target.status.tasks.map((task) => ({
        ...task,
        targetId: target.id,
        targetName: target.name,
      })),
    )
    .sort((a, b) => b.started_at - a.started_at)
    .slice(0, 80);
  if (!tasks.length) {
    $("tasksList").innerHTML = '<div class="empty">当前没有任务</div>';
    return;
  }
  $("tasksList").innerHTML = tasks
    .map((task) => {
      const done = task.duration_sec ? (task.elapsed_sec / task.duration_sec) * 100 : 0;
      const params = Object.entries(task.params)
        .filter(([key]) => key !== "duration_sec")
        .map(([key, value]) => `${key}=${value}`)
        .join(" · ");
      return `
        <div class="task-row">
          <div class="task-row-header">
            <span class="task-title">${escapeHtml(task.targetName)} · ${escapeHtml(task.label)} · ${escapeHtml(task.status)}</span>
            ${
              task.status === "running"
                ? `<button class="danger subtle" data-stop-task="${task.id}" data-stop-target="${task.targetId}">停止</button>`
                : ""
            }
          </div>
          <div class="task-meta">${escapeHtml(params || "default")} · ${task.elapsed_sec}s / ${task.duration_sec}s</div>
          <div class="bar"><i style="width:${Math.max(0, Math.min(100, done))}%"></i></div>
        </div>
      `;
    })
    .join("");

  document.querySelectorAll("[data-stop-task]").forEach((button) => {
    button.addEventListener("click", () => stopTask(button.dataset.stopTask, button.dataset.stopTarget));
  });
}

function renderEvents(targets) {
  const events = targets
    .filter((target) => target.status && target.status.ok)
    .flatMap((target) =>
      target.status.events.map((event) => ({
        ...event,
        targetName: target.name,
      })),
    )
    .sort((a, b) => String(b.time).localeCompare(String(a.time)))
    .slice(0, 80);
  if (!events.length) {
    $("eventsList").innerHTML = '<div class="empty">还没有事件</div>';
    return;
  }
  $("eventsList").innerHTML = events
    .map((event) => {
      return `
        <div class="event-row ${escapeHtml(event.level)}">
          <div>${escapeHtml(event.message)}</div>
          <div class="event-meta">${escapeHtml(event.targetName)} · ${escapeHtml(event.time)} · ${escapeHtml(event.kind || event.task_id || "task")}</div>
        </div>
      `;
    })
    .join("");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function refresh() {
  try {
    const data = await api("/api/fleet/status");
    renderTargets(data.targets);
    renderFleetStatus(data.targets);
    renderTasks(data.targets);
    renderEvents(data.targets);
    if (Date.now() > state.actionUntil) {
      $("statusText").textContent = `更新 ${new Date().toLocaleTimeString()}`;
    } else {
      $("statusText").textContent = state.actionText;
    }
  } catch (error) {
    showStatus(error.message, 8000);
  }
}

async function startKind(kind) {
  if (!token()) {
    showStatus("请先在右上角输入控制 Token", 10000);
    $("tokenInput").focus();
    return;
  }
  setBusy(true);
  saveToken();
  try {
    const ids = selectedTargetIds();
    showStatus(`正在向 ${ids.length} 台节点下发任务`, 10000);
    const result = await api("/api/fleet/start", {
      method: "POST",
      body: JSON.stringify({
        target_ids: ids,
        kind,
        params: paramsFor(kind),
      }),
    });
    await refresh();
    const ok = result.results.filter((item) => item.ok).length;
    const failed = result.results.filter((item) => !item.ok);
    showStatus(
      failed.length
        ? `已下发 ${ok}/${result.results.length}，失败：${failed.map((item) => item.id).join(", ")}`
        : `已向 ${ok}/${result.results.length} 台节点下发任务`,
      12000,
    );
  } catch (error) {
    showStatus(error.message === "unauthorized" ? "Token 不正确或未填写" : error.message, 10000);
  } finally {
    setBusy(false);
  }
}

async function stopSelected() {
  if (!token()) {
    showStatus("请先在右上角输入控制 Token", 10000);
    $("tokenInput").focus();
    return;
  }
  setBusy(true);
  saveToken();
  try {
    const ids = selectedTargetIds();
    showStatus(`正在停止 ${ids.length} 台节点`, 10000);
    await api("/api/fleet/stop", {
      method: "POST",
      body: JSON.stringify({ target_ids: ids }),
    });
    await refresh();
    showStatus(`已发送停止命令：${ids.length} 台节点`, 8000);
  } catch (error) {
    showStatus(error.message === "unauthorized" ? "Token 不正确或未填写" : error.message, 10000);
  } finally {
    setBusy(false);
  }
}

async function stopTask(taskId, targetId) {
  if (!token()) {
    showStatus("请先在右上角输入控制 Token", 10000);
    $("tokenInput").focus();
    return;
  }
  setBusy(true);
  saveToken();
  try {
    await api("/api/fleet/stop", {
      method: "POST",
      body: JSON.stringify({ target_ids: [targetId], task_id: taskId }),
    });
    await refresh();
    showStatus(`已停止 ${targetId} 上的任务`, 8000);
  } catch (error) {
    showStatus(error.message === "unauthorized" ? "Token 不正确或未填写" : error.message, 10000);
  } finally {
    setBusy(false);
  }
}

function wireEvents() {
  $("tokenInput").value = localStorage.getItem("loadDemoToken") || "";
  $("refreshBtn").addEventListener("click", refresh);
  $("stopSelectedBtn").addEventListener("click", stopSelected);
  $("stopLocalBtn").addEventListener("click", () => {
    state.selectedTargets = new Set(["local"]);
    stopSelected();
  });
  $("selectLocalBtn").addEventListener("click", () => {
    state.selectedTargets = new Set(["local"]);
    renderTargets(state.targets.map((target) => ({ ...target, status: target.status })));
  });
  $("selectAllBtn").addEventListener("click", () => {
    const ids = state.targets.filter((target) => target.ok && target.id !== "local").map((target) => target.id);
    state.selectedTargets = new Set(ids.length ? ids : ["local"]);
    renderTargets(state.targets.map((target) => ({ ...target, status: target.status })));
  });
  document.querySelectorAll("[data-kind]").forEach((button) => {
    button.addEventListener("click", () => startKind(button.dataset.kind));
  });
}

wireEvents();
refresh();
setInterval(refresh, 2000);
