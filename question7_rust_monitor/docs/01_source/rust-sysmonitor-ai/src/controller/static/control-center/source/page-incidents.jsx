// AI Analysis / Incident Center — 3-pane

const Pipeline = ({ current = 4 }) => {
  const stages = [
    { id: 0, name: 'Detect', desc: '本地 metrics 触发规则' },
    { id: 1, name: 'Analyze', desc: 'AI-lite 规则聚合证据' },
    { id: 2, name: 'Explain', desc: '生成根因摘要' },
    { id: 3, name: 'Plan', desc: 'allowlist 匹配 + 计划生成' },
    { id: 4, name: 'Dry-run', desc: '安全沙盒预演' },
    { id: 5, name: 'Verify', desc: '验证恢复条件' },
  ];
  return (
    <div className="pipeline">
      {stages.map((s, i) => {
        const status = i < current ? 'done' : i === current ? 'current' : 'pending';
        return (
          <div key={s.id} className={`pipeline-stage ${status}`}>
            <div className="ps-num">
              <span className="dot"/>
              <span>STEP {String(i + 1).padStart(2, '0')}</span>
            </div>
            <div className="ps-name">{s.name}</div>
            <div className="ps-desc">{s.desc}</div>
          </div>
        );
      })}
    </div>
  );
};

const SafetyChecklist = ({ items }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    {items.map((it, i) => (
      <div key={i} className="row" style={{ gap: 8, padding: '6px 10px', background: 'var(--bg-2)', borderRadius: 'var(--r-2)', border: '1px solid var(--border-1)' }}>
        <span className="center" style={{
          width: 16, height: 16, borderRadius: 999,
          background: it.ok ? 'rgba(45, 189, 110, 0.18)' : 'rgba(240, 71, 61, 0.18)',
          color: it.ok ? '#6ee2a3' : '#ff8a80',
        }}>
          <Icon name={it.ok ? 'check' : 'x'} size={10}/>
        </span>
        <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{it.label}</span>
      </div>
    ))}
  </div>
);

const CmdPreview = ({ parts }) => (
  <div className="cmd-preview">
    {parts.map((p, i) => {
      if (p.type === 'prompt') return <span key={i} className="prompt">{p.v}</span>;
      if (p.type === 'cmd') return <span key={i} style={{ color: 'var(--text-1)' }}>{p.v}</span>;
      if (p.type === 'flag') return <><br/><span key={i} className="flag">&nbsp;&nbsp;{p.v}</span></>;
      if (p.type === 'arg') return <span key={i} className="arg">{p.v}</span>;
      if (p.type === 'comment') return <span key={i} className="comment">{p.v}</span>;
      return p.v;
    })}
  </div>
);

