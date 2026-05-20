// Metrics — simpler page with key fleet charts

const Metrics = () => {
  const events = window.__CONTROL_CENTER_EVENTS || [];
  const eventMetric = (event, names) => {
    const metric = (event.event?.metrics || []).find(item => names.includes(item.name));
    return metric && Number.isFinite(Number(metric.value)) ? Number(metric.value) : null;
  };
  const labelTime = (timestamp) => timestamp ? new Date(timestamp * 1000).toLocaleTimeString('zh-CN', { hour12: false }) : 'unknown';
  const metricTimeline = (names, key = 'value') => events
    .slice()
    .reverse()
    .map(event => ({ t: labelTime(event.timestamp), [key]: eventMetric(event, names) }))
    .filter(point => point[key] !== null)
    .slice(-36);
  const cpuTimeline = metricTimeline(['cpu.usage']);
  const memTimeline = metricTimeline(['memory.usage']);
  const ioTimeline = events
    .slice()
    .reverse()
    .map(event => ({
      t: labelTime(event.timestamp),
      busy: eventMetric(event, ['iodelay.busy_percent']),
      await: eventMetric(event, ['iodelay.await_approx_ms']),
    }))
    .filter(point => point.busy !== null || point.await !== null)
    .map(point => ({ ...point, busy: point.busy || 0, await: point.await || 0 }))
    .slice(-36);
  const eventBuckets = events.slice().reverse().reduce((acc, event) => {
    const key = labelTime(event.timestamp);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const eventsTimeline = Object.entries(eventBuckets)
    .map(([t, count]) => ({ t, events: count }))
    .slice(-36);

  return (
    <div className="page">
      <PageHeader
        title="指标监控"
        subtitle={`Metrics · live event snapshots · ${window.__CONTROL_CENTER_DATA_SOURCE || 'connecting'}`}
        actions={
          <>
            <div className="row" style={{ background: 'var(--bg-2)', border: '1px solid var(--border-2)', borderRadius: 'var(--r-2)', padding: 2 }}>
              {['1h', '6h', '24h', '7d'].map((t, i) => (
                <span key={t} style={{
                  padding: '4px 10px', fontSize: 11.5, borderRadius: 4,
                  background: t === '24h' ? 'var(--bg-3)' : 'transparent',
                  color: t === '24h' ? 'var(--text-1)' : 'var(--text-3)',
                  cursor: 'pointer', fontFamily: 'var(--font-mono)',
                }}>{t}</span>
              ))}
            </div>
            <button className="btn" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
          </>
        }
      />

      <div className="grid-2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head">
            <div className="card-title">CPU 使用率<span className="count">fleet avg / p95 / p99</span></div>
            <span className="card-sub">last 24h</span>
          </div>
          <div className="card-body">
            {cpuTimeline.length ? (
              <LineChart
                data={cpuTimeline}
                series={[{ key: 'value', color: 'var(--info)', fill: true }]}
                height={200}
                yMax={100}
                xLabels={cpuTimeline.map(d => d.t)}
              />
            ) : <Empty icon="metric" label="Recent events do not include cpu.usage metrics yet."/>}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div className="card-title">内存使用率<span className="count">fleet avg / p95 / p99</span></div>
            <span className="card-sub">last 24h</span>
          </div>
          <div className="card-body">
            {memTimeline.length ? (
              <LineChart
                data={memTimeline}
                series={[{ key: 'value', color: 'var(--violet)', fill: true }]}
                height={200}
                yMax={100}
                xLabels={memTimeline.map(d => d.t)}
              />
            ) : <Empty icon="metric" label="Recent events do not include memory.usage metrics yet."/>}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">I/O 状态<span className="count">vm-db-1</span></div>
            <span className="card-sub">busy · await(ms)</span>
          </div>
          <div className="card-body">
            {ioTimeline.length ? (
              <LineChart
                data={ioTimeline}
                series={[
                  { key: 'await', color: 'var(--danger)', fill: false },
                  { key: 'busy', color: 'var(--amber)', fill: true },
                ]}
                height={200}
                yMax={160}
                xLabels={ioTimeline.map(d => d.t)}
              />
            ) : <Empty icon="metric" label="Recent events do not include iodelay metrics yet."/>}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div className="card-title">事件速率<span className="count">events/min</span></div>
            <span className="card-sub">all hosts</span>
          </div>
          <div className="card-body">
            {eventsTimeline.length ? (
              <LineChart
                data={eventsTimeline}
                series={[{ key: 'events', color: 'var(--rust-2)', fill: true }]}
                height={200}
                yMax={Math.max(...eventsTimeline.map(d => d.events), 1)}
              />
            ) : <Empty icon="incident" label="No recent Controller events."/>}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title">主机指标快照<span className="count">15</span></div>
          <span className="card-sub">live</span>
        </div>
        <div className="card-body flush">
          <table className="dt">
            <thead>
              <tr>
                <th>主机</th>
                <th style={{ width: 220 }}>CPU 趋势</th>
                <th style={{ width: 220 }}>磁盘趋势</th>
                <th style={{ width: 80 }}>事件</th>
                <th style={{ width: 80 }}>Zombie</th>
                <th style={{ width: 80 }}>FD</th>
              </tr>
            </thead>
            <tbody>
              {HOSTS.map(h => (
                <tr key={h.id}>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="mono" style={{ color: 'var(--text-1)' }}>{h.hostname}</span>
                      <span className="role-badge">{h.role}</span>
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="mono" style={{ width: 36, color: h.cpu >= 60 ? '#fbcb73' : 'var(--text-1)' }}>{metricText(h.cpu, 0)}</span>
                      <Sparkline data={h.cpuSpark} color={h.cpu >= 60 ? 'var(--amber)' : 'var(--info)'} width={140} height={20}/>
                    </div>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="mono" style={{ width: 42, color: h.disk >= 85 ? '#ff8a80' : h.disk >= 70 ? '#fbcb73' : 'var(--text-1)' }}>{metricText(h.disk, 1)}</span>
                      <Sparkline data={h.diskSpark} color={h.disk >= 85 ? 'var(--danger)' : 'var(--info)'} width={140} height={20}/>
                    </div>
                  </td>
                  <td><span className="mono">{h.events1m}</span><span className="muted" style={{ fontSize: 10 }}>/min</span></td>
                  <td><span className="mono" style={{ color: h.zombies > 0 ? '#ff8a80' : 'var(--text-2)' }}>{metricText(h.zombies, 0)}</span></td>
                  <td><span className="mono">{metricText(h.fd, 0)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

window.Metrics = Metrics;
