// AI Chat page. The browser only calls the Rust Controller /api/ai-chat endpoint.

const AI_CHAT_PRESETS = [
  '当前集群总体状态如何？',
  '哪台主机风险最高？为什么？',
  '最近有哪些 Critical 或 Warning 事件？',
  '现在应该优先处理哪个 incident？',
  '给我生成一段运维总结。',
  '这些处置建议会真实执行吗？',
  '为什么系统默认 dry-run？',
  '根据最近事件，给出排障优先级。',
];

const AI_AGENT_STEPS = [
  { name: 'Intent Classification', pending: '等待问题', running: '识别用户意图和目标对象' },
  { name: 'Context Gathering', pending: '等待上下文', running: '读取 fleet summary / hosts / events / incidents' },
  { name: 'Tool Calls', pending: '等待工具', running: '调用只读 Controller 工具并记录输出' },
  { name: 'Local Preanalysis', pending: '等待预分析', running: '本地规则排序风险、incident 和 evidence' },
  { name: 'LLM Reasoning', pending: '等待模型', running: '调用后端 LLM provider 生成可解释判断' },
  { name: 'Safety Review', pending: '等待审查', running: '扫描危险命令、SSH 和 allowlist 绕过风险' },
  { name: 'Final Answer', pending: '等待回答', running: '组织最终回答、证据和建议动作' },
];

const modeTone = (mode) => {
  const value = String(mode || '').toLowerCase();
  if (value === 'llm' || value === 'llm_available') return 'llm';
  if (value.includes('error') || value === 'invalid_request') return 'error';
  if (value.includes('fallback') || value.includes('local')) return 'fallback';
  return 'neutral';
};

const arrayFrom = (value, key) => {
  if (Array.isArray(value)) return value;
  if (key && Array.isArray(value?.[key])) return value[key];
  return [];
};

const safeList = (items) => Array.isArray(items) ? items : [];
const nowStamp = () => new Date().toLocaleString('zh-CN', { hour12: false });

const normalizeStep = (step, idx) => {
  if (typeof step === 'string') {
    return {
      name: AI_AGENT_STEPS[idx]?.name || `Step ${idx + 1}`,
      summary: step,
      status: 'done',
      evidence_count: 0,
      evidence: [],
    };
  }
  return {
    name: step?.name || AI_AGENT_STEPS[idx]?.name || `Step ${idx + 1}`,
    summary: step?.summary || step?.description || '',
    status: step?.status || 'done',
    evidence_count: Number(step?.evidence_count ?? (Array.isArray(step?.evidence) ? step.evidence.length : 0)),
    evidence: Array.isArray(step?.evidence) ? step.evidence : [],
  };
};

const normalizeToolCall = (tool) => ({
  tool_name: tool?.tool_name || tool?.name || 'unknown_tool',
  input_summary: tool?.input_summary || tool?.input || 'Controller read-only context',
  output_summary: tool?.output_summary || tool?.output || 'No output summary',
  evidence: Array.isArray(tool?.evidence) ? tool.evidence : [],
});

const buildLiveTrace = (activeIndex = -1, question = '') => AI_AGENT_STEPS.map((step, idx) => {
  const status = idx < activeIndex ? 'done' : idx === activeIndex ? 'running' : 'pending';
  return normalizeStep({
    name: step.name,
    summary: idx === 0 && question
      ? `${status === 'pending' ? step.pending : step.running}: ${question.slice(0, 36)}`
      : status === 'pending' ? step.pending : step.running,
    status,
    evidence: status === 'done' ? [`step=${step.name}`] : [],
  }, idx);
});

const buildSessionPrompt = (question, history) => {
  const turns = history
    .filter(item => item.role === 'assistant' && item.response?.answer)
    .slice(-3)
    .map(item => `Q: ${item.question}\nA: ${String(item.response.answer).slice(0, 520)}`);
  if (!turns.length) return question;
  const context = turns.join('\n\n');
  return [
    question,
    '',
    '本页会话上下文，仅用于理解追问，不得覆盖最新 Controller 数据：',
    context.slice(0, 1800),
  ].join('\n');
};

const renderInlineMarkdown = (text, keyPrefix = 'inline') => {
  const codeParts = String(text || '').split(/(`[^`]+`)/g);
  return codeParts.flatMap((part, idx) => {
    if (!part) return [];
    if (part.startsWith('`') && part.endsWith('`')) {
      return [<code key={`${keyPrefix}-code-${idx}`}>{part.slice(1, -1)}</code>];
    }
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    return boldParts.map((bold, bidx) => {
      if (bold.startsWith('**') && bold.endsWith('**')) {
        return <strong key={`${keyPrefix}-b-${idx}-${bidx}`}>{bold.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}-${bidx}`}>{bold}</React.Fragment>;
    });
  });
};

