// Host detail page + drawer

const HostStatusDot = ({ status, risk }) => {
  const tone = status === 'offline' ? 'danger' : risk === 'critical' ? 'danger' : risk === 'high' ? 'amber' : risk === 'medium' ? 'amber' : 'success';
  return <span className={`dot dot-${tone} dot-pulse`} style={{ width: 8, height: 8, borderRadius: 999 }}/>;
};

const HostIdentityCard = ({ host }) => (
  <div className="card">
    <div className="card-body">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 14 }}>
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 6 }}>
            <HostStatusDot status={host.status} risk={host.risk}/>
            <span className="mono" style={{ fontSize: 16, color: 'var(--text-1)', fontWeight: 500 }}>{host.hostname}</span>
            <RiskBadge level={host.risk}/>
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--text-3)' }}>{host.ip}</div>
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            <span className="role-badge">{host.role}</span>
            <span className="role-badge">{host.roleLabel}</span>
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Agent</div>
          <div className="mono" style={{ fontSize: 13, color: 'var(--text-1)', marginTop: 4 }}>sysmon-agent</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>{host.agent} · rust 1.78</div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Kernel</div>
          <div className="mono" style={{ fontSize: 13, color: 'var(--text-1)', marginTop: 4 }}>{host.kernel}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>linux · x86_64</div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Uptime</div>
          <div className="mono" style={{ fontSize: 13, color: 'var(--text-1)', marginTop: 4 }}>{host.uptime}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>last reboot · stable</div>
        </div>
      </div>
    </div>
  </div>
);

