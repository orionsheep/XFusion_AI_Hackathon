// Main App

const pageFromLocation = () => {
  const known = new Set(NAV_ITEMS.map(item => item.id));
  const hashPage = window.location.hash.replace(/^#\/?/, '');
  if (known.has(hashPage)) return hashPage;
  const match = window.location.pathname.match(/\/control-center\/([^/]+)/);
  if (match && known.has(match[1])) return match[1];
  return 'fleet';
};

const App = () => {
  const [page, setPage] = React.useState(pageFromLocation());
  const [dataVersion, setDataVersion] = React.useState(0);
  const [drawer, setDrawer] = React.useState(null); // { type: 'host'|'incident', payload }
  const [hostDetail, setHostDetail] = React.useState(null); // host obj — when set, replaces page

  React.useEffect(() => {
    const onData = () => setDataVersion(v => v + 1);
    const onPop = () => setPage(pageFromLocation());
    window.addEventListener('sysmon:data-updated', onData);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('sysmon:data-updated', onData);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Use this to open a host: clicking from fleet/hosts opens drawer
  const openHostDrawer = (host) => setDrawer({ type: 'host', payload: host });
  const openHostFull = (host) => { setHostDetail(host); setPage('hosts'); setDrawer(null); };
  const openIncident = (inc) => {
    setPage('incidents');
    setDrawer(null);
    // Pass via window for simplicity
    window.__initialIncident = inc;
  };

  // Reset host detail when navigating
  const handleNav = (id) => {
    setPage(id);
    const nextPath = id === 'fleet' ? '/control-center' : `/control-center/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ page: id }, '', nextPath);
    }
    if (id !== 'hosts') setHostDetail(null);
    setDrawer(null);
  };

  let content;
  if (page === 'fleet') {
    content = <FleetOverview onOpenHost={openHostDrawer} onOpenIncident={openIncident}/>;
  } else if (page === 'hosts') {
    content = hostDetail
      ? <HostDetail host={hostDetail} onBack={() => setHostDetail(null)}/>
      : <HostsList onOpenHost={openHostDrawer}/>;
  } else if (page === 'incidents' || page === 'ai') {
    content = <IncidentCenter initialIncident={window.__initialIncident} onOpenHost={openHostDrawer}/>;
  } else if (page === 'ai-chat') {
    content = <AIChat/>;
  } else if (page === 'metrics') {
    content = <Metrics/>;
  } else if (page === 'remediation') {
    content = <Remediation onOpenIncident={openIncident}/>;
  } else if (page === 'tasks') {
    content = <Tasks/>;
  } else if (page === 'audit') {
    content = <AuditLogs/>;
  } else if (page === 'settings') {
    content = <SettingsPage/>;
  }

  return (
    <div className="app">
      <Sidebar active={page} onChange={handleNav}/>
      <Topbar dataVersion={dataVersion}/>
      <div className="main" key={page}>
        {window.__CONTROL_CENTER_STATUS?.ok === false && (
          <div className="page" style={{ paddingBottom: 0 }}>
            <div className="card" style={{ borderColor: 'rgba(245, 165, 36, 0.35)' }}>
              <div className="card-body compact row" style={{ gap: 8, color: 'var(--text-2)' }}>
                <Icon name="warn" size={13} stroke="#fbcb73"/>
                <span>API unavailable / showing demo data: {window.__CONTROL_CENTER_STATUS.error}</span>
              </div>
            </div>
          </div>
        )}
        {content}
        <DemoControlPanel onRefresh={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData()}/>
      </div>

      {drawer?.type === 'host' && (
        <Drawer
          open
          onClose={() => setDrawer(null)}
          title={<span className="row" style={{ gap: 8 }}>
            <HostStatusDot status={drawer.payload.status} risk={drawer.payload.risk}/>
            <span className="mono">{drawer.payload.hostname}</span>
            <RiskBadge level={drawer.payload.risk}/>
          </span>}
          subtitle={`${drawer.payload.ip} · ${drawer.payload.roleLabel} · uptime ${drawer.payload.uptime}`}
        >
          <HostDrawerBody host={drawer.payload} onOpenFull={() => openHostFull(drawer.payload)}/>
        </Drawer>
      )}
    </div>
  );
};

// Simple settings stub
const SettingsPage = () => (
  <div className="page">
    <PageHeader title="设置" subtitle="Settings · controller policy · allowlist · 通知"/>
    <div className="grid-2">
      <div className="card">
        <div className="card-head"><div className="card-title">Permission Modes</div></div>
        <div className="card-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between', padding: '10px 12px', background: 'var(--bg-2)', borderRadius: 'var(--r-2)', border: '1px solid rgba(45, 189, 110, 0.25)' }}>
              <div>
                <div className="row" style={{ gap: 8 }}><PermBadge mode="safe"/><span style={{ color: 'var(--text-1)', fontSize: 13 }}>只读 / 诊断</span></div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>仅允许 inspect / read 类动作 · 当前默认</div>
              </div>
              <span className="risk risk-low"><Icon name="check" size={9}/>&nbsp;Active</span>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', padding: '10px 12px', background: 'var(--bg-2)', borderRadius: 'var(--r-2)', border: '1px solid var(--border-1)' }}>
              <div>
                <div className="row" style={{ gap: 8 }}><PermBadge mode="ops"/><span style={{ color: 'var(--text-1)', fontSize: 13 }}>受控写操作</span></div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>允许 allowlist 内的写操作 · dry-run 自动开启</div>
              </div>
              <button className="btn">切换</button>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', padding: '10px 12px', background: 'rgba(240, 71, 61, 0.04)', borderRadius: 'var(--r-2)', border: '1px solid rgba(240, 71, 61, 0.2)' }}>
              <div>
                <div className="row" style={{ gap: 8 }}><PermBadge mode="danger"/><span style={{ color: '#ff9d96', fontSize: 13 }}>真实执行未暴露</span></div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>Control Center 不提供任意命令输入或 Web SSH</div>
              </div>
              <button className="btn btn-danger" disabled style={{ opacity: 0.7 }}>不可用</button>
            </div>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><div className="card-title">Agent Fleet</div></div>
        <div className="card-body">
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '6px 0' }}>
            <span className="muted">Controller API</span>
            <span className="mono" style={{ color: 'var(--text-1)' }}>{window.__CONTROL_CENTER_DATA_SOURCE || 'connecting'}</span>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '6px 0' }}>
            <span className="muted">Fleet</span>
            <span className="mono" style={{ color: 'var(--text-1)' }}>{window.__CONTROL_CENTER_SUMMARY?.online_hosts ?? 0} / {window.__CONTROL_CENTER_SUMMARY?.total_hosts ?? 0}</span>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '6px 0' }}>
            <span className="muted">Safety mode</span>
            <span className="mono" style={{ color: 'var(--text-1)' }}>dry-run / allowlist</span>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '6px 0' }}>
            <span className="muted">LLM API</span>
            <span className="mono" style={{ color: 'var(--text-1)' }}>/api/ai-chat · key on server env</span>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '6px 0' }}>
            <span className="muted">Last sync</span>
            <span className="mono" style={{ color: 'var(--text-1)' }}>{window.__CONTROL_CENTER_LAST_SYNC || 'waiting'}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
);

window.App = App;

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
