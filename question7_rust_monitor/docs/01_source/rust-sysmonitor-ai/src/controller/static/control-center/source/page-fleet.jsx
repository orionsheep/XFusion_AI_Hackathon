// Fleet Overview — hero page

const SummaryCard = ({ label, sub, value, delta, tone }) => (
  <div className={'summary-card' + (tone ? ' tone-' + tone : '')}>
    <div className="label">{label}<span style={{ color: 'var(--text-4)', textTransform: 'none', fontFamily: 'var(--font-mono)' }}>{sub}</span></div>
    <div className="value">{value}</div>
    {delta && <div className="delta">{delta}</div>}
  </div>
);

const FleetSummary = () => {
  const summary = window.__CONTROL_CENTER_SUMMARY || {};
  const events = window.__CONTROL_CENTER_EVENTS || [];
  const aiReports = events.filter(e => e.ai_report).length;
  const generatedReports = window.__LATEST_AI_REPORT ? 1 : 0;
  const total = summary.total_hosts ?? HOSTS.length;
  const online = summary.online_hosts ?? HOSTS.filter(h => h.status === 'online').length;
  const offline = summary.offline_hosts ?? HOSTS.filter(h => h.status === 'offline').length;
  const warnings = summary.warning_count ?? HOSTS.reduce((sum, h) => sum + (h.warning_count || 0), 0);
  const critical = summary.critical_count ?? HOSTS.reduce((sum, h) => sum + (h.critical_count || 0), 0);
  const eventsPerMinute = summary.events_per_minute;
  return (
    <div className="summary-grid">
      <SummaryCard label="总主机数" sub="hosts" value={total} delta={window.__CONTROL_CENTER_DATA_SOURCE || 'loading'}/>
      <SummaryCard label="在线" sub="online" value={online} tone="good" delta={total ? `${Math.round(online / total * 100)}% 心跳正常` : 'N/A'}/>
      <SummaryCard label="离线" sub="offline" value={offline} delta={offline ? '需要确认 heartbeat' : '—'}/>
      <SummaryCard label="Critical" sub="events" value={critical} tone={critical ? 'critical' : undefined} delta="来自 Controller API"/>
      <SummaryCard label="Warnings" sub="warnings" value={warnings} tone={warnings ? 'warn' : undefined} delta="来自 Controller API"/>
      <SummaryCard label="Events/min" sub="last 60s" value={eventsPerMinute ?? 'N/A'} tone="accent" delta="由 events timestamp 计算"/>
      <SummaryCard label="AI 报告" sub="generated" value={aiReports + generatedReports} delta={aiReports ? 'events.ai_report' : generatedReports ? 'manual generated' : '可手动生成'}/>
      <SummaryCard label="处置模式" sub="mode" value={<><span style={{ fontSize: 16, color: '#c4b5fd' }}>Dry-run</span><span style={{ fontSize: 13, color: 'var(--text-3)' }}> only</span></>} delta="无真实写操作"/>
    </div>
  );
};

