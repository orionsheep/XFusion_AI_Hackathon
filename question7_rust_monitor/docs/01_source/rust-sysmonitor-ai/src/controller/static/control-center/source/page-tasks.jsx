// Tasks / Remote Operations page

const TaskStatusBadge = ({ status }) => {
  const map = {
    pending:  { cls: 'medium',   label: 'Pending',  icon: null },
    running:  { cls: 'info',     label: 'Running',  icon: null },
    success:  { cls: 'low',      label: 'Success',  icon: 'check' },
    failed:   { cls: 'critical', label: 'Failed',   icon: 'x' },
    rejected: { cls: 'high',     label: 'Rejected', icon: 'shield' },
  };
  const m = map[status] || map.pending;
  return (
    <span className={`risk risk-${m.cls}`}>
      {m.icon && <Icon name={m.icon} size={9}/>}
      &nbsp;{m.label}
    </span>
  );
};

const TaskStatCard = ({ label, value, tone, sub }) => (
  <div className={'summary-card' + (tone ? ' tone-' + tone : '')} style={{ padding: '12px 14px' }}>
    <div className="label" style={{ textTransform: 'uppercase' }}>{label}</div>
    <div className="value" style={{ fontSize: 22 }}>{value}</div>
    {sub && <div className="delta">{sub}</div>}
  </div>
);

