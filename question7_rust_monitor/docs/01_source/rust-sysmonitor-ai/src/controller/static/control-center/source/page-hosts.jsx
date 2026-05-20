// Hosts list page

const HostsList = ({ onOpenHost }) => {
  const [filter, setFilter] = React.useState('all');
  const roleGroups = window.__CONTROL_CENTER_GROUPS || GROUPS.map(g => ({
    ...g,
    hosts: HOSTS.filter(h => h.group === g.id),
  }));
  const hosts = HOSTS.filter(h => {
    if (filter === 'all') return true;
    if (filter === 'critical') return h.risk === 'critical';
    if (filter === 'warn') return h.risk === 'high' || h.risk === 'medium';
    if (filter === 'healthy') return h.risk === 'low';
    return h.group === filter;
  });

  return (
    <div className="page">
      <PageHeader
        title="主机列表"
        subtitle={`Hosts · ${HOSTS.length} nodes managed by controller`}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
            <button className="btn"><Icon name="filter" size={13}/>列设置</button>
          </>
        }
      />

      <div className="filter-bar">
        <span className="card-sub mono" style={{ marginRight: 6 }}>FILTERS</span>
        <span className={'filter-chip' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>所有 · {HOSTS.length}</span>
        <span className={'filter-chip' + (filter === 'critical' ? ' active' : '')} onClick={() => setFilter('critical')}>Critical · {HOSTS.filter(h=>h.risk==='critical').length}</span>
        <span className={'filter-chip' + (filter === 'warn' ? ' active' : '')} onClick={() => setFilter('warn')}>Warning · {HOSTS.filter(h=>['high','medium'].includes(h.risk)).length}</span>
        <span className={'filter-chip' + (filter === 'healthy' ? ' active' : '')} onClick={() => setFilter('healthy')}>Healthy · {HOSTS.filter(h=>h.risk==='low').length}</span>
        <div style={{ width: 1, height: 18, background: 'var(--border-2)', margin: '0 4px' }}/>
        {roleGroups.map(g => (
          <span key={g.id} className={'filter-chip' + (filter === g.id ? ' active' : '')} onClick={() => setFilter(g.id)}>
            {g.label.split(' · ')[0]} · {g.hosts?.length ?? HOSTS.filter(h=>h.group===g.id).length}
          </span>
        ))}
      </div>

      <div className="card">
        <div className="card-body flush">
          <table className="dt">
            <thead>
              <tr>
                <th style={{ width: 16 }}></th>
                <th>主机</th>
                <th>角色</th>
                <th style={{ width: 80 }}>风险</th>
                <th style={{ width: 140 }}>CPU</th>
                <th style={{ width: 140 }}>Memory</th>
                <th style={{ width: 140 }}>Disk</th>
                <th style={{ width: 60 }}>FD</th>
                <th style={{ width: 60 }}>Zombie</th>
                <th style={{ width: 100 }}>事件/分钟</th>
                <th style={{ width: 110 }}>运行时间</th>
                <th style={{ width: 90 }}>Agent</th>
              </tr>
            </thead>
            <tbody>
              {hosts.map(h => (
                <tr key={h.id} onClick={() => onOpenHost(h)}>
                  <td><span className={`dot dot-${h.risk === 'critical' ? 'danger' : h.risk === 'high' || h.risk === 'medium' ? 'amber' : 'success'} dot-pulse`} style={{ width: 7, height: 7, borderRadius: 999, display: 'inline-block' }}/></td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="mono" style={{ color: 'var(--text-1)', fontWeight: 500 }}>{h.hostname}</span>
                      <span className="mono muted" style={{ fontSize: 11 }}>{h.ip}</span>
                    </div>
                  </td>
                  <td><span className="role-badge" title={h.rawRole ? `raw role: ${h.rawRole}` : ''}>{h.roleLabel || h.role}</span></td>
                  <td><RiskBadge level={h.risk}/></td>
                  <td><Meter value={h.cpu}/></td>
                  <td><Meter value={h.mem}/></td>
                  <td><Meter value={h.disk}/></td>
                  <td><span className="mono">{metricText(h.fd, 0)}</span></td>
                  <td><span className="mono" style={{ color: h.zombies > 0 ? '#ff8a80' : 'var(--text-2)' }}>{metricText(h.zombies, 0)}</span></td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="mono" style={{ color: h.events1m > 20 ? '#fbcb73' : 'var(--text-1)' }}>{h.events1m ?? 'N/A'}</span>
                      <Sparkline data={h.spark.slice(-10)} color={h.events1m > 20 ? 'var(--amber)' : 'var(--info)'} width={60} height={16}/>
                    </div>
                  </td>
                  <td><span className="mono muted" title="服务器正常运行时间">{h.uptime}</span></td>
                  <td><span className="mono muted" style={{ fontSize: 11 }}>{h.agent}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

window.HostsList = HostsList;