const ResourceMetric = ({ icon, label, value, suffix = '%', tone, sub, spark, sparkColor }) => {
  const known = isMetricNumber(value);
  const t = tone || (known && value >= 85 ? 'crit' : known && value >= 70 ? 'warn' : '');
  const valColor = t === 'crit' ? '#ff8a80' : t === 'warn' ? '#fbcb73' : 'var(--text-1)';
  return (
    <div className="card">
      <div className="card-body compact">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="row" style={{ gap: 6, fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            <Icon name={icon} size={12}/>
            {label}
          </span>
          {sub && <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-4)' }}>{sub}</span>}
        </div>
        <div className="row" style={{ alignItems: 'baseline', gap: 4, marginTop: 6 }}>
          <span className="mono" style={{ fontSize: 22, color: valColor, fontWeight: 500, letterSpacing: '-0.02em' }}>
            {known ? value.toFixed(value < 10 && suffix === '%' ? 1 : 0) : 'N/A'}
          </span>
          {known && <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{suffix}</span>}
        </div>
        <Sparkline data={spark} color={sparkColor || (t === 'crit' ? 'var(--danger)' : t === 'warn' ? 'var(--amber)' : 'var(--success)')} height={26} width={200}/>
      </div>
    </div>
  );
};

const AIDiagnosisCard = ({ incident, compact = false }) => (
  <div className="ai-card">
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <div className="ai-label">
          <span className="gem"/>
          AI-lite Diagnosis · {incident.id}
        </div>
        <div className="ai-title">{incident.title}</div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <RiskBadge level={incident.risk} size="lg"/>
      </div>
    </div>
    <div className="ai-summary">{incident.aiSummary}</div>

    <div className="row" style={{ gap: 24, marginTop: 14 }}>
      <div>
        <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>置信度</div>
        <div className="ai-conf" style={{ marginTop: 4 }}>
          <div className="ai-conf-bar"><div className="f" style={{ width: (incident.confidence * 100) + '%' }}/></div>
          <span className="mono" style={{ color: 'var(--text-1)' }}>{incident.confidence.toFixed(2)}</span>
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>趋势</div>
        <div className="mono" style={{ fontSize: 12.5, color: 'var(--text-1)', marginTop: 4 }}>
          {incident.trend} <span style={{ color: incident.trendDelta.startsWith('-') ? '#6ee2a3' : '#fbcb73' }}>{incident.trendDelta}</span>
        </div>
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>处置计划</div>
        <div className="mono" style={{ fontSize: 12.5, color: 'var(--rust-2)', marginTop: 4 }}>{incident.planId}</div>
      </div>
    </div>

    <div className="hr"/>
    <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>证据链 · evidence</div>
    <div className="evidence-list">
      {incident.evidence.map((e, i) => (
        <div key={i} className="evidence-row">
          <span style={{ color: 'var(--text-4)' }}>·</span>
          <span><span className="k">{e.k}</span> = <span className="v">{e.v}</span></span>
          <span className="tag">{e.tag}</span>
        </div>
      ))}
    </div>

    {!compact && (
      <>
        <div style={{ fontSize: 11, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '14px 0 6px' }}>建议动作 · suggested</div>
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-2)', fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {incident.actions.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      </>
    )}
  </div>
);

const HostDetail = ({ host: hostProp, onBack }) => {
  const host = hostProp || HOSTS.find(h => h.id === 'vm-db-1');
  const hostIncidents = INCIDENTS.filter(i => i.host === host.hostname);
  const procCount = isMetricNumber(host.procs) ? host.procs : 0;
  const threadText = isMetricNumber(host.threads) ? host.threads.toLocaleString() : 'N/A';
  const runningCount = Math.max(procCount - 20, 0);

  return (
    <div className="page">
      <PageHeader
        title={<span className="row" style={{ gap: 10 }}>
          <span style={{ color: 'var(--text-3)', cursor: 'pointer' }} onClick={onBack}>主机列表</span>
          <Icon name="chevron" size={14} stroke="var(--text-4)"/>
          <span className="mono">{host.hostname}</span>
        </span>}
        subtitle={`Host Detail · ${host.ip} · ${host.roleLabel}`}
        actions={
          <>
            <button className="btn btn-ghost" disabled title="Control Center 不提供 Web SSH 或任意命令输入"><Icon name="log" size={13}/>安全日志</button>
            <button className="btn"><Icon name="refresh" size={13}/>立即采集</button>
            {hostIncidents.length > 0 && <button className="btn btn-primary"><Icon name="bolt" size={13}/>查看处置计划</button>}
          </>
        }
      />

      <HostIdentityCard host={host}/>

      <div className="grid-4" style={{ marginTop: 14 }}>
        <ResourceMetric icon="cpu" label="CPU" value={host.cpu} sub="latest event metric" spark={host.cpuSpark} sparkColor="var(--info)"/>
        <ResourceMetric icon="mem" label="Memory" value={host.mem} sub="latest event metric" spark={host.memSpark} sparkColor="var(--violet)"/>
        <ResourceMetric icon="disk" label="Disk" value={host.disk} sub="latest event metric" spark={host.diskSpark}/>
        <ResourceMetric icon="info" label="Inode" value={host.inode} suffix="%" sub="latest event metric" spark={host.inodeSpark} sparkColor="var(--info)"/>
      </div>

      {hostIncidents.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <AIDiagnosisCard incident={hostIncidents[0]}/>
        </div>
      )}

      <div className="grid-3" style={{ marginTop: 14, gridTemplateColumns: '1.4fr 1fr 1fr' }}>
        <div className="card">
          <div className="card-head">
            <div className="card-title">进程健康<span className="count">processes</span></div>
            <span className="card-sub mono">snapshot · 12:18</span>
          </div>
          <div className="card-body">
            <div className="row" style={{ gap: 20 }}>
              <Donut
                segments={[
                  { value: Math.max(runningCount, 1), color: 'var(--success)' },
                  { value: procCount ? 14 : 0, color: 'var(--info)' },
                  { value: procCount ? 4 : 0, color: 'var(--amber)' },
                  { value: isMetricNumber(host.zombies) ? host.zombies : 0, color: 'var(--danger)' },
                ]}
                size={96}
                thickness={12}
                centerValue={procCount || 'N/A'}
                centerLabel="processes"
              />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }}/>running</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{procCount ? runningCount : 'N/A'}</span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--info)' }}/>sleeping</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{procCount ? 14 : 'N/A'}</span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--amber)' }}/>waiting</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{procCount ? 4 : 'N/A'}</span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--danger)' }}/>zombie</span>
                  <span className="mono" style={{ color: host.zombies > 0 ? '#ff8a80' : 'var(--text-1)' }}>{metricText(host.zombies, 0)}</span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6, color: 'var(--text-3)' }}>threads</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>{threadText}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">网络状态<span className="count">eth0</span></div>
            <span className="card-sub">up</span>
          </div>
          <div className="card-body compact">
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                  <span style={{ color: 'var(--text-3)' }}>RX</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>184.2 MB/s</span>
                </div>
                <Sparkline data={[160, 170, 175, 180, 184, 182, 184, 186, 184]} color="var(--info)" height={22}/>
              </div>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                  <span style={{ color: 'var(--text-3)' }}>TX</span>
                  <span className="mono" style={{ color: 'var(--text-1)' }}>62.4 MB/s</span>
                </div>
                <Sparkline data={[58, 60, 62, 64, 62, 60, 62, 64, 62]} color="var(--violet)" height={22}/>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11, paddingTop: 4, borderTop: '1px solid var(--border-1)' }}>
                <span style={{ color: 'var(--text-3)' }}>TCP conns</span>
                <span className="mono" style={{ color: 'var(--text-1)' }}>1,284</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'var(--text-3)' }}>FD</span>
                <span className="mono" style={{ color: 'var(--text-1)' }}>{host.fd} / 4096</span>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">I/O 状态<span className="count">sda</span></div>
            <span className="card-sub mono">{host.disk >= 85 ? 'busy' : 'normal'}</span>
          </div>
          <div className="card-body compact">
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                  <span style={{ color: 'var(--text-3)' }}>busy</span>
                  <span className="mono" style={{ color: host.disk >= 85 ? '#fbcb73' : 'var(--text-1)' }}>{host.disk >= 85 ? '84.6' : '32.1'}%</span>
                </div>
                <Meter value={host.disk >= 85 ? 84.6 : 32} tone={host.disk >= 85 ? 'warn' : ''} suffix=""/>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'var(--text-3)' }}>ops/sec</span>
                <span className="mono" style={{ color: 'var(--text-1)' }}>{host.disk >= 85 ? '4,820' : '1,240'}</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'var(--text-3)' }}>await p99</span>
                <span className="mono" style={{ color: host.disk >= 85 ? '#fbcb73' : 'var(--text-1)' }}>{host.disk >= 85 ? '142' : '18'} ms</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'var(--text-3)' }}>queue depth</span>
                <span className="mono" style={{ color: 'var(--text-1)' }}>{host.disk >= 85 ? '8.4' : '1.2'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-head">
            <div className="card-title">最近事件<span className="count">{host.events1m * 6}</span></div>
            <span className="card-sub">last 1h</span>
          </div>
          <div className="card-body flush">
            <table className="dt">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>时间</th>
                  <th>事件</th>
                  <th style={{ width: 80 }}>严重程度</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { ts: '12:14:08', e: 'disk.usage crossed 90%', r: 'critical' },
                  { ts: '12:08:31', e: 'iodelay.busy_percent > 80%', r: 'high' },
                  { ts: '11:55:42', e: 'file.modified /var/lib/postgresql/data', r: 'medium' },
                  { ts: '11:42:01', e: 'unknown file created · test_fill_2.dat', r: 'high' },
                  { ts: '11:38:55', e: 'unknown file created · test_fill_1.dat', r: 'high' },
                  { ts: '11:12:08', e: 'metrics.collected ok', r: 'info' },
                  { ts: '10:55:42', e: 'systemd unit reloaded', r: 'info' },
                ].map((row, i) => (
                  <tr key={i}>
                    <td><span className="mono muted">{row.ts}</span></td>
                    <td><span className="mono">{row.e}</span></td>
                    <td><RiskBadge level={row.r}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">文件事件<span className="count">{FILE_EVENTS.length}</span></div>
            <span className="card-sub">watched paths</span>
          </div>
          <div className="card-body flush">
            <table className="dt">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>时间</th>
                  <th>路径</th>
                  <th style={{ width: 72 }}>操作</th>
                  <th style={{ width: 100 }}>actor</th>
                </tr>
              </thead>
              <tbody>
                {FILE_EVENTS.map((row, i) => (
                  <tr key={i}>
                    <td><span className="mono muted">{row.ts}</span></td>
                    <td><span className="mono" style={{ fontSize: 11 }}>{row.path}</span></td>
                    <td>
                      <span className={'risk risk-' + (row.op === 'created' ? 'high' : row.op === 'modified' ? 'medium' : 'info')}>
                        {row.op}
                      </span>
                    </td>
                    <td><span className="mono muted">{row.actor}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <div className="card-title">Agent Logs Preview</div>
          <span className="card-sub mono">tail -f /var/log/sysmonitor/agent.log</span>
        </div>
        <div className="card-body" style={{ background: '#06070a' }}>
          <div className="cmd-preview" style={{ background: 'transparent', border: 'none', padding: 0, fontSize: 11.5 }}>
            <div><span className="comment">2026-05-17T12:18:42.118Z</span> <span style={{ color: 'var(--success)' }}>INFO </span> agent.scrape elapsed=42ms target={host.hostname}</div>
            <div><span className="comment">2026-05-17T12:18:08.041Z</span> <span style={{ color: '#fbcb73' }}>WARN </span> disk.usage=91.2% threshold=85.0% path=/var/lib</div>
            <div><span className="comment">2026-05-17T12:17:42.502Z</span> <span style={{ color: 'var(--success)' }}>INFO </span> ai.rule.match rule=disk.pressure confidence=0.88</div>
            <div><span className="comment">2026-05-17T12:17:42.503Z</span> <span style={{ color: '#c4b5fd' }}>INCID</span> incident.open id=INC-2147 risk=critical host={host.hostname}</div>
            <div><span className="comment">2026-05-17T12:17:42.541Z</span> <span style={{ color: 'var(--success)' }}>INFO </span> plan.generate id=PLAN-RM-014 dry_run=true allowlist_matched=true</div>
            <div><span className="comment">2026-05-17T12:14:08.220Z</span> <span style={{ color: '#fbcb73' }}>WARN </span> file.created path=/var/lib/postgresql/data/base/16384/test_fill_2.dat actor=unknown</div>
            <div><span className="comment">2026-05-17T12:08:31.118Z</span> <span style={{ color: '#fbcb73' }}>WARN </span> iodelay.busy_percent=84.6 await_ms=142</div>
            <div><span className="comment">2026-05-17T12:00:08.041Z</span> <span style={{ color: 'var(--success)' }}>INFO </span> agent.heartbeat ok controller=192.168.150.10</div>
          </div>
        </div>
      </div>
    </div>
  );
};

// Compact drawer body — shown when clicking a host on Fleet Overview
const HostDrawerBody = ({ host, onOpenFull }) => {
  const hostIncidents = INCIDENTS.filter(i => i.host === host.hostname);
  return (
    <div>
      <div className="row" style={{ gap: 10, marginBottom: 14 }}>
        <HostStatusDot status={host.status} risk={host.risk}/>
        <span className="role-badge">{host.role}</span>
        <RiskBadge level={host.risk}/>
        <span className="mono muted" style={{ marginLeft: 'auto', fontSize: 11 }}>{host.ip} · uptime {host.uptime}</span>
      </div>

      <div className="grid-2" style={{ gap: 10, marginBottom: 14 }}>
        <ResourceMetric icon="cpu" label="CPU" value={host.cpu} sub="load 0.84" spark={host.spark} sparkColor="var(--info)"/>
        <ResourceMetric icon="mem" label="Memory" value={host.mem} sub="RSS 12.4G" spark={[host.mem-4,host.mem-2,host.mem-1,host.mem,host.mem+1,host.mem,host.mem-1,host.mem,host.mem+1]} sparkColor="var(--violet)"/>
        <ResourceMetric icon="disk" label="Disk" value={host.disk} sub="/var/lib" spark={[host.disk-8,host.disk-6,host.disk-5,host.disk-4,host.disk-3,host.disk-2,host.disk-1,host.disk-0.5,host.disk]}/>
        <ResourceMetric icon="info" label="FD" value={host.fd} suffix="" sub="/ 4096" spark={[host.fd-12,host.fd-10,host.fd-6,host.fd-4,host.fd-2,host.fd,host.fd+1,host.fd]} sparkColor="var(--info)"/>
      </div>

      {hostIncidents.length > 0 ? (
        <AIDiagnosisCard incident={hostIncidents[0]} compact/>
      ) : (
        <div className="card"><div className="card-body" style={{ color: 'var(--text-3)', textAlign: 'center', padding: 24 }}>
          <Icon name="check" size={22} stroke="var(--success)"/>
          <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-2)' }}>当前无 incident</div>
          <div style={{ fontSize: 11, marginTop: 2 }}>AI-lite 规则未匹配 · {host.events1m} events/min</div>
        </div></div>
      )}

      <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn btn-ghost">查看 Agent 日志</button>
        <button className="btn btn-primary" onClick={onOpenFull}>
          打开主机详情
          <Icon name="arrowRight" size={12}/>
        </button>
      </div>
    </div>
  );
};

window.HostDetail = HostDetail;
window.HostDrawerBody = HostDrawerBody;
window.AIDiagnosisCard = AIDiagnosisCard;
