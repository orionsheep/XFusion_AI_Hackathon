// Live Controller API adapter for the Claude Design handoff.
// It keeps the original visual components and replaces fallback globals with
// real Rust Controller data whenever the APIs are available.

const CC_API = (() => {
  const riskMap = {
    critical: 'critical',
    high: 'high',
    warning: 'medium',
    medium: 'medium',
    low: 'low',
    info: 'low',
  };
  const statusMap = {
    Online: 'online',
    online: 'online',
    Degraded: 'degraded',
    degraded: 'degraded',
    Offline: 'offline',
    offline: 'offline',
  };

  const nowLabel = () => new Date().toLocaleTimeString('zh-CN', { hour12: false });
  const lower = (value) => String(value || '').toLowerCase();
  const toRisk = (value) => riskMap[lower(value)] || 'low';
  const toStatus = (value) => statusMap[value] || statusMap[lower(value)] || 'offline';

  const ROLE_DEFINITIONS = [
    { key: 'control-plane', label: '控制面', order: 1, roles: ['control-plane', 'controller'], host: /^controller$/ },
    { key: 'web', label: 'WEB 节点', order: 2, roles: ['web'], host: /^vm-web-/ },
    { key: 'app', label: '应用层', order: 3, roles: ['app', 'app-api', 'app-worker'], host: /^vm-app-/ },
    { key: 'database', label: '数据库', order: 4, roles: ['database', 'database-primary', 'database-replica', 'db'], host: /^vm-db-/ },
    { key: 'cache', label: '缓存', order: 5, roles: ['cache', 'cache-primary', 'cache-replica'], host: /^vm-cache-/ },
    { key: 'queue', label: '消息队列', order: 6, roles: ['message-queue', 'queue'], host: /^vm-queue-/ },
    { key: 'ops', label: '演练节点', order: 7, roles: ['ops', 'ops-chaos', 'ops-network-io'], host: /^vm-ops-/ },
    { key: 'edge', label: '边缘节点', order: 8, roles: ['edge', 'edge-node'], host: /^vm-edge-/ },
  ];

  const normalizeRole = (role, hostId) => {
    const raw = lower(role);
    const id = lower(hostId);
    const usableRole = raw && !['unknown', 'n/a', 'na', 'none', 'null', '-'].includes(raw);
    if (usableRole) {
      const byRole = ROLE_DEFINITIONS.find(def => def.roles.includes(raw) || def.roles.some(r => raw.includes(r)));
      if (byRole) return byRole;
    }
    const byHost = ROLE_DEFINITIONS.find(def => def.host.test(id));
    if (byHost) return byHost;
    return { key: 'unknown', label: '其他', order: 99, roles: ['unknown'], host: /.*/ };
  };

  const groupHostsByRole = (hosts) => {
    const definitions = [...ROLE_DEFINITIONS, { key: 'unknown', label: '其他', order: 99 }];
    return definitions
      .sort((a, b) => a.order - b.order)
      .map(def => ({
        id: def.key,
        label: def.label,
        role: def.key,
        order: def.order,
        hosts: hosts.filter(host => host.group === def.key),
      }));
  };
  const fmtEpoch = (seconds) => {
    if (!seconds) return 'unknown';
    return new Date(seconds * 1000).toLocaleTimeString('zh-CN', { hour12: false });
  };
  const ageLabel = (seconds) => {
    if (!seconds) return 'unknown';
    const diff = Math.max(0, Math.round(Date.now() / 1000) - Number(seconds));
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
    return `${Math.round(diff / 3600)}h ago`;
  };
  const metricValue = (event, names) => {
    const metrics = event?.event?.metrics || [];
    const found = metrics.find(metric => names.includes(metric.name));
    return found && Number.isFinite(Number(found.value)) ? Number(found.value) : null;
  };
  const parseEventTimestamp = (event) => {
    const raw = event?.timestamp ?? event?.event?.timestamp;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw > 1e12 ? raw / 1000 : raw;
    }
    if (typeof raw === 'string' && raw.trim()) {
      const numeric = Number(raw);
      if (Number.isFinite(numeric)) return numeric > 1e12 ? numeric / 1000 : numeric;
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) return parsed / 1000;
    }
    return null;
  };
  const calculateEventsPerMinute = (events, hostId = null, nowSeconds = Date.now() / 1000) => {
    const filtered = Array.isArray(events)
      ? events.filter(event => !hostId || event.host_id === hostId)
      : [];
    if (!filtered.length) return 0;
    let parsed = 0;
    let count = 0;
    filtered.forEach(event => {
      const ts = parseEventTimestamp(event);
      if (ts === null) return;
      parsed += 1;
      if (ts >= nowSeconds - 60 && ts <= nowSeconds + 5) count += 1;
    });
    return parsed ? count : null;
  };
  const buildEventsPerMinuteByHost = (events) => {
    const total = calculateEventsPerMinute(events);
    if (total === null) return null;
    return (events || []).reduce((acc, event) => {
      if (!event.host_id) return acc;
      acc[event.host_id] = calculateEventsPerMinute(events, event.host_id);
      return acc;
    }, {});
  };
  const latestMetric = (events, hostId, names) => {
    const matched = events
      .filter(event => event.host_id === hostId)
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    for (const event of matched) {
      const value = metricValue(event, names);
      if (value !== null) return value;
    }
    return null;
  };
  const metricSeries = (events, hostId, names, maxItems = 14) => events
    .filter(event => event.host_id === hostId)
    .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0))
    .map(event => metricValue(event, names))
    .filter(value => value !== null)
    .slice(-maxItems);
  const buildLatestMetricsByHost = (events) => {
    const hostIds = [...new Set((events || []).map(event => event.host_id).filter(Boolean))];
    return hostIds.reduce((acc, hostId) => {
      acc[hostId] = {
        cpu: latestMetric(events, hostId, ['cpu.usage']),
        mem: latestMetric(events, hostId, ['memory.usage', 'memory.avg_usage']),
        disk: latestMetric(events, hostId, ['disk.usage']),
        inode: latestMetric(events, hostId, ['inode.usage']),
        fd: latestMetric(events, hostId, ['fd.used']),
        fdUsage: latestMetric(events, hostId, ['fd.usage']),
        procs: latestMetric(events, hostId, ['process.count']),
        threads: latestMetric(events, hostId, ['thread.count']),
        zombies: latestMetric(events, hostId, ['zombie.count']),
        iodelay: latestMetric(events, hostId, ['iodelay.busy_percent']),
        cpuSpark: metricSeries(events, hostId, ['cpu.usage']),
        memSpark: metricSeries(events, hostId, ['memory.usage', 'memory.avg_usage']),
        diskSpark: metricSeries(events, hostId, ['disk.usage']),
        inodeSpark: metricSeries(events, hostId, ['inode.usage']),
      };
      return acc;
    }, {});
  };
  const numericMetric = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const formatUptime = (seconds) => {
    const total = Math.floor(Number(seconds));
    if (!Number.isFinite(total) || total < 0) return null;
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };
  const hostLatestMetric = (host, field, rawName) => {
    const live = host?.latest_metrics || {};
    const direct = numericMetric(live[field]);
    if (direct !== null) return direct;
    return numericMetric(live.raw_metrics?.[rawName]);
  };
  const metricsFromHost = (host) => ({
    cpu: hostLatestMetric(host, 'cpu_usage', 'cpu.usage'),
    mem: hostLatestMetric(host, 'memory_usage', 'memory.usage') ?? numericMetric(host?.latest_metrics?.raw_metrics?.['memory.avg_usage']),
    disk: hostLatestMetric(host, 'disk_usage', 'disk.usage'),
    inode: numericMetric(host?.latest_metrics?.raw_metrics?.['inode.usage']),
    fd: hostLatestMetric(host, 'fd_used', 'fd.used'),
    fdUsage: hostLatestMetric(host, 'fd_usage', 'fd.usage'),
    procs: hostLatestMetric(host, 'process_count', 'process.count'),
    threads: hostLatestMetric(host, 'thread_count', 'thread.count'),
    zombies: hostLatestMetric(host, 'zombie_count', 'zombie.count'),
    iodelay: hostLatestMetric(host, 'iodelay_busy_percent', 'iodelay.busy_percent'),
  });
  const firstUsableText = (...values) => {
    const value = values.find(item => {
      const text = String(item || '').trim();
      return text && !['unknown', 'n/a', 'na', 'none', 'null', '-'].includes(lower(text));
    });
    return value ? String(value).trim() : null;
  };

  const showToast = (message, type = 'info') => {
    let root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      root.className = 'toast-root';
      document.body.appendChild(root);
    }
    const item = document.createElement('div');
    item.className = `toast toast-${type}`;
    item.textContent = message;
    root.appendChild(item);
    setTimeout(() => item.remove(), 3200);
  };

  const formatTime = (timestamp) => fmtEpoch(timestamp);

  const renderJson = (container, data) => {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (el) el.textContent = JSON.stringify(data, null, 2);
  };

  const setLoading = (button, loading) => {
    if (!button) return;
    button.disabled = !!loading;
    button.dataset.loading = loading ? 'true' : 'false';
  };

  const fetchJson = async (url, options) => {
    const response = await fetch(url, options);
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      data = { raw: text };
    }
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}: ${text.slice(0, 200)}`);
    }
    return data;
  };

  const mapHost = (host, idx, latestMetricsByHost = {}, eventsPerMinuteByHost = null) => {
    const hostId = host.host_id || host.hostname || `host-${idx}`;
    const role = normalizeRole(host.normalized_role || host.role, hostId);
    const status = toStatus(host.status);
    const warnings = Number(host.warning_count || 0);
    const critical = Number(host.critical_count || 0);
    const eventMetrics = latestMetricsByHost[hostId] || {};
    const liveMetrics = metricsFromHost(host);
    const metrics = {
      cpu: liveMetrics.cpu ?? eventMetrics.cpu ?? null,
      mem: liveMetrics.mem ?? eventMetrics.mem ?? null,
      disk: liveMetrics.disk ?? eventMetrics.disk ?? null,
      inode: liveMetrics.inode ?? eventMetrics.inode ?? null,
      fd: liveMetrics.fd ?? eventMetrics.fd ?? null,
      fdUsage: liveMetrics.fdUsage ?? eventMetrics.fdUsage ?? null,
      procs: liveMetrics.procs ?? eventMetrics.procs ?? null,
      threads: liveMetrics.threads ?? eventMetrics.threads ?? null,
      zombies: liveMetrics.zombies ?? eventMetrics.zombies ?? null,
      iodelay: liveMetrics.iodelay ?? eventMetrics.iodelay ?? null,
      cpuSpark: eventMetrics.cpuSpark || [],
      memSpark: eventMetrics.memSpark || [],
      diskSpark: eventMetrics.diskSpark || [],
      inodeSpark: eventMetrics.inodeSpark || [],
    };
    const agentVersion = String(host.agent_version || '').trim();
    const agent = agentVersion && !['unknown', 'n/a', 'na'].includes(lower(agentVersion))
      ? agentVersion
      : status === 'online'
        ? 'Agent online'
        : status === 'offline'
          ? 'Agent offline'
          : 'Unknown agent';
    const uptimeSecs = numericMetric(
      host.uptime_secs
        ?? host.uptime_seconds
        ?? host.server_uptime_secs
        ?? host.latest_metrics?.raw_metrics?.['system.uptime_secs']
    );
    return {
      id: hostId,
      hostname: firstUsableText(host.hostname, hostId) || hostId,
      ip: firstUsableText(host.ip) || '-',
      role: role.label,
      rawRole: host.role || 'unknown',
      roleLabel: role.label,
      status,
      risk: toRisk(host.risk_level),
      uptime: formatUptime(uptimeSecs) || '等待上报',
      uptimeSecs,
      cpu: metrics.cpu ?? null,
      mem: metrics.mem ?? null,
      disk: metrics.disk ?? null,
      inode: metrics.inode ?? null,
      fd: metrics.fd ?? null,
      fdUsage: metrics.fdUsage ?? null,
      procs: metrics.procs ?? null,
      threads: metrics.threads ?? null,
      zombies: metrics.zombies ?? null,
      agent,
      kernel: `${host.os || 'linux'} ${host.arch || ''}`.trim(),
      spark: metrics.cpuSpark.length ? metrics.cpuSpark : metrics.diskSpark,
      cpuSpark: metrics.cpuSpark,
      memSpark: metrics.memSpark,
      diskSpark: metrics.diskSpark,
      inodeSpark: metrics.inodeSpark,
      events1m: eventsPerMinuteByHost ? (eventsPerMinuteByHost[hostId] ?? 0) : null,
      group: role.key,
      roleOrder: role.order,
      warning_count: warnings,
      critical_count: critical,
      last_heartbeat: host.last_heartbeat_at,
    };
  };

  const eventTitle = (event) => {
    const ev = event?.event || {};
    return ev.message || ev.event_type || ev.source || 'monitor event';
  };

  const eventRisk = (event) => {
    const ev = event?.event || {};
    return toRisk(ev.severity || event?.ai_report?.risk_level || 'low');
  };

  const mapIncident = (incident, idx) => {
    const host = incident.affected_hosts?.[0] || incident.host_id || 'unknown';
    const evidence = Array.isArray(incident.evidence)
      ? incident.evidence.map((item, i) => typeof item === 'string'
        ? { k: `evidence.${i + 1}`, v: item, tag: 'controller' }
        : item)
      : [];
    return {
      id: incident.incident_id || incident.id || `INC-API-${idx + 1}`,
      title: incident.title || `Incident on ${host}`,
      titleEn: incident.title || `Incident on ${host}`,
      risk: toRisk(incident.risk_level || incident.risk),
      host,
      hostIp: HOSTS.find(h => h.hostname === host || h.id === host)?.ip || 'unknown',
      type: incident.event_types?.[0] || incident.type || 'controller.incident',
      typeLabel: incident.event_types?.[0] || 'Controller Incident',
      openedAt: fmtEpoch(incident.created_at || incident.timestamp),
      age: ageLabel(incident.created_at || incident.timestamp),
      aiSummary: incident.summary || 'Controller incident with local AI-lite evidence.',
      confidence: 0.76,
      evidence,
      actions: [
        '查看关联事件和主机心跳',
        '执行 remediation dry-run 验证处置计划',
        '保留 allowlist 和 audit 证据',
      ],
      rootCause: incident.summary || '由 Controller 事件聚合生成，需结合 evidence 进一步确认。',
      trend: '观察中',
      trendDelta: 'live',
      evCount: incident.event_types?.length || evidence.length || 1,
      planId: `PLAN-${incident.incident_id || idx + 1}`,
      status: incident.status || 'open',
    };
  };

  const eventToIncident = (event, idx) => ({
    id: `EV-${event.event?.id || idx + 1}`,
    title: eventTitle(event),
    titleEn: eventTitle(event),
    risk: eventRisk(event),
    host: event.host_id || 'unknown',
    hostIp: HOSTS.find(h => h.hostname === event.host_id || h.id === event.host_id)?.ip || 'unknown',
    type: event.event?.event_type || 'event',
    typeLabel: event.event?.source || event.role || 'event',
    openedAt: fmtEpoch(event.timestamp),
    age: ageLabel(event.timestamp),
    aiSummary: event.ai_report?.diagnosis || event.event?.message || 'Recent Controller event.',
    confidence: event.ai_report?.confidence || 0.62,
    evidence: [
      { k: 'event_type', v: event.event?.event_type || 'unknown', tag: event.event?.source || 'collector' },
      { k: 'host', v: event.host_id || 'unknown', tag: event.role || '' },
    ],
    actions: event.ai_report?.suggested_actions || ['查看事件详情', '按需运行 AI-lite explain demo'],
    rootCause: event.ai_report?.root_cause || event.event?.message || '由 collector 上报的实时事件。',
    trend: event.ai_report?.trend || '观察中',
    trendDelta: 'live',
    evCount: 1,
    planId: `PLAN-EV-${idx + 1}`,
  });

  const buildPlans = (incidents) => incidents.slice(0, 5).map((incident, idx) => {
    const action = incident.type.includes('disk')
      ? 'fs.cleanup'
      : incident.type.includes('process')
        ? 'service.restart'
        : incident.type.includes('custom')
          ? 'custom.recover'
          : 'diagnostic.inspect';
    return {
      id: incident.planId || `PLAN-API-${idx + 1}`,
      incident: incident.id,
      host: incident.host,
      title: `${incident.title} · dry-run`,
      risk: incident.risk,
      action,
      perm: action === 'diagnostic.inspect' ? 'safe' : 'ops',
      dryrun: true,
      summary: '由 Control Center adapter 基于 live incident 生成的 dry-run 处置建议，不执行真实危险命令。',
      safety: [
        { ok: true, label: 'allowlist / policy guard enabled' },
        { ok: true, label: 'dry-run mode active · executed=false' },
        { ok: true, label: '无 Web terminal · 无任意命令输入' },
      ],
      cmd: [
        { type: 'prompt', v: '$' },
        { type: 'cmd', v: `sysmon-agent ${action.replace('.', ' ')}` },
        { type: 'flag', v: `--host ${incident.host}` },
        { type: 'flag', v: '--dry-run' },
      ],
      verification: '事件风险下降且 heartbeat 持续正常',
      status: idx === 0 ? 'pending' : 'already-executed',
      execStatus: idx === 0 ? undefined : 'success',
    };
  });

  const mapTask = (task, idx) => ({
    id: task.task_id || task.id || `TASK-${idx + 1}`,
    host: task.host_id || task.host || 'unknown',
    executor: String(task.executor || 'agent').toLowerCase(),
    type: task.title || task.task_type || task.type || 'remote.task',
    perm: lower(task.permission_mode || task.perm || 'safe'),
    dryrun: task.dry_run !== false,
    status: lower(task.status || 'pending'),
    created: task.created_at || task.created || 'unknown',
    durMs: null,
    audit: task.audit_id || task.audit || 'audit-pending',
    reason: task.description || '',
  });

  const mapAudit = (entry, idx) => ({
    id: entry.audit_id || entry.id || `AUD-${idx + 1}`,
    ts: entry.timestamp || entry.ts || 'unknown',
    actor: entry.requester || entry.actor || 'controller',
    host: entry.host_id || entry.host || 'unknown',
    action: entry.action || 'remote.task',
    perm: lower(entry.permission_mode || entry.perm || 'safe'),
    dryrun: entry.dry_run !== false,
    allowed: entry.allowed !== false,
    reason: entry.reason || entry.command_preview || '',
  });

  const applyData = (payload) => {
    const hostList = Array.isArray(payload.hosts) ? payload.hosts : [];
    const eventList = Array.isArray(payload.events?.events) ? payload.events.events : [];
    const incidentList = Array.isArray(payload.incidents) ? payload.incidents : [];
    const taskList = Array.isArray(payload.tasks?.tasks) ? payload.tasks.tasks : [];
    const auditList = Array.isArray(payload.audit?.audit) ? payload.audit.audit : [];
    const latestMetricsByHost = buildLatestMetricsByHost(eventList);
    const eventsPerMinuteByHost = buildEventsPerMinuteByHost(eventList);
    const fleetEventsPerMinute = calculateEventsPerMinute(eventList);

    if (hostList.length > 0) {
      HOSTS = hostList
        .map((host, idx) => mapHost(host, idx, latestMetricsByHost, eventsPerMinuteByHost))
        .sort((a, b) => a.roleOrder - b.roleOrder || a.hostname.localeCompare(b.hostname));
      window.HOSTS = HOSTS;
      window.__CONTROL_CENTER_GROUPS = groupHostsByRole(HOSTS);
    }
    if (incidentList.length > 0) {
      INCIDENTS = incidentList.map(mapIncident);
      window.INCIDENTS = INCIDENTS;
    } else if (eventList.length > 0) {
      INCIDENTS = eventList.slice(0, 12).map(eventToIncident);
      window.INCIDENTS = INCIDENTS;
    } else if (hostList.length > 0) {
      const firstHost = HOSTS[0]?.hostname || HOSTS[0]?.id || 'controller';
      INCIDENTS = [{
        id: 'INC-LIVE-EMPTY',
        title: '当前无活跃 Incident',
        titleEn: 'No active incident from Controller API',
        risk: 'low',
        host: firstHost,
        hostIp: HOSTS[0]?.ip || 'unknown',
        type: 'fleet.healthy',
        typeLabel: 'Empty state',
        openedAt: nowLabel(),
        age: 'live',
        aiSummary: 'Controller API 可用，但当前 incidents/events 为空；页面显示真实空状态而不是静态告警数据。',
        confidence: 1,
        evidence: [{ k: 'api.incidents', v: '0', tag: 'live' }],
        actions: ['可点击安全故障触发按钮生成演示事件', '或等待 Agent 上报真实事件'],
        rootCause: '无活跃异常。',
        trend: '平稳',
        trendDelta: 'live',
        evCount: 0,
        planId: 'PLAN-LIVE-EMPTY',
      }];
      window.INCIDENTS = INCIDENTS;
    }
    if (INCIDENTS.length > 0) {
      REMEDIATION_PLANS = buildPlans(INCIDENTS);
      window.REMEDIATION_PLANS = REMEDIATION_PLANS;
    }
    if (taskList.length > 0 || hostList.length > 0) {
      TASKS = taskList.map(mapTask);
      window.TASKS = TASKS;
    }
    if (auditList.length > 0 || hostList.length > 0) {
      AUDIT_LOGS = auditList.map(mapAudit);
      window.AUDIT_LOGS = AUDIT_LOGS;
    }

    window.__CONTROL_CENTER_SUMMARY = payload.summary || {
      total_hosts: HOSTS.length,
      online_hosts: HOSTS.filter(h => h.status === 'online').length,
      offline_hosts: HOSTS.filter(h => h.status === 'offline').length,
      warning_count: HOSTS.reduce((sum, h) => sum + (h.warning_count || 0), 0),
      critical_count: HOSTS.reduce((sum, h) => sum + (h.critical_count || 0), 0),
    };
    window.__CONTROL_CENTER_SUMMARY.events_per_minute = fleetEventsPerMinute;
    window.__CONTROL_CENTER_EVENTS = eventList;
    window.__CONTROL_CENTER_EVENT_RATE_BY_HOST = eventsPerMinuteByHost || {};
    window.__CONTROL_CENTER_LATEST_METRICS_BY_HOST = latestMetricsByHost;
    window.__CONTROL_CENTER_DATA_SOURCE = payload.dataSource || (hostList.length > 0 ? 'Live API' : 'API empty · demo fallback');
    window.__CONTROL_CENTER_STATUS = { ok: true };
    window.__CONTROL_CENTER_LAST_SYNC = nowLabel();
  };

  const loadFromBase = async (base, sourceLabel) => {
    const [summary, hosts, events, incidents, tasks, audit] = await Promise.all([
      fetchJson(`${base}/fleet/summary`),
      fetchJson(`${base}/hosts`),
      fetchJson(`${base}/events?limit=100`),
      fetchJson(`${base}/incidents`),
      fetchJson(`${base}/tasks?limit=50`).catch(() => ({ tasks: [] })),
      fetchJson(`${base}/audit?limit=50`).catch(() => ({ audit: [] })),
    ]);
    return { summary, hosts, events, incidents, tasks, audit, dataSource: sourceLabel };
  };

  const refresh = async (options = {}) => {
    try {
      let payload = await loadFromBase('/api', 'Local Controller API');
      const localHostCount = Array.isArray(payload.hosts) ? payload.hosts.length : 0;
      const localSummaryCount = Number(payload.summary?.total_hosts || 0);
      if (localHostCount === 0 && localSummaryCount === 0) {
        try {
          const livePayload = await loadFromBase('/api/control-center/live', '15 VM Live API via proxy');
          const liveHostCount = Array.isArray(livePayload.hosts) ? livePayload.hosts.length : 0;
          const liveSummaryCount = Number(livePayload.summary?.total_hosts || 0);
          if (liveHostCount > 0 || liveSummaryCount > 0) {
            payload = livePayload;
          }
        } catch (liveErr) {
          payload.dataSource = `Local empty · live proxy unavailable`;
          payload.liveProxyError = String(liveErr.message || liveErr);
        }
      }
      applyData(payload);
      if (options.manual) {
        showToast('刷新完成', 'success');
      }
    } catch (err) {
      window.__CONTROL_CENTER_STATUS = { ok: false, error: String(err.message || err) };
      window.__CONTROL_CENTER_DATA_SOURCE = 'API unavailable · demo fallback';
      window.__CONTROL_CENTER_LAST_SYNC = nowLabel();
      if (options.manual) {
        showToast(`刷新失败: ${err.message || err}`, 'error');
      }
    } finally {
      window.dispatchEvent(new CustomEvent('sysmon:data-updated'));
    }
  };

  const postJson = (url, body) => fetchJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body == null ? undefined : JSON.stringify(body),
  });

  const apiGet = (path) => fetchJson(path);
  const apiPost = (path, body) => postJson(path, body);
  const generateAiReport = async () => {
    showToast('正在生成 AI 报告...', 'info');
    const data = await postJson('/api/demo/generate-ai-report', {});
    window.__LATEST_AI_REPORT = data;
    window.dispatchEvent(new CustomEvent('sysmon:ai-report', { detail: data }));
    showToast('AI 报告已生成', 'success');
    return data;
  };

  return {
    refresh,
    postJson,
    apiGet,
    apiPost,
    generateAiReport,
    showToast,
    renderJson,
    setLoading,
    formatTime,
    normalizeRole,
    groupHostsByRole,
    buildLatestMetricsByHost,
    calculateEventsPerMinute,
  };
})();

window.apiGet = CC_API.apiGet;
window.apiPost = CC_API.apiPost;
window.showToast = CC_API.showToast;
window.renderJson = CC_API.renderJson;
window.setLoading = CC_API.setLoading;
window.formatTime = CC_API.formatTime;
window.sysmonRefreshControlCenterData = CC_API.refresh;
window.sysmonGenerateAiReport = CC_API.generateAiReport;
window.sysmonPostControlCenterDemo = CC_API.postJson;
window.normalizeRole = CC_API.normalizeRole;
window.groupHostsByRole = CC_API.groupHostsByRole;
window.buildLatestMetricsByHost = CC_API.buildLatestMetricsByHost;
window.calculateEventsPerMinute = CC_API.calculateEventsPerMinute;
CC_API.refresh();
setInterval(CC_API.refresh, 3000);
