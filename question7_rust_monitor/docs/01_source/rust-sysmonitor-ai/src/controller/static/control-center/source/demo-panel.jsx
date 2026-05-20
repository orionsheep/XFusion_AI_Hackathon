// Final demo control panel: fixed, audited API calls only.

const DemoControlPanel = ({ onRefresh }) => {
  const collectors = ['cpu', 'memory', 'disk', 'inode', 'process', 'fd', 'zombie', 'network', 'iodelay', 'custom', 'file_event'];
  const explainFixtures = [
    'high_cpu_event',
    'high_memory_event',
    'high_disk_event',
    'process_down_event',
    'fd_high_event',
    'zombie_high_event',
    'file_deleted_event',
    'network_down_event',
    'iodelay_high_event',
    'custom_failed_event',
  ];
  const remediationFixtures = ['high_disk_event', 'process_down_event', 'custom_failed_event'];
  const [collector, setCollector] = React.useState('cpu');
  const [explainFixture, setExplainFixture] = React.useState('high_disk_event');
  const [remediateFixture, setRemediateFixture] = React.useState('high_disk_event');
  const [loading, setLoading] = React.useState('');
  const [result, setResult] = React.useState({
    action: 'ready',
    message: 'Control Center 使用真实 Controller API；API 不可用时页面明确显示 demo fallback。',
  });

  const run = async (label, request) => {
    setLoading(label);
    try {
      const data = await request();
      setResult(data);
      if (onRefresh) onRefresh();
    } catch (err) {
      setResult({ ok: false, action: label, error: String(err.message || err) });
    } finally {
      setLoading('');
    }
  };

  const trigger = (name) => run(`trigger.${name}`, () => window.sysmonPostControlCenterDemo(`/api/demo/trigger/${name}`, {}));

  return (
    <div className="demo-panel">
      <div className="demo-panel-head">
        <div>
          <div className="demo-panel-title">最终 Demo 验证面板</div>
          <div className="demo-panel-sub">固定安全动作 · 无 Web Terminal · 无任意命令输入 · 本地 AI-lite</div>
        </div>
        <span className="permission-badge pm-safe"><Icon name="shield" size={11}/>dry-run / allowlist</span>
      </div>
      <div className="demo-grid">
        <div className="demo-box">
          <div className="demo-label">Collector</div>
          <div className="row" style={{ gap: 8 }}>
            <select value={collector} onChange={e => setCollector(e.target.value)} className="demo-select">
              {collectors.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <button className="btn" disabled={!!loading} onClick={() => run('collector', () => window.sysmonPostControlCenterDemo(`/api/demo/collector/${collector}`, {}))}>
              <Icon name="play" size={11}/>Run
            </button>
          </div>
        </div>
        <div className="demo-box">
          <div className="demo-label">AI-lite Explain</div>
          <div className="row" style={{ gap: 8 }}>
            <select value={explainFixture} onChange={e => setExplainFixture(e.target.value)} className="demo-select">
              {explainFixtures.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <button className="btn" disabled={!!loading} onClick={() => run('explain', () => window.sysmonPostControlCenterDemo('/api/demo/explain', { fixture: explainFixture }))}>
              <Icon name="ai" size={11}/>Explain
            </button>
          </div>
        </div>
        <div className="demo-box">
          <div className="demo-label">Remediation Dry-run</div>
          <div className="row" style={{ gap: 8 }}>
            <select value={remediateFixture} onChange={e => setRemediateFixture(e.target.value)} className="demo-select">
              {remediationFixtures.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
            <button className="btn" disabled={!!loading} onClick={() => run('remediate-dry-run', () => window.sysmonPostControlCenterDemo('/api/demo/remediate-dry-run', { fixture: remediateFixture }))}>
              <Icon name="remediation" size={11}/>Dry-run
            </button>
          </div>
        </div>
        <div className="demo-box">
          <div className="demo-label">Safe Fault Injection</div>
          <div className="demo-actions">
            <button className="btn btn-ghost" disabled={!!loading} onClick={() => trigger('file-event')}>File Event</button>
            <button className="btn btn-ghost" disabled={!!loading} onClick={() => trigger('cpu-stress')}>CPU Stress</button>
            <button className="btn btn-ghost" disabled={!!loading} onClick={() => trigger('custom-fail')}>Custom Fail</button>
            <button className="btn btn-ghost" disabled={!!loading} onClick={() => trigger('custom-recover')}>Recover</button>
          </div>
        </div>
      </div>
      <div className="demo-result">
        <div className="demo-result-head">
          <span className="mono">{loading ? `running ${loading}...` : (result.action || 'result')}</span>
          <span>{result.ok === false ? 'error' : 'ready'}</span>
        </div>
        <pre>{JSON.stringify(result, null, 2)}</pre>
      </div>
    </div>
  );
};

window.DemoControlPanel = DemoControlPanel;