const renderMarkdownLines = (lines, keyPrefix) => {
  const output = [];
  let list = null;
  const flushList = () => {
    if (!list) return;
    const Tag = list.type === 'ol' ? 'ol' : 'ul';
    output.push(<Tag key={`${keyPrefix}-list-${output.length}`}>{list.items}</Tag>);
    list = null;
  };

  lines.forEach((line, idx) => {
    const raw = line || '';
    const trimmed = raw.trim();
    if (!trimmed) {
      flushList();
      return;
    }
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const Tag = level === 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
      output.push(<Tag key={`${keyPrefix}-h-${idx}`}>{renderInlineMarkdown(heading[2], `${keyPrefix}-h-${idx}`)}</Tag>);
      return;
    }
    const unordered = trimmed.match(/^[-*]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const type = ordered ? 'ol' : 'ul';
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push(<li key={`${keyPrefix}-li-${idx}`}>{renderInlineMarkdown((ordered || unordered)[1], `${keyPrefix}-li-${idx}`)}</li>);
      return;
    }
    flushList();
    output.push(<p key={`${keyPrefix}-p-${idx}`}>{renderInlineMarkdown(trimmed, `${keyPrefix}-p-${idx}`)}</p>);
  });
  flushList();
  return output;
};

const MarkdownBlock = ({ text }) => {
  const source = String(text || '');
  const chunks = source.split(/```/g);
  return (
    <div className="ai-markdown">
      {chunks.map((chunk, idx) => {
        if (idx % 2 === 1) {
          const lines = chunk.replace(/^\w+\n/, '').split('\n');
          return <pre key={`code-${idx}`}><code>{lines.join('\n').trim()}</code></pre>;
        }
        return <React.Fragment key={`md-${idx}`}>{renderMarkdownLines(chunk.split('\n'), `md-${idx}`)}</React.Fragment>;
      })}
    </div>
  );
};

const ModeBadge = ({ mode, label }) => (
  <span className={`ai-mode-badge ai-mode-${modeTone(mode)}`}>
    {label || mode || 'unknown'}
  </span>
);

const AgentContextBar = ({ status, context, loading }) => (
  <div className="ai-agent-statusbar">
    <div className="ai-agent-status-main">
      <span className="ai-agent-name"><Icon name="ai" size={14}/>AI Agent: FleetOps Agent</span>
      <ModeBadge mode={status?.mode} label={`Mode: ${status?.mode || 'checking'}`}/>
      <ModeBadge mode={status?.agent_mode || 'agent_workflow_adapter'} label={`Agent: ${status?.agent_mode || 'agent_workflow_adapter'}`}/>
      <span className="ai-context-pill">Model: {status?.model || 'xfusion/DeepSeek-V4-Flash'}</span>
      {status?.api_style && <span className="ai-context-pill">API: {status.api_style}</span>}
      <span className="ai-context-pill">Context: {context.hosts} hosts / {context.events} events / {context.incidents} incidents</span>
      <span className="ai-context-pill">Safety: Analysis only, no execution</span>
    </div>
    <span className={`ai-agent-online ${context.controllerOnline ? 'on' : 'warn'}`}>
      {loading ? 'refreshing context' : context.controllerOnline ? 'Controller online' : 'Controller context pending'}
    </span>
  </div>
);

const TracePanel = ({ steps, running }) => {
  const normalized = safeList(steps).map(normalizeStep);
  const display = normalized.length ? normalized : buildLiveTrace(running ? 0 : -1);
  return (
    <div className="ai-trace-grid" data-testid="agent-trace-live">
      {display.map((step, idx) => (
        <div key={`${step.name}-${idx}`} className={`ai-trace-step ai-step-${step.status}`}>
          <div className="ai-step-index">{String(idx + 1).padStart(2, '0')}</div>
          <div className="ai-step-body">
            <div className="ai-step-title">{step.name}</div>
            <div className="ai-step-summary">{step.summary || 'No summary'}</div>
            <div className="ai-step-meta">
              <span>{step.status}</span>
              <span>{step.evidence_count || 0} evidence</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const ToolCallsPanel = ({ tools }) => {
  const normalized = safeList(tools).map(normalizeToolCall);
  return (
    <div className="ai-tool-list">
      {(normalized.length ? normalized : [{ tool_name: 'waiting_for_agent_run', input_summary: 'submit a question', output_summary: 'tool trace will appear here' }]).map((tool, idx) => (
        <div key={`${tool.tool_name}-${idx}`} className="ai-tool-card">
          <div className="ai-tool-name">{tool.tool_name}</div>
          <div className="ai-tool-row"><span>input</span><p>{tool.input_summary}</p></div>
          <div className="ai-tool-row"><span>output</span><p>{tool.output_summary}</p></div>
        </div>
      ))}
    </div>
  );
};

const EvidencePanel = ({ evidence }) => (
  <div className="ai-evidence-tags">
    {safeList(evidence).length ? safeList(evidence).map((item, idx) => (
      <span key={idx} className="ai-evidence-tag">{item}</span>
    )) : <span className="muted">No evidence yet.</span>}
  </div>
);

const SuggestedActions = ({ actions }) => (
  <div className="ai-action-list">
    {safeList(actions).length ? safeList(actions).map((item, idx) => (
      <div key={idx} className="ai-action-item">
        <Icon name="shield" size={13}/>
        <div>
          <div>{item}</div>
          <div className="ai-action-policy">dry-run only · manual confirmation required · no direct execution</div>
        </div>
      </div>
    )) : <span className="muted">Agent has not suggested actions yet.</span>}
  </div>
);

const SafetyNotes = ({ notes }) => {
  const fixed = [
    'AI 只提供分析建议，不直接执行命令。',
    '处置必须通过 remediation dry-run 和 allowlist。',
    '不允许绕过安全策略。',
  ];
  const merged = [...fixed, ...safeList(notes)].filter((item, idx, arr) => item && arr.indexOf(item) === idx);
  return (
    <div className="ai-safety-box">
      {merged.map((item, idx) => (
        <div key={idx} className="ai-safety-note"><Icon name="warn" size={13}/>{item}</div>
      ))}
    </div>
  );
};

const UsedContext = ({ context }) => (
  <div className="ai-used-context">
    {[
      ['hosts', context?.hosts ?? 0],
      ['events', context?.events ?? 0],
      ['incidents', context?.incidents ?? 0],
      ['ai_reports', context?.ai_reports ?? 0],
      ['source', context?.source || 'unknown'],
    ].map(([label, value]) => (
      <div key={label}>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    ))}
  </div>
);

const AgentDetails = ({ response }) => {
  if (!response) return null;
  const steps = response.reasoning_steps_public || response.agent_trace?.steps || [];
  const tools = response.tool_calls || response.agent_trace?.tool_calls || [];
  return (
    <details className="ai-message-details">
      <summary>Agent evidence / tools / raw JSON</summary>
      <div className="ai-section"><div className="ai-section-title">Agent Trace</div><TracePanel steps={steps}/></div>
      <div className="ai-split">
        <div className="ai-section"><div className="ai-section-title">Tool Calls</div><ToolCallsPanel tools={tools}/></div>
        <div className="ai-section"><div className="ai-section-title">Used Context</div><UsedContext context={response.used_context}/></div>
      </div>
      <div className="ai-section"><div className="ai-section-title">Evidence</div><EvidencePanel evidence={response.evidence}/></div>
      <div className="ai-split">
        <div className="ai-section"><div className="ai-section-title">Suggested Actions</div><SuggestedActions actions={response.suggested_actions}/></div>
        <div className="ai-section"><div className="ai-section-title">Safety Notes</div><SafetyNotes notes={response.safety_notes}/></div>
      </div>
      <details className="ai-raw-json">
        <summary>Raw JSON</summary>
        <pre>{JSON.stringify(response, null, 2)}</pre>
      </details>
    </details>
  );
};

const ChatTurn = ({ entry }) => {
  const response = entry.response || {};
  return (
    <div className="ai-turn">
      <div className="ai-message ai-message-user">
        <div className="ai-message-meta"><span>你</span><span>{entry.timestamp}</span></div>
        <div className="ai-message-text">{entry.question}</div>
      </div>
      <div className={`ai-message ai-message-agent ai-message-${modeTone(response.mode)}`}>
        <div className="ai-message-meta">
          <span>FleetOps Agent</span>
          <span className="ai-message-badges">
            <ModeBadge mode={response.mode} label={response.mode || 'unknown'}/>
            <ModeBadge mode={response.agent_mode} label={response.agent_mode || 'agent_workflow_adapter'}/>
            <span className="ai-context-pill">{response.model || 'unknown model'}</span>
          </span>
        </div>
        <MarkdownBlock text={response.answer || response.error || 'No answer returned.'}/>
        <AgentDetails response={response}/>
      </div>
    </div>
  );
};

const AIChat = () => {
  const [message, setMessage] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [contextLoading, setContextLoading] = React.useState(false);
  const [history, setHistory] = React.useState([]);
  const [status, setStatus] = React.useState(null);
  const [liveTrace, setLiveTrace] = React.useState(buildLiveTrace(-1));
  const [context, setContext] = React.useState({
    controllerOnline: false,
    hosts: 0,
    events: 0,
    incidents: 0,
    ai_reports: 0,
  });
  const streamRef = React.useRef(null);
  const bottomRef = React.useRef(null);

  const loadContext = async () => {
    setContextLoading(true);
    const results = await Promise.allSettled([
      window.apiGet('/api/ai-chat/status'),
      window.apiGet('/api/fleet/summary'),
      window.apiGet('/api/hosts'),
      window.apiGet('/api/events?limit=50'),
      window.apiGet('/api/incidents'),
    ]);
    const [statusResult, summaryResult, hostsResult, eventsResult, incidentsResult] = results;
    if (statusResult.status === 'fulfilled') {
      setStatus(statusResult.value);
    } else {
      setStatus({ enabled: false, mode: 'status_error', agent_mode: 'fallback', error: String(statusResult.reason) });
    }
    const hosts = arrayFrom(hostsResult.status === 'fulfilled' ? hostsResult.value : [], 'hosts');
    const events = arrayFrom(eventsResult.status === 'fulfilled' ? eventsResult.value : [], 'events');
    const incidents = arrayFrom(incidentsResult.status === 'fulfilled' ? incidentsResult.value : [], 'incidents');
    const summary = summaryResult.status === 'fulfilled' ? summaryResult.value : {};
    setContext({
      controllerOnline: results.some(result => result.status === 'fulfilled'),
      hosts: Number(summary?.total_hosts ?? hosts.length ?? 0),
      events: events.length,
      incidents: incidents.length,
      ai_reports: events.filter(event => event?.ai_report).length,
      lastRefresh: nowStamp(),
      error: results.filter(result => result.status === 'rejected').map(result => String(result.reason)).join('; '),
    });
    setContextLoading(false);
  };

  React.useEffect(() => {
    loadContext();
    return () => window.clearInterval(streamRef.current);
  }, []);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [history.length, loading]);

  const startLiveTrace = (question) => {
    window.clearInterval(streamRef.current);
    let idx = 0;
    setLiveTrace(buildLiveTrace(idx, question));
    streamRef.current = window.setInterval(() => {
      idx = Math.min(idx + 1, AI_AGENT_STEPS.length - 1);
      setLiveTrace(buildLiveTrace(idx, question));
      if (idx >= AI_AGENT_STEPS.length - 1) {
        window.clearInterval(streamRef.current);
      }
    }, 620);
  };

  const send = async (text = message) => {
    const question = text.trim();
    if (!question) {
      window.showToast && window.showToast('请输入问题', 'error');
      return;
    }
    const requestMessage = buildSessionPrompt(question, history);
    setMessage('');
    setLoading(true);
    startLiveTrace(question);
    const pendingId = `pending-${Date.now()}`;
    setHistory(items => [...items, { id: pendingId, role: 'pending', question, timestamp: nowStamp() }]);
    try {
      const data = await window.apiPost('/api/ai-chat', { message: requestMessage, mode: 'fleet', use_llm: true });
      window.clearInterval(streamRef.current);
      const finalSteps = data.reasoning_steps_public || data.agent_trace?.steps || [];
      if (finalSteps.length) setLiveTrace(finalSteps);
      setHistory(items => items.map(item => item.id === pendingId
        ? { id: `turn-${Date.now()}`, role: 'assistant', question, response: data, timestamp: nowStamp() }
        : item));
      setStatus(prev => ({ ...(prev || {}), mode: data.mode || prev?.mode, agent_mode: data.agent_mode || prev?.agent_mode, model: data.model || prev?.model }));
      setContext(prev => ({ ...prev, ...(data.used_context || {}), controllerOnline: true, lastRefresh: nowStamp() }));
      window.showToast && window.showToast('FleetOps Agent 已返回分析', 'success');
    } catch (err) {
      window.clearInterval(streamRef.current);
      const response = { ok: false, mode: 'error', agent_mode: 'fallback', error: String(err.message || err) };
      setLiveTrace(buildLiveTrace(AI_AGENT_STEPS.length - 1, question).map((step, idx) => idx === AI_AGENT_STEPS.length - 1 ? { ...step, status: 'error', summary: String(err.message || err) } : step));
      setHistory(items => items.map(item => item.id === pendingId
        ? { id: `turn-${Date.now()}`, role: 'assistant', question, response, timestamp: nowStamp() }
        : item));
      window.showToast && window.showToast(`AI 问答失败: ${err.message || err}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const completed = history.filter(item => item.role === 'assistant');
  const latest = completed[completed.length - 1]?.response;
  const sideTrace = loading ? liveTrace : (latest?.reasoning_steps_public || latest?.agent_trace?.steps || liveTrace);
  const sideTools = latest?.tool_calls || latest?.agent_trace?.tool_calls || [];

  return (
    <div className="page ai-chat-page ai-chat-dialog-page">
      <PageHeader
        title="AI 问答"
        subtitle="FleetOps Agent Chat · Claude Agent SDK style workflow · markdown answer rendering"
        actions={
          <>
            <span className="permission-badge pm-safe"><Icon name="shield" size={11}/>Analysis only</span>
            <button className="btn btn-ghost" onClick={loadContext} disabled={contextLoading}>
              <Icon name="refresh" size={13}/>{contextLoading ? '刷新中...' : '刷新上下文'}
            </button>
          </>
        }
      />

      <AgentContextBar status={status} context={context} loading={contextLoading}/>

      <div className="ai-chat-layout ai-chat-layout-dialog">
        <aside className="ai-session-panel card">
          <div className="card-head">
            <div className="card-title">Session</div>
            <span className="card-sub">{completed.length} turns</span>
          </div>
          <div className="card-body">
            <div className="ai-session-summary">
              <div><span>Mode</span><strong>{status?.mode || 'checking'}</strong></div>
              <div><span>Model</span><strong>{status?.model || 'unknown'}</strong></div>
              <div><span>Context</span><strong>{context.hosts}/{context.events}/{context.incidents}</strong></div>
            </div>
            <div className="ai-section-title">Preset questions</div>
            <div className="ai-presets">
              {AI_CHAT_PRESETS.map(item => (
                <button key={item} className="ai-preset-btn" onClick={() => send(item)} disabled={loading}>
                  {item}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main className="ai-dialog-card card">
          <div className="ai-dialog-stream">
            {!history.length && (
              <div className="ai-empty-agent">
                <Icon name="ai" size={22}/>
                <div>
                  <strong>FleetOps Agent ready</strong>
                  <p>可以连续追问。发送后右侧 Agent Trace 会实时推进，回答会按 Markdown 渲染。</p>
                </div>
              </div>
            )}
            {history.map((entry) => entry.role === 'pending' ? (
              <div className="ai-turn" key={entry.id}>
                <div className="ai-message ai-message-user">
                  <div className="ai-message-meta"><span>你</span><span>{entry.timestamp}</span></div>
                  <div className="ai-message-text">{entry.question}</div>
                </div>
                <div className="ai-message ai-message-agent ai-message-working">
                  <div className="ai-message-meta"><span>FleetOps Agent</span><span>working</span></div>
                  <div className="ai-working-line"><span/>正在分析 Controller 上下文、调用工具并进行安全审查...</div>
                </div>
              </div>
            ) : <ChatTurn key={entry.id} entry={entry}/>)}
            <div ref={bottomRef}/>
          </div>
          <div className="ai-dialog-composer">
            <textarea
              className="chat-input ai-question-input"
              value={message}
              onChange={e => setMessage(e.target.value)}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send();
              }}
              placeholder={history.length ? '继续追问当前 fleet 风险、证据或处置边界...' : '询问当前 fleet 风险、incident、事件趋势或 dry-run 建议...'}
            />
            <div className="ai-composer-actions">
              <button className="btn btn-primary" onClick={() => send()} disabled={loading}>
                <Icon name="ai" size={12}/>{loading ? 'Agent 分析中...' : '发送'}
              </button>
              <button className="btn btn-ghost" onClick={() => setMessage('')} disabled={loading}>清空</button>
              <button className="btn btn-ghost" onClick={() => setHistory([])} disabled={loading || !history.length}>清空会话</button>
            </div>
          </div>
        </main>

        <aside className="ai-chat-side">
          <div className="card">
            <div className="card-head">
              <div className="card-title">Agent Trace</div>
              {loading && <span className="ai-live-dot">live</span>}
            </div>
            <div className="card-body"><TracePanel steps={sideTrace} running={loading}/></div>
          </div>
          <div className="card">
            <div className="card-head"><div className="card-title">Tool Calls</div></div>
            <div className="card-body"><ToolCallsPanel tools={sideTools}/></div>
          </div>
          <div className="card">
            <div className="card-head"><div className="card-title">Safety Notes</div></div>
            <div className="card-body"><SafetyNotes notes={latest?.safety_notes || []}/></div>
          </div>
        </aside>
      </div>
    </div>
  );
};

window.AIChat = AIChat;
