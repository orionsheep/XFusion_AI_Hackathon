// Audit Logs page

const AuditLogs = () => {
  const [filters, setFilters] = React.useState({
    actor: 'all', allowed: 'all', perm: 'all',
  });

  const filtered = AUDIT_LOGS.filter(l => {
    if (filters.actor !== 'all' && l.actor !== filters.actor) return false;
    if (filters.allowed === 'allowed' && !l.allowed) return false;
    if (filters.allowed === 'rejected' && l.allowed) return false;
    if (filters.perm !== 'all' && l.perm !== filters.perm) return false;
    return true;
  });

  return (
    <div className="page">
      <PageHeader
        title="审计日志"
        subtitle="Audit Logs · 不可篡改 · 每次执行 / 拒绝都会记录"
        actions={
          <>
            <button className="btn btn-ghost"><Icon name="filter" size={13}/>高级筛选</button>
            <button className="btn" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
            <button className="btn"><Icon name="arrowDown" size={13}/>导出 CSV</button>
          </>
        }
      />

      <div className="summary-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
        <SummaryCard label="今日记录" sub="entries" value={AUDIT_LOGS.length}/>
        <SummaryCard label="Allowed" sub="ok" value={AUDIT_LOGS.filter(l => l.allowed).length} tone="good"/>
        <SummaryCard label="Rejected" sub="blocked" value={AUDIT_LOGS.filter(l => !l.allowed).length} tone="critical"/>
        <SummaryCard label="Dry-run" sub="no side-effect" value={AUDIT_LOGS.filter(l => l.dryrun).length} tone="accent"/>
        <SummaryCard label="自动 actor" sub="auto-remediation" value={AUDIT_LOGS.filter(l => l.actor === 'auto-remediation').length}/>
      </div>

      <div className="filter-bar">
        <span className="card-sub mono" style={{ marginRight: 6 }}>ACTOR</span>
        {['all', 'sre@hbo', 'auto-remediation', 'system'].map(f => (
          <span key={f} className={'filter-chip' + (filters.actor === f ? ' active' : '')} onClick={() => setFilters({ ...filters, actor: f })}>{f}</span>
        ))}
        <div style={{ width: 1, height: 18, background: 'var(--border-2)', margin: '0 4px' }}/>
        <span className="card-sub mono" style={{ marginRight: 6 }}>OUTCOME</span>
        {['all', 'allowed', 'rejected'].map(f => (
          <span key={f} className={'filter-chip' + (filters.allowed === f ? ' active' : '')} onClick={() => setFilters({ ...filters, allowed: f })}>{f}</span>
        ))}
        <div style={{ width: 1, height: 18, background: 'var(--border-2)', margin: '0 4px' }}/>
        <span className="card-sub mono" style={{ marginRight: 6 }}>PERM</span>
        {[
          { id: 'all', label: 'all' },
          { id: 'safe', label: 'safe' },
          { id: 'ops', label: 'ops' },
          { id: 'danger', label: 'blocked' },
        ].map(f => (
          <span key={f.id} className={'filter-chip' + (filters.perm === f.id ? ' active' : '')} onClick={() => setFilters({ ...filters, perm: f.id })}>{f.label}</span>
        ))}
        <div style={{ flex: 1 }}/>
        <span className="card-sub mono">{filtered.length} entries</span>
      </div>

      <div className="card">
        <div className="card-body flush">
          <table className="dt">
            <thead>
              <tr>
                <th style={{ width: 86 }}>Time</th>
                <th style={{ width: 120 }}>Audit ID</th>
                <th style={{ width: 140 }}>Actor</th>
                <th style={{ width: 130 }}>Host</th>
                <th>Action</th>
                <th style={{ width: 90 }}>Permission</th>
                <th style={{ width: 80 }}>Mode</th>
                <th style={{ width: 100 }}>Outcome</th>
                <th style={{ width: 340 }}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(l => (
                <tr key={l.id}>
                  <td><span className="mono muted">{l.ts}</span></td>
                  <td><span className="mono" style={{ color: 'var(--rust-2)' }}>{l.id}</span></td>
                  <td>
                    <span className="mono" style={{ color: l.actor === 'auto-remediation' ? '#c4b5fd' : l.actor === 'system' ? '#7dd3fc' : 'var(--text-1)' }}>
                      {l.actor}
                    </span>
                  </td>
                  <td><span className="mono">{l.host}</span></td>
                  <td><span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{l.action}</span></td>
                  <td><PermBadge mode={l.perm}/></td>
                  <td>{l.dryrun ? <DryRunBadge/> : <span className="role-badge" style={{ color: 'var(--text-3)' }}>real</span>}</td>
                  <td>
                    {l.allowed ? (
                      <span className="risk risk-low"><Icon name="check" size={9}/>&nbsp;Allowed</span>
                    ) : (
                      <span className="risk risk-critical"><Icon name="x" size={9}/>&nbsp;Rejected</span>
                    )}
                  </td>
                  <td><span style={{ fontSize: 11.5, color: l.allowed ? 'var(--text-3)' : '#ff9d96' }}>{l.reason}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

window.AuditLogs = AuditLogs;
