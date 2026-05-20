// Remediation page

const Remediation = ({ onOpenIncident }) => {
  const [result, setResult] = React.useState(null);
  const [fixture, setFixture] = React.useState('high_disk_event');
  const [loading, setLoading] = React.useState(false);
  const runDryRun = async () => {
    setLoading(true);
    try {
      const data = await window.apiPost('/api/demo/remediate-dry-run', { fixture });
      setResult(data);
      window.showToast && window.showToast('Remediation dry-run 完成', 'success');
    } catch (err) {
      setResult({ ok: false, error: String(err.message || err) });
      window.showToast && window.showToast(`Dry-run 失败: ${err.message || err}`, 'error');
    } finally {
      setLoading(false);
    }
  };
  return (
  <div className="page">
    <PageHeader
      title="处置建议"
      subtitle="Remediation · AI-lite 生成 · 默认 dry-run only"
      actions={
        <>
          <span className="permission-badge pm-safe"><Icon name="shield" size={11}/>当前 Permission · Safe</span>
          <button className="btn"><Icon name="filter" size={13}/>策略</button>
        </>
      }
    />
    <div className="card" style={{ marginBottom: 14, borderColor: 'rgba(167, 139, 250, 0.28)' }}>
      <div className="card-head">
        <div className="card-title">Dry-run 验证</div>
        <span className="card-sub">调用 /api/demo/remediate-dry-run · executed=false</span>
      </div>
      <div className="card-body">
        <div className="row" style={{ gap: 8, marginBottom: 10 }}>
          <select className="demo-select" style={{ maxWidth: 260 }} value={fixture} onChange={e => setFixture(e.target.value)}>
            <option value="high_disk_event">high_disk_event</option>
            <option value="process_down_event">process_down_event</option>
            <option value="custom_failed_event">custom_failed_event</option>
          </select>
          <button className="btn btn-primary" disabled={loading} onClick={runDryRun}><Icon name="play" size={11}/>{loading ? 'Running...' : 'Run Remediation Dry-run'}</button>
        </div>
        {result && <pre className="mini-json">{JSON.stringify(result, null, 2)}</pre>}
      </div>
    </div>

    <div className="summary-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
      <SummaryCard label="待处置" sub="pending" value={REMEDIATION_PLANS.filter(p => p.status === 'pending').length} tone="warn"/>
      <SummaryCard label="已 Dry-run" sub="executed" value={REMEDIATION_PLANS.filter(p => p.status === 'already-executed').length} tone="good"/>
      <SummaryCard label="Allowlist 命中" sub="ratio" value="100%" tone="good"/>
      <SummaryCard label="拒绝任务" sub="rejected 24h" value="1" tone="critical"/>
      <SummaryCard label="自动执行" sub="auto · 24h" value="0" delta="全部 dry-run"/>
    </div>

    <div className="col">
      {REMEDIATION_PLANS.map(plan => {
        const inc = INCIDENTS.find(i => i.id === plan.incident);
        return (
          <div key={plan.id} className="card">
            <div className="card-head">
              <div className="card-title">
                <RiskBadge level={plan.risk}/>
                <span>{plan.title}</span>
                <span className="card-sub mono" style={{ fontWeight: 400 }}>{plan.id}</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <PermBadge mode={plan.perm}/>
                <DryRunBadge/>
                {plan.status === 'already-executed' && (
                  <span className="risk risk-low"><Icon name="check" size={9}/>&nbsp;已执行</span>
                )}
                {plan.status === 'pending' && (
                  <span className="risk risk-medium">等待</span>
                )}
              </div>
            </div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 18 }}>
                <div>
                  <div className="row" style={{ gap: 16, marginBottom: 12, alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>触发事件</div>
                      <div className="mono" style={{ fontSize: 12.5, color: 'var(--rust-2)', marginTop: 4, cursor: 'pointer' }}
                           onClick={() => onOpenIncident && inc && onOpenIncident(inc)}>
                        {inc?.id} · {inc?.title.slice(0, 30)}…
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>目标主机</div>
                      <div className="mono" style={{ fontSize: 12.5, color: 'var(--text-1)', marginTop: 4 }}>{plan.host}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>动作</div>
                      <div className="mono" style={{ fontSize: 12.5, color: 'var(--text-1)', marginTop: 4 }}>{plan.action}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>自动执行</div>
                      <div className="mono" style={{ fontSize: 12.5, color: '#ff9d96', marginTop: 4 }}>禁止 · 仅 dry-run</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 10 }}>{plan.summary}</div>
                  <CmdPreview parts={plan.cmd}/>
                  <div style={{ marginTop: 10, padding: '8px 10px', background: 'var(--bg-2)', borderRadius: 'var(--r-2)', border: '1px solid var(--border-1)' }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Verification</span>
                      {plan.status === 'already-executed' && plan.execStatus === 'success' && (
                        <span className="row" style={{ gap: 4, fontSize: 11, color: '#6ee2a3' }}>
                          <Icon name="check" size={11}/>verified · recovered
                        </span>
                      )}
                    </div>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--text-1)', marginTop: 4 }}>{plan.verification}</div>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>安全检查清单</div>
                  <SafetyChecklist items={plan.safety}/>

                  <div className="row" style={{ marginTop: 14, gap: 8, justifyContent: 'flex-end' }}>
                    <button className="btn btn-ghost">查看 incident</button>
                    {plan.status === 'pending' ? (
                      <button className="btn btn-primary"><Icon name="play" size={11}/>执行 Dry-run</button>
                    ) : (
                      <button className="btn"><Icon name="eye" size={11}/>查看结果</button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </div>
  );
};

window.Remediation = Remediation;