// Topology grouped by role
const FleetTopology = ({ onSelectHost, selectedId }) => {
  const grouped = window.__CONTROL_CENTER_GROUPS || GROUPS.map(g => ({
    ...g,
    hosts: HOSTS.filter(h => h.group === g.id),
  }));
  return (
    <div className="card">
      <div className="card-head">
        <div className="card-title">
          集群拓扑
          <span className="card-sub" style={{ fontWeight: 400, marginLeft: 6 }}>{HOSTS.length} nodes · grouped by normalized role</span>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <span className="row" style={{ gap: 4, fontSize: 11, color: 'var(--text-3)' }}>
            <span className="dot dot-success" style={{ width: 5, height: 5, borderRadius: 999 }}/>healthy
          </span>
          <span className="row" style={{ gap: 4, fontSize: 11, color: 'var(--text-3)' }}>
            <span className="dot dot-amber" style={{ width: 5, height: 5, borderRadius: 999 }}/>warn
          </span>
          <span className="row" style={{ gap: 4, fontSize: 11, color: 'var(--text-3)' }}>
            <span className="dot dot-danger" style={{ width: 5, height: 5, borderRadius: 999 }}/>critical
          </span>
        </div>
      </div>
      <div className="card-body">
        <div className="topology">
          {grouped.map(g => (
            <div key={g.id} className="topo-row">
              <div className="topo-label">
                <div className="role">{g.label.split(' · ')[0]}</div>
                <div className="count">{g.hosts.length} {g.hosts.length === 1 ? 'node' : 'nodes'}</div>
              </div>
              <div className="topo-nodes">
                {g.hosts.map(h => (
                  <TopologyNode key={h.id} host={h} selected={h.id === selectedId} onClick={() => onSelectHost(h)}/>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const ClusterHealth = () => {
  const numericHosts = (key) => HOSTS.filter(h => isMetricNumber(h[key]));
  const avgMetric = (key) => {
    const hosts = numericHosts(key);
    if (!hosts.length) return 'N/A';
    return `${(hosts.reduce((s, h) => s + h[key], 0) / hosts.length).toFixed(1)}%`;
  };
  // CPU usage distribution donut
  const cpuBuckets = numericHosts('cpu').reduce((acc, h) => {
    if (h.cpu >= 80) acc.crit++;
    else if (h.cpu >= 60) acc.high++;
    else if (h.cpu >= 40) acc.med++;
    else acc.low++;
    return acc;
  }, { low: 0, med: 0, high: 0, crit: 0 });

  const memBuckets = numericHosts('mem').reduce((acc, h) => {
    if (h.mem >= 80) acc.crit++;
    else if (h.mem >= 60) acc.high++;
    else if (h.mem >= 40) acc.med++;
    else acc.low++;
    return acc;
  }, { low: 0, med: 0, high: 0, crit: 0 });

  const diskItems = [...HOSTS]
    .filter(h => isMetricNumber(h.disk))
    .sort((a, b) => b.disk - a.disk)
    .slice(0, 8)
    .map(h => ({ label: h.hostname, value: h.disk }));
  const processTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.procs) ? h.procs : 0), 0);
  const threadTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.threads) ? h.threads : 0), 0);
  const fdValues = HOSTS.map(h => h.fd).filter(isMetricNumber);
  const zombieTotal = HOSTS.reduce((s, h) => s + (isMetricNumber(h.zombies) ? h.zombies : 0), 0);

  return (
    <div className="grid-3" style={{ marginTop: 14 }}>
      <div className="card">
        <div className="card-head">
          <div className="card-title">CPU 使用率分布<span className="count">{HOSTS.length}</span></div>
          <span className="card-sub">avg {avgMetric('cpu')}</span>
        </div>
        <div className="card-body">
          <div className="row" style={{ gap: 18 }}>
            <Donut
              segments={[
                { value: cpuBuckets.low, color: 'var(--success)' },
                { value: cpuBuckets.med, color: 'var(--info)' },
                { value: cpuBuckets.high, color: 'var(--amber)' },
                { value: cpuBuckets.crit, color: 'var(--danger)' },
              ]}
              size={110}
              thickness={14}
              centerValue={HOSTS.length}
              centerLabel="hosts"
            />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                { label: '< 40%', value: cpuBuckets.low, color: 'var(--success)' },
                { label: '40 – 60%', value: cpuBuckets.med, color: 'var(--info)' },
                { label: '60 – 80%', value: cpuBuckets.high, color: 'var(--amber)' },
                { label: '≥ 80%', value: cpuBuckets.crit, color: 'var(--danger)' },
              ].map((d, i) => (
                <div key={i} className="row" style={{ justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-2)' }}>
                  <span className="row" style={{ gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: d.color }}/>
                    {d.label}
                  </span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title">内存使用率分布<span className="count">{HOSTS.length}</span></div>
          <span className="card-sub">avg {avgMetric('mem')}</span>
        </div>
        <div className="card-body">
          <div className="row" style={{ gap: 18 }}>
            <Donut
              segments={[
                { value: memBuckets.low, color: 'var(--success)' },
                { value: memBuckets.med, color: 'var(--info)' },
                { value: memBuckets.high, color: 'var(--amber)' },
                { value: memBuckets.crit, color: 'var(--danger)' },
              ]}
              size={110}
              thickness={14}
              centerValue={HOSTS.length}
              centerLabel="hosts"
            />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                { label: '< 40%', value: memBuckets.low, color: 'var(--success)' },
                { label: '40 – 60%', value: memBuckets.med, color: 'var(--info)' },
                { label: '60 – 80%', value: memBuckets.high, color: 'var(--amber)' },
                { label: '≥ 80%', value: memBuckets.crit, color: 'var(--danger)' },
              ].map((d, i) => (
                <div key={i} className="row" style={{ justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-2)' }}>
                  <span className="row" style={{ gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: d.color }}/>
                    {d.label}
                  </span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title">进程 / 线程 / FD<span className="count">fleet</span></div>
          <span className="card-sub">aggregated</span>
        </div>
        <div className="card-body">
          <div className="grid-2" style={{ gap: 16 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>进程数</div>
              <div className="mono" style={{ fontSize: 22, color: 'var(--text-1)', marginTop: 2 }}>
                {processTotal ? processTotal.toLocaleString() : 'N/A'}
              </div>
              <Sparkline data={[1620, 1640, 1635, 1650, 1648, 1660, 1672, 1668, 1680]} color="var(--info)" height={20}/>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>线程数</div>
              <div className="mono" style={{ fontSize: 22, color: 'var(--text-1)', marginTop: 2 }}>
                {threadTotal ? threadTotal.toLocaleString() : 'N/A'}
              </div>
              <Sparkline data={[7400, 7420, 7480, 7500, 7520, 7540, 7560, 7580, 7600]} color="var(--violet)" height={20}/>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>FD 平均</div>
              <div className="mono" style={{ fontSize: 22, color: 'var(--text-1)', marginTop: 2 }}>
                {fdValues.length ? Math.round(fdValues.reduce((s, fd) => s + fd, 0) / fdValues.length) : 'N/A'}
              </div>
              <Sparkline data={[110, 118, 122, 128, 132, 130, 134, 138, 142]} color="var(--info)" height={20}/>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Zombie 总数</div>
              <div className="mono" style={{ fontSize: 22, color: '#ff9d96', marginTop: 2 }}>
                {zombieTotal || 'N/A'}
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}> / {HOSTS.length}</span>
              </div>
              <Sparkline data={[0, 0, 1, 2, 3, 5, 6, 7, 8]} color="var(--danger)" height={20}/>
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ gridColumn: 'span 2' }}>
        <div className="card-head">
          <div className="card-title">Incident 风险时间线<span className="count">last 12h</span></div>
          <div className="row" style={{ gap: 12, fontSize: 11, color: 'var(--text-3)' }}>
            <span className="row" style={{ gap: 4 }}><span style={{ width: 8, height: 8, background: 'var(--danger)', borderRadius: 2 }}/>critical</span>
            <span className="row" style={{ gap: 4 }}><span style={{ width: 8, height: 8, background: 'var(--amber)', borderRadius: 2 }}/>high</span>
            <span className="row" style={{ gap: 4 }}><span style={{ width: 8, height: 8, background: 'var(--info)', borderRadius: 2 }}/>medium</span>
            <span className="row" style={{ gap: 4 }}><span style={{ width: 8, height: 8, background: 'var(--success)', borderRadius: 2 }}/>low</span>
          </div>
        </div>
        <div className="card-body">
          <LineChart
            data={INCIDENT_TIMELINE}
            series={[
              { key: 'critical', color: 'var(--danger)', fill: true },
              { key: 'high', color: 'var(--amber)', fill: false },
              { key: 'medium', color: 'var(--info)', fill: false },
              { key: 'low', color: 'var(--success)', fill: false },
            ]}
            height={150}
            yMax={5}
          />
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title">磁盘使用率 · 主机排序<span className="count">top 8</span></div>
          <span className="card-sub">threshold 85%</span>
        </div>
        <div className="card-body">
          {diskItems.length ? <HBarChart items={diskItems}/> : <Empty icon="metric" label="Recent Controller events do not include disk.usage metrics yet."/>}
        </div>
      </div>
    </div>
  );
};

const IncidentList = ({ onSelect, selectedId, full = false }) => (
  <div className="card">
    <div className="card-head">
      <div className="card-title">最近 Incidents<span className="count">{INCIDENTS.length}</span></div>
      <span className="card-sub">实时 · 按 risk 排序</span>
    </div>
    <div className="card-body flush">
      {INCIDENTS.slice(0, full ? INCIDENTS.length : 4).map(inc => (
        <div key={inc.id}
             className={'incident-card' + (selectedId === inc.id ? ' sel' : '')}
             onClick={() => onSelect && onSelect(inc)}>
          <div className="ic-head">
            <RiskBadge level={inc.risk}/>
            <span className="ic-title">{inc.title}</span>
            <span className="card-sub mono">{inc.id}</span>
          </div>
          <div className="ic-meta">
            <span className="mono">{inc.host}</span>
            <span className="sep">·</span>
            <span>{inc.typeLabel}</span>
            <span className="sep">·</span>
            <span>{inc.age}</span>
          </div>
          <div className="ic-ai">
            <span className="label">AI 诊断</span>
            {inc.aiSummary.slice(0, 110)}{inc.aiSummary.length > 110 && '…'}
          </div>
          <div className="ic-foot">
            <span className="ic-evidence">
              <span className="mono" style={{ color: 'var(--text-2)' }}>{inc.evCount}</span>
              <span style={{ color: 'var(--text-3)' }}> evidence</span>
              <span style={{ color: 'var(--text-4)' }}> · </span>
              <span style={{ color: 'var(--text-2)' }}>建议 {inc.actions.length} 项</span>
            </span>
            <DryRunBadge/>
          </div>
        </div>
      ))}
    </div>
  </div>
);

const FleetOverview = ({ onOpenHost, onOpenIncident }) => {
  const [selectedHost, setSelectedHost] = React.useState(null);

  return (
    <div className="page">
      <PageHeader
        title="集群总览"
        subtitle={`Fleet Overview · ${window.__CONTROL_CENTER_DATA_SOURCE || 'connecting'} · last sync ${window.__CONTROL_CENTER_LAST_SYNC || 'waiting'}`}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
            <button className="btn"><Icon name="filter" size={13}/>视图</button>
            <button className="btn btn-primary" onClick={() => window.sysmonGenerateAiReport && window.sysmonGenerateAiReport()}><Icon name="bolt" size={13}/>生成 AI 报告</button>
          </>
        }
      />
      <FleetSummary/>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 14, alignItems: 'start' }}>
        <div className="col">
          <FleetTopology onSelectHost={(h) => onOpenHost(h)} selectedId={selectedHost?.id}/>
          <ClusterHealth/>
        </div>
        <div className="col" style={{ position: 'sticky', top: 14 }}>
          <IncidentList onSelect={onOpenIncident}/>
        </div>
      </div>
    </div>
  );
};

window.FleetOverview = FleetOverview;
window.IncidentList = IncidentList;