const IncidentCenter = ({ initialIncident, onOpenHost }) => {
  const [filter, setFilter] = React.useState('all');
  const [selectedId, setSelectedId] = React.useState(initialIncident?.id || INCIDENTS[0].id);
  const [generatedReport, setGeneratedReport] = React.useState(window.__LATEST_AI_REPORT || null);
  React.useEffect(() => {
    const onReport = (event) => setGeneratedReport(event.detail);
    window.addEventListener('sysmon:ai-report', onReport);
    return () => window.removeEventListener('sysmon:ai-report', onReport);
  }, []);
  const filtered = INCIDENTS.filter(i =>
    filter === 'all' ? true : filter === 'critical' ? i.risk === 'critical' : i.risk === filter
  );
  const incident = INCIDENTS.find(i => i.id === selectedId) || INCIDENTS[0];
  const plan = REMEDIATION_PLANS.find(p => p.incident === incident.id);

  return (
    <div className="page" style={{ maxWidth: 'none', padding: '22px 18px 30px' }}>
      <PageHeader
        title="事件中心 · AI 分析"
        subtitle="Incident Center · 本地 AI-lite 规则推理 · evidence-based"
        actions={
          <>
            <button className="btn btn-ghost"><Icon name="filter" size={13}/>规则设置</button>
            <button className="btn" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
            <button className="btn btn-primary" onClick={() => window.sysmonGenerateAiReport && window.sysmonGenerateAiReport()}><Icon name="bolt" size={13}/>生成 AI 报告</button>
          </>
        }
      />

      <div style={{ marginBottom: 14 }}>
        <Pipeline current={4}/>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr 320px', gap: 12, alignItems: 'start' }}>
        {/* LEFT — incident list */}
        <div className="card" style={{ position: 'sticky', top: 14 }}>
          <div className="card-head">
            <div className="card-title">Incidents<span className="count">{filtered.length}</span></div>
          </div>
          <div style={{ padding: '8px 10px', display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid var(--border-1)' }}>
            {['all', 'critical', 'high', 'medium', 'low'].map(f => (
              <span key={f} className={'filter-chip' + (filter === f ? ' active' : '')} onClick={() => setFilter(f)} style={{ padding: '2px 7px', fontSize: 10.5 }}>
                {f}
              </span>
            ))}
          </div>
          <div className="card-body flush" style={{ maxHeight: 720, overflowY: 'auto' }}>
            {filtered.map(inc => (
              <div key={inc.id}
                   className={'incident-card' + (selectedId === inc.id ? ' sel' : '')}
                   onClick={() => setSelectedId(inc.id)}>
                <div className="ic-head">
                  <RiskBadge level={inc.risk}/>
                  <span className="ic-title" style={{ fontSize: 12 }}>{inc.title}</span>
                </div>
                <div className="ic-meta" style={{ marginBottom: 0 }}>
                  <span className="mono">{inc.id}</span>
                  <span className="sep">·</span>
                  <span className="mono">{inc.host}</span>
                  <span className="sep">·</span>
                  <span>{inc.age}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CENTER — incident detail */}
        <div className="col">
          {generatedReport && (
            <div className="card" style={{ borderColor: 'rgba(167, 139, 250, 0.35)' }}>
              <div className="card-head">
                <div className="card-title">生成的 AI 报告</div>
                <span className="card-sub mono">{generatedReport.data?.source || generatedReport.action}</span>
              </div>
              <div className="card-body">
                <div className="grid-2">
                  <div>
                    <div className="card-sub">Diagnosis</div>
                    <div style={{ color: 'var(--text-1)', marginTop: 5 }}>{generatedReport.data?.report?.diagnosis || generatedReport.message}</div>
                  </div>
                  <div>
                    <div className="card-sub">Root Cause</div>
                    <div style={{ color: 'var(--text-2)', marginTop: 5 }}>{generatedReport.data?.report?.root_cause || 'N/A'}</div>
                  </div>
                </div>
                <details style={{ marginTop: 10 }}>
                  <summary className="card-sub">Raw JSON</summary>
                  <pre className="mini-json">{JSON.stringify(generatedReport, null, 2)}</pre>
                </details>
              </div>
            </div>
          )}
          <AIDiagnosisCard incident={incident}/>

          <div className="card">
            <div className="card-head">
              <div className="card-title">Incident 时间线</div>
              <span className="card-sub mono">opened · {incident.openedAt}</span>
            </div>
            <div className="card-body">
              <div className="timeline">
                <div className="tl-item crit">
                  <div className="t">{incident.openedAt}</div>
                  <div className="title">规则触发 · {incident.type}</div>
                  <div className="desc">本地规则在 controller 推理周期 t=8.4s 内匹配,生成 incident。</div>
                </div>
                <div className="tl-item ai">
                  <div className="t">{incident.openedAt} +2s</div>
                  <div className="title">AI-lite 根因摘要生成</div>
                  <div className="desc">{incident.rootCause}</div>
                </div>
                <div className="tl-item info">
                  <div className="t">{incident.openedAt} +6s</div>
                  <div className="title">处置计划生成 · {incident.planId}</div>
                  <div className="desc">allowlist 匹配通过, dry-run 模式默认开启。</div>
                </div>
                {plan?.status === 'already-executed' && (
                  <>
                    <div className="tl-item ok">
                      <div className="t">{incident.openedAt} +18s</div>
                      <div className="title">Dry-run 完成</div>
                      <div className="desc">{plan.verification}</div>
                    </div>
                    <div className="tl-item ok">
                      <div className="t">{incident.openedAt} +24s</div>
                      <div className="title">Verification passed</div>
                      <div className="desc">服务进程恢复, incident 自动标记为 recovered (待人工确认)。</div>
                    </div>
                  </>
                )}
                {plan?.status === 'pending' && (
                  <div className="tl-item warn">
                    <div className="t">now</div>
                    <div className="title">等待执行</div>
                    <div className="desc">处置计划已生成, 当前 Permission 为 Safe — 需要切换到 Ops 模式才能触发 dry-run。</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {plan && (
            <div className="card">
              <div className="card-head">
                <div className="card-title">处置计划 · {plan.id}</div>
                <div className="row" style={{ gap: 6 }}>
                  <PermBadge mode={plan.perm}/>
                  <DryRunBadge/>
                </div>
              </div>
              <div className="card-body">
                <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginBottom: 10 }}>{plan.summary}</div>
                <CmdPreview parts={plan.cmd}/>
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>安全检查 · safety</div>
                  <SafetyChecklist items={plan.safety}/>
                </div>
                <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--bg-2)', borderRadius: 'var(--r-2)', border: '1px solid var(--border-1)' }}>
                  <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Verification</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-1)', marginTop: 4 }}>{plan.verification}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT — affected hosts + related events + actions */}
        <div className="col" style={{ position: 'sticky', top: 14 }}>
          <div className="card">
            <div className="card-head">
              <div className="card-title">受影响主机</div>
              <span className="card-sub">1 host</span>
            </div>
            <div className="card-body" style={{ padding: 12 }}>
              {(() => {
                const h = HOSTS.find(x => x.hostname === incident.host);
                if (!h) return null;
                return (
                  <div className="node-card tone-critical" onClick={() => onOpenHost(h)} style={{ maxWidth: 'none', cursor: 'pointer' }}>
                    <div className="nc-head">
                      <HostStatusDot status={h.status} risk={h.risk}/>
                      <span className="nc-name">{h.hostname}</span>
                      <span style={{ marginLeft: 'auto' }}><RiskBadge level={h.risk}/></span>
                    </div>
                    <div className="nc-ip">{h.ip} · {h.roleLabel}</div>
                    <Sparkline data={h.spark} color="var(--danger)" height={22}/>
                    <div className="nc-meta">
                      <span>disk <span style={{ color: '#ff8a80' }}>{h.disk.toFixed(1)}%</span></span>
                      <span>io <span style={{ color: '#fbcb73' }}>84.6%</span></span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div className="card-title">建议动作</div>
              <span className="card-sub">{incident.actions.length} items</span>
            </div>
            <div className="card-body" style={{ padding: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {incident.actions.map((a, i) => (
                  <div key={i} className="row" style={{ gap: 8, padding: '6px 8px', background: 'var(--bg-2)', borderRadius: 4, alignItems: 'flex-start' }}>
                    <span className="mono" style={{ fontSize: 10, color: 'var(--rust-2)', marginTop: 2 }}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.5 }}>{a}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div className="card-title">安全边界</div>
            </div>
            <div className="card-body" style={{ padding: 12, fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.7 }}>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="shield" size={13} stroke="#6ee2a3"/>
                <span>系统不会盲目执行真实命令</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="check" size={13} stroke="#6ee2a3"/>
                <span>所有执行经过 allowlist 校验</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="check" size={13} stroke="#6ee2a3"/>
                <span>默认 dry-run · 不产生实际写操作</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="check" size={13} stroke="#6ee2a3"/>
                <span>每一步都写入 audit log</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="check" size={13} stroke="#6ee2a3"/>
                <span>真实执行不在本次 Demo 暴露范围内</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

window.IncidentCenter = IncidentCenter;
window.Pipeline = Pipeline;
window.SafetyChecklist = SafetyChecklist;
window.CmdPreview = CmdPreview;
