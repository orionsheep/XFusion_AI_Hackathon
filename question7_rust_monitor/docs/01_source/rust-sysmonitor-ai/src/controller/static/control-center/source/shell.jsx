// App shell: sidebar + topbar + router

const NAV_ITEMS = [
  { id: 'fleet',       label: '集群总览',  sub: 'Fleet Overview',   icon: 'fleet' },
  { id: 'hosts',       label: '主机列表',  sub: 'Hosts',            icon: 'host', tag: '15' },
  { id: 'incidents',   label: '事件中心',  sub: 'Incidents',        icon: 'incident', tag: '6' },
  { id: 'metrics',     label: '指标监控',  sub: 'Metrics',          icon: 'metric' },
  { id: 'ai',          label: 'AI 分析',  sub: 'AI Analysis',      icon: 'ai' },
  { id: 'ai-chat',     label: 'AI 问答',  sub: 'AI Chat',          icon: 'ai' },
  { id: 'remediation', label: '处置建议',  sub: 'Remediation',      icon: 'remediation', tag: '3' },
  { id: 'tasks',       label: '远程任务',  sub: 'Tasks',            icon: 'tasks' },
  { id: 'audit',       label: '审计日志',  sub: 'Audit Logs',       icon: 'audit' },
  { id: 'settings',    label: '设置',     sub: 'Settings',         icon: 'settings' },
];

const Sidebar = ({ active, onChange }) => (
  <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark">R</div>
      <div className="brand-text">
        <div className="brand-name">Rust SysMonitor</div>
        <div className="brand-sub">AI Fleet · v0.9.4</div>
      </div>
    </div>
    <nav className="nav">
      <div className="nav-label">控制面</div>
      {NAV_ITEMS.slice(0, 1).map(it => (
        <a key={it.id} className={'nav-item' + (active === it.id ? ' active' : '')} onClick={() => onChange(it.id)}>
          <Icon name={it.icon} size={15}/>
          <span>{it.label}</span>
          {it.tag && <span className="nav-tag">{it.tag}</span>}
        </a>
      ))}
      <div className="nav-label">资产</div>
      {NAV_ITEMS.slice(1, 4).map(it => (
        <a key={it.id} className={'nav-item' + (active === it.id ? ' active' : '')} onClick={() => onChange(it.id)}>
          <Icon name={it.icon} size={15}/>
          <span>{it.label}</span>
          {it.tag && <span className="nav-tag">{it.tag}</span>}
        </a>
      ))}
      <div className="nav-label">智能运维</div>
      {NAV_ITEMS.slice(4, 8).map(it => (
        <a key={it.id} className={'nav-item' + (active === it.id ? ' active' : '')} onClick={() => onChange(it.id)}>
          <Icon name={it.icon} size={15}/>
          <span>{it.label}</span>
          {it.tag && <span className="nav-tag">{it.tag}</span>}
        </a>
      ))}
      <div className="nav-label">合规</div>
      {NAV_ITEMS.slice(8, 10).map(it => (
        <a key={it.id} className={'nav-item' + (active === it.id ? ' active' : '')} onClick={() => onChange(it.id)}>
          <Icon name={it.icon} size={15}/>
          <span>{it.label}</span>
          {it.tag && <span className="nav-tag">{it.tag}</span>}
        </a>
      ))}
    </nav>
    <div className="sidebar-footer">
      <span className="dot dot-success dot-pulse" style={{ width: 6, height: 6, borderRadius: 999 }}/>
      <span>controller · 192.168.150.10</span>
    </div>
  </aside>
);

const Topbar = ({ pageTitle, pageSub }) => {
  const [refreshing, setRefreshing] = React.useState(false);
  const summary = window.__CONTROL_CENTER_SUMMARY || {};
  const dataSource = window.__CONTROL_CENTER_DATA_SOURCE || 'Connecting';
  const total = summary.total_hosts ?? HOSTS.length;
  const online = summary.online_hosts ?? HOSTS.filter(h => h.status === 'online').length;
  const controllerStatus = window.__CONTROL_CENTER_STATUS?.ok === false ? 'Degraded' : 'Online';
  const lastSync = window.__CONTROL_CENTER_LAST_SYNC || 'waiting';
  const refreshNow = async () => {
    if (!window.sysmonRefreshControlCenterData) return;
    setRefreshing(true);
    try {
      await window.sysmonRefreshControlCenterData({ manual: true });
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <header className="topbar">
      <div className="tb-section" style={{ flex: 1, minWidth: 0 }}>
        <button className="env-selector">
          <span className="env-dot"/>
          <span style={{ fontWeight: 500 }}>FusionXpark Lab</span>
          <span className="muted mono" style={{ fontSize: 11 }}>{dataSource}</span>
          <Icon name="chevronDown" size={12}/>
        </button>
        <div className="tb-divider"/>
        <span className="permission-badge pm-safe">
          <Icon name="shield" size={11}/>
          Permission · Safe
        </span>
        <div className="tb-divider"/>
        <StatusPill tone={controllerStatus === 'Online' ? 'success' : 'amber'}><span className="v">Controller</span>&nbsp;{controllerStatus}</StatusPill>
        <StatusPill tone={online === total && total > 0 ? 'success' : 'amber'}><span className="v">{online}</span>&nbsp;/&nbsp;<span className="v">{total}</span>&nbsp;Nodes</StatusPill>
        <span className="status-pill">
          <Icon name="refresh" size={10} stroke="var(--text-3)"/>
          <span>Last sync&nbsp;<span className="v">{lastSync}</span></span>
        </span>
        <button className="btn btn-ghost" disabled={refreshing} onClick={refreshNow}>
          <Icon name="refresh" size={12}/>{refreshing ? '刷新中...' : '刷新'}
        </button>
      </div>
      <div className="tb-section">
        <div className="search">
          <Icon name="search" size={13} stroke="var(--text-3)"/>
          <input placeholder="搜索主机、incident、task ID..."/>
          <span className="kbd">⌘K</span>
        </div>
        <a className="icon-btn" href="/dashboard" title="Open legacy dashboard"><Icon name="info" size={14}/></a>
        <div className="avatar">RS</div>
      </div>
    </header>
  );
};

const PageHeader = ({ title, subtitle, actions }) => (
  <div className="page-header">
    <div>
      <h1 className="page-title">{title}</h1>
      {subtitle && <div className="page-subtitle">{subtitle}</div>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>
);

Object.assign(window, { Sidebar, Topbar, PageHeader, NAV_ITEMS });