const Tasks = () => {
  const [selectedTask, setSelectedTask] = React.useState(null);
  const [filter, setFilter] = React.useState('all');

  const tasks = TASKS.filter(t => filter === 'all' ? true : t.status === filter);
  const stats = {
    pending: TASKS.filter(t => t.status === 'pending').length,
    running: TASKS.filter(t => t.status === 'running').length,
    success: TASKS.filter(t => t.status === 'success').length,
    failed: TASKS.filter(t => t.status === 'failed').length,
    rejected: TASKS.filter(t => t.status === 'rejected').length,
  };

  return (
    <div className="page">
      <PageHeader
        title="远程任务"
        subtitle="Tasks · Controller → Agents · 默认 dry-run · allowlist guarded"
        actions={
          <>
            <span className="permission-badge pm-safe"><Icon name="shield" size={11}/>Safe</span>
            <button className="btn btn-ghost"><Icon name="filter" size={13}/>筛选</button>
            <button className="btn" onClick={() => window.sysmonRefreshControlCenterData && window.sysmonRefreshControlCenterData({ manual: true })}><Icon name="refresh" size={13}/>刷新</button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 14 }}>
        <TaskStatCard label="Pending" value={stats.pending} tone="warn"/>
        <TaskStatCard label="Running" value={stats.running} sub="实时执行中"/>
        <TaskStatCard label="Success" value={stats.success} tone="good" sub="24h"/>
        <TaskStatCard label="Failed" value={stats.failed} tone="critical"/>
        <TaskStatCard label="Rejected" value={stats.rejected} tone="critical" sub="policy / allowlist"/>
      </div>

      <div className="filter-bar">
        <span className="card-sub mono" style={{ marginRight: 6 }}>STATUS</span>
        {['all', 'pending', 'success', 'failed', 'rejected'].map(f => (
          <span key={f} className={'filter-chip' + (filter === f ? ' active' : '')} onClick={() => setFilter(f)}>
            {f}
          </span>
        ))}
        <div style={{ flex: 1 }}/>
        <span className="card-sub mono">{tasks.length} of {TASKS.length} tasks</span>
      </div>

      <div className="card">
        <div className="card-body flush">
          <table className="dt">
            <thead>
              <tr>
                <th style={{ width: 100 }}>Task ID</th>
                <th style={{ width: 130 }}>主机</th>
                <th>动作</th>
                <th style={{ width: 100 }}>Executor</th>
                <th style={{ width: 90 }}>Permission</th>
                <th style={{ width: 80 }}>Mode</th>
                <th style={{ width: 100 }}>状态</th>
                <th style={{ width: 100 }}>创建时间</th>
                <th style={{ width: 80 }}>耗时</th>
                <th style={{ width: 100 }}>Audit</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map(t => (
                <tr key={t.id}
                    className={selectedTask?.id === t.id ? 'sel' : ''}
                    onClick={() => setSelectedTask(t)}>
                  <td><span className="mono" style={{ color: 'var(--rust-2)' }}>{t.id}</span></td>
                  <td><span className="mono">{t.host}</span></td>
                  <td><span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{t.type}</span></td>
                  <td><span className={t.executor === 'auto-remediation' ? 'mono' : 'mono'} style={{ color: t.executor === 'auto-remediation' ? '#c4b5fd' : 'var(--text-2)', fontSize: 11.5 }}>
                    {t.executor}
                  </span></td>
                  <td><PermBadge mode={t.perm}/></td>
                  <td>{t.dryrun ? <DryRunBadge/> : <span className="risk risk-critical">BLOCKED</span>}</td>
                  <td><TaskStatusBadge status={t.status}/></td>
                  <td><span className="mono muted">{t.created}</span></td>
                  <td><span className="mono">{t.durMs != null ? `${t.durMs}ms` : '—'}</span></td>
                  <td><span className="mono muted" style={{ fontSize: 11 }}>{t.audit}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Drawer
        open={!!selectedTask}
        onClose={() => setSelectedTask(null)}
        title={selectedTask ? (
          <span className="row" style={{ gap: 8 }}>
            <span className="mono">{selectedTask.id}</span>
            <TaskStatusBadge status={selectedTask.status}/>
          </span>
        ) : ''}
        subtitle={selectedTask ? `${selectedTask.type} · ${selectedTask.host} · created ${selectedTask.created}` : ''}
      >
        {selectedTask && <TaskDetail task={selectedTask}/>}
      </Drawer>
    </div>
  );
};

const TaskDetail = ({ task }) => {
  const stdout = task.status === 'success' ? `[sysmon-agent v0.9.4]
[12:18:02.118] ${task.type} starting (dry-run)
[12:18:02.142] allowlist: matched (rule rust-sysmonitor-*)
[12:18:02.156] target host=${task.host} reachable
[12:18:02.182] performing simulation...
[12:18:02.412] DRY-RUN OK
  - 0 files would be removed
  - 0 services would be restarted
  - 1 candidate identified for review
[12:18:02.530] task completed, audit=${task.audit}` : task.status === 'rejected' ? '' : task.status === 'failed' ? `[sysmon-agent v0.9.4]
[10:55:32.502] ${task.type} starting (dry-run)
[10:55:32.518] allowlist: matched
[10:55:32.580] connecting to host=${task.host}...
[10:57:14.802] ERROR: agent unreachable (timeout after 90s)
[10:57:14.802] task aborted` : '';

  return (
    <div className="col">
      <div className="grid-2">
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Permission</div>
          <div style={{ marginTop: 6 }}><PermBadge mode={task.perm}/></div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Mode</div>
          <div style={{ marginTop: 6 }}>{task.dryrun ? <DryRunBadge/> : <span className="risk risk-critical">BLOCKED</span>}</div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Executor</div>
          <div className="mono" style={{ marginTop: 6, color: task.executor === 'auto-remediation' ? '#c4b5fd' : 'var(--text-1)' }}>{task.executor}</div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Audit ID</div>
          <div className="mono" style={{ marginTop: 6, color: 'var(--rust-2)' }}>{task.audit}</div>
        </div>
      </div>

      <div className="hr"/>

      <div>
        <div className="card-sub" style={{ marginBottom: 6, color: 'var(--text-3)' }}>命令预览</div>
        <CmdPreview parts={[
          { type: 'prompt', v: '$' },
          { type: 'cmd', v: `sysmon-agent ${task.type.replace('.', ' ')}` },
          { type: 'flag', v: `--host ${task.host}` },
          ...(task.dryrun ? [{ type: 'flag', v: '--dry-run' }] : []),
          { type: 'flag', v: `--audit ${task.audit}` },
        ]}/>
      </div>

      <div>
        <div className="card-sub" style={{ marginBottom: 6, color: 'var(--text-3)' }}>安全检查</div>
        <SafetyChecklist items={
          task.status === 'rejected'
            ? [
                { ok: false, label: '任意命令输入被禁用 · 不在固定安全动作 allowlist 内' },
                { ok: false, label: 'Permission Mode 不足 (要求 ops, 当前 safe)' },
                { ok: true,  label: '已写入 audit log · ' + task.audit },
              ]
            : task.status === 'failed'
            ? [
                { ok: true,  label: 'allowlist matched · 任务策略校验通过' },
                { ok: true,  label: 'dry-run mode active' },
                { ok: false, label: 'agent timeout · 任务执行未完成' },
              ]
            : [
                { ok: true, label: 'allowlist matched · ' + task.type },
                { ok: true, label: 'dry-run mode active · 无真实写操作' },
                { ok: true, label: '审计记录已写入 ' + task.audit },
                { ok: true, label: '冷却窗口内未触发重复执行' },
              ]
        }/>
      </div>

      {task.reason && (
        <div className="card" style={{ borderColor: 'rgba(240, 71, 61, 0.25)' }}>
          <div className="card-body compact">
            <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
              <Icon name="warn" size={14} stroke="#ff8a80"/>
              <div>
                <div style={{ fontSize: 12, color: '#ff8a80', fontWeight: 500 }}>Policy reason</div>
                <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>{task.reason}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {stdout && (
        <div>
          <div className="card-sub" style={{ marginBottom: 6, color: 'var(--text-3)' }}>stdout</div>
          <div className="cmd-preview" style={{ fontSize: 11, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
            {stdout}
          </div>
        </div>
      )}

      <div className="row" style={{ justifyContent: 'space-between', paddingTop: 6 }}>
        <span className="row" style={{ gap: 6 }}>
          <span className="card-sub mono">exit code</span>
          <span className="mono" style={{ color: task.status === 'success' ? '#6ee2a3' : task.status === 'failed' ? '#ff8a80' : 'var(--text-3)' }}>
            {task.status === 'success' ? '0' : task.status === 'failed' ? '124 (timeout)' : task.status === 'rejected' ? 'n/a' : 'pending'}
          </span>
        </span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn btn-ghost">查看 audit</button>
          <button className="btn">复制 task</button>
        </span>
      </div>
    </div>
  );
};

window.Tasks = Tasks;
window.TaskDetail = TaskDetail;
window.TaskStatusBadge = TaskStatusBadge;
