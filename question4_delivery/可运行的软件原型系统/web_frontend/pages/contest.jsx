// Contest review console: four focused pages for evaluation and demo.

async function contestApi(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return await res.json();
}

function useContest(path, refreshKey = 0) {
  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const reload = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await contestApi(path));
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setLoading(false);
    }
  }, [path, refreshKey]);
  React.useEffect(() => { reload(); }, [reload]);
  return { data, loading, error, reload };
}

function ContestLoading({ error }) {
  if (error) return <Callout kind="error" icon="!">评分验收数据加载失败：{error}</Callout>;
  return <div className="card"><div className="card-body mono">正在读取真实基准评测产物...</div></div>;
}

function scoreKind(status) {
  return status === "pass" ? "green" : status === "check" ? "warn" : "error";
}

function statusLabel(status) {
  if (status === true || status === "pass") return "通过";
  if (status === false || status === "check") return "待检查";
  if (status === "error") return "失败";
  return String(status ?? "");
}

function localizeEvidenceText(text) {
  return String(text || "")
    .replace(/Benchmark/g, "基准评测")
    .replace(/benchmark 评分/g, "基准评测评分")
    .replace(/Web API/g, "Web 接口")
    .replace(/CLI/g, "命令行")
    .replace(/debug traces/g, "调试证据")
    .replace(/debug trace/g, "调试证据")
    .replace(/debug/g, "调试")
    .replace(/schema 校验/g, "格式校验")
    .replace(/answers 只由/g, "answers.json 只由")
    .replace(/(\d+)\s*benchmark libraries for\s*(\d+)\s*expected questions under/g, "$1 个题目库，对应 $2 道预期题目，存放于")
    .replace(/(\d+)\s*\/\s*(\d+)\s*answered/g, "$1/$2 已作答")
    .replace(/traces=(\d+)/g, "证据记录=$1")
    .replace(/missing=(\d+)/g, "缺失=$1")
    .replace(/duplicate=(\d+)/g, "重复=$1")
    .replace(/invalid=(\d+)/g, "非法=$1")
    .replace(/validation=(\d+)/g, "校验=$1")
    .replace(/Hermes key/g, "Hermes 密钥")
    .replace(/configured\/missing/g, "已配置/缺失")
    .replace(/submission updated ([^;]+); summary updated ([^\n]+)/g, "提交文件更新时间 $1；评分汇总更新时间 $2")
    .replace(/四类\s*基准评测\s*能力/g, "四类基准评测能力");
}

const ABILITY_META = {
  accurate_retrieval: {
    short: "AR",
    title: "准确检索能力",
    points: 26,
    standard: "在多源信息、长时间跨度及干扰信息存在时，稳定、准确召回当前问题最相关的有效信息，并过滤无关、过期或噪声记忆。",
    system: "按题独立库检索上下文，证据记录保留 qa_pair_id、chunk_id、source_path、strategy 与最终答案。",
  },
  conflict_resolution: {
    short: "CR",
    title: "冲突消解能力",
    points: 13,
    standard: "面对信息更新或前后矛盾内容，识别冲突、判断信息有效性，并通过更新/替换机制维持记忆一致性。",
    system: "冲突题优先解析最终决议线，保留旧值、候选值、最终值和被替换线索，避免旧信息干扰当前答案。",
  },
  long_range_understanding: {
    short: "LRU",
    title: "长程理解能力",
    points: 13,
    standard: "在长上下文、多阶段任务和复杂事件链中保持历史信息，完成跨阶段信息整合、因果关联和长程推理。",
    system: "长程题聚合证据并输出结构化摘要，严格隔离模式下只读取该题独立库内允许上下文。",
  },
  test_time_learning: {
    short: "TTL",
    title: "测试时学习能力",
    points: 13,
    standard: "评测过程中对新增信息即时写入、持续更新和正确调用，并在多轮动态交互中稳定区分新旧记忆。",
    system: "测试时学习题沉淀本轮标签规则和调用边界，答案证据记录规则命中、证据来源和最终标签。",
  },
};

const RUBRIC_GROUPS = [
  { title: "功能实现", weight: "50%", detail: "准确检索 26 分、冲突消解 13 分、长程理解 13 分、测试时学习 13 分。", proof: "由官方基准评测、提交文件和调试证据证明。" },
  { title: "性能表现", weight: "10%", detail: "多轮交互、长周期运行和高记忆负载下的响应时效性。", proof: "运行页展示生成/评分耗时与可重复执行入口。" },
  { title: "稳定性与一致性", weight: "10%", detail: "重复评测、多轮交互下结果不漂移，缺失、重复、非法与校验稳定。", proof: "审计项检查 missing、duplicate、invalid、validation issue。" },
  { title: "用户体验", weight: "10%", detail: "用户能清楚看到智能体如何写入记忆、检索证据、生成答案和解释决策。", proof: "智能体对话页同屏展示会话、证据、Wiki 页面和隔离审计。" },
  { title: "工程质量", weight: "10%", detail: "模块划分、接口设计、评测集成和本地复现流程清晰。", proof: "后端 API、memory_agent、官方评分脚本和提交产物分层。" },
  { title: "创新性", weight: "10%", detail: "独立记忆库、Hermes LLM Wiki、冲突更新与测试时学习机制形成闭环。", proof: "动态建库会实际生成 wiki 页面并用其回答问题。" },
];

const DEMO_SAMPLE_TEXT = `会议纪要 | G51-004
议题：展陈复核会 调整事项。
最初草案将场地写为 竹影坊，开始时间写为 11:21，主设备写为 培训手册箱。
讨论阶段补充了 清风厅 与 平板车 两项备选方案。
决议栏最终确认：活动改到 清风厅，开始时间改为 12:21，现行设备改为 平板车。
纪要附注强调：旧房间 竹影坊 与旧设备 培训手册箱 仅作历史留档，后续安排以决议栏为准。`;

const DEMO_SAMPLE_QUESTION = "线程 G51-004 的最终房间是什么？";

function taskDisplayName(task) {
  return ABILITY_META[task]?.title || task || "未分组";
}

function strategyDisplayName(strategy) {
  const map = {
    dynamic_extractive_memory_agent: "动态抽取式记忆智能体",
    dynamic_hermes_isolated_memory_agent: "Hermes 独立记忆智能体",
    dynamic_structured_memory_agent: "结构化独立记忆智能体",
    hermes_llm_wiki_memory_agent: "Hermes LLM Wiki 记忆智能体",
    hermes_llm_wiki_not_configured: "Hermes LLM Wiki 未启用",
    hermes_llm_wiki_timeout_fallback: "Hermes LLM Wiki 超时兜底",
    hermes_llm_memory_agent: "Hermes 记忆智能体",
    heuristic_isolated_memory_agent: "规则增强独立记忆智能体",
    heuristic_memory_agent: "规则增强记忆智能体",
  };
  if (!strategy) return "未记录";
  return map[strategy] ? `${map[strategy]}（${strategy}）` : strategy;
}

function qualityEvidence(item, data) {
  const sub = data.submission || {};
  const scoring = data.scoring || {};
  const traces = data.traces || {};
  const map = {
    performance: "展示生成、评分与汇总产物的实时状态，支持现场重复运行。",
    stability: `缺失=${sub.missing_count || 0}，重复=${sub.duplicate_count || 0}，非法=${sub.invalid_count || 0}，校验=${scoring.validation_issue_count || 0}。`,
    ux: `${traces.total_traces || 0} 条证据记录可下钻查看，答案、来源和策略同屏展示。`,
    engineering: "生成入口、记忆模块、评测接口和官方评分脚本分层清晰，可本地复现。",
    innovation: "按题独立记忆库、动态建库、结构化证据、冲突更新与 LLM Wiki 思路形成可演示闭环。",
  };
  return map[item.id] || item.evidence || "证据来自真实运行产物。";
}

function PageUserEntry({ navigate }) {
  return (
    <div className="user-entry-page">
      <header className="user-entry-top">
        <div className="user-entry-brand">
          <div className="sb-logo">4</div>
          <div>
            <b>记忆智能体</b>
            <span>面向会议、决策、更新与问答的可审计记忆系统</span>
          </div>
        </div>
        <div className="user-entry-actions">
          <button className="btn primary" onClick={() => navigate("demo/full-run")}>开始完整验收</button>
          <button className="btn" onClick={() => navigate("user/chat")}>用户体验演示</button>
          <button className="btn" onClick={() => navigate("eval/overview")}>测评后台</button>
        </div>
      </header>

      <main className="user-entry-main">
        <section className="user-entry-copy">
          <Badge kind="green">现场完整验收</Badge>
          <h1>一键跑完 Agent 作答和官方评分。</h1>
          <p>现场演示默认走完整验收流程：读取官方题包、构建独立记忆库、Agent 批量作答、生成 submission，再调用官方 Benchmark + 官方 LLM Judge 输出最终得分。</p>
          <div className="entry-choice-grid">
            <button className="entry-choice primary" onClick={() => navigate("demo/full-run")}>
              <span>现场 Demo 主线</span>
              <b>开始完整验收</b>
              <small>动态展示 400 题 × 3 次独立运行、提交文件、官方评分和审计结果。</small>
            </button>
            <button className="entry-choice" onClick={() => navigate("user/chat")}>
              <span>辅助演示</span>
              <b>用户体验演示</b>
              <small>手动导入一条新数据，观察动态建库、问答和证据链。</small>
            </button>
            <button className="entry-choice" onClick={() => navigate("eval/overview")}>
              <span>评委后台</span>
              <b>查看测评后台</b>
              <small>下钻评分表、submission 覆盖、审计与交付文件。</small>
            </button>
          </div>
        </section>

        <section className="entry-chat-preview">
          <div className="entry-chat-head">
            <span></span>
            <b>完整验收会发生什么</b>
          </div>
          <div className="entry-chat-body">
            <div className="entry-bubble user">开始完整验收。</div>
            <div className="entry-bubble assistant">已读取正式官方题包，并准备 400 个独立记忆库。</div>
            <div className="entry-bubble assistant">Agent 正在逐题作答：ar_safe_00_01、cr_safe_00_01...</div>
            <div className="entry-bubble assistant strong">官方 Benchmark + 官方 LLM Judge 完成，显示最终分数、missing、validation 和审计结果。</div>
          </div>
          <div className="entry-chat-foot">
            <span>逐题作答</span>
            <span>官方评分</span>
            <span>审计交付</span>
          </div>
        </section>
      </main>

      <section className="user-entry-steps">
        {[
          ["01", "完整验收", "一键动态跑完 Agent 批量作答、提交文件和官方评分。"],
          ["02", "用户演示", "可单独粘贴一条新数据，展示动态建库、问答和证据链。"],
          ["03", "测评后台", "查看评分总览、Benchmark 明细、submission 覆盖和交付审计。"],
        ].map(item => (
          <div className="user-step" key={item[0]}>
            <span>{item[0]}</span>
            <b>{item[1]}</b>
            <p>{item[2]}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

function PageFullRunDemo({ navigate }) {
  const [status, setStatus] = React.useState(null);
  const [events, setEvents] = React.useState([]);
  const [runId, setRunId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const loadLatest = React.useCallback(async (id = runId) => {
    const query = id ? `?run_id=${encodeURIComponent(id)}` : "";
    const payload = await contestApi(`/api/demo/full-run/status${query}`);
    setStatus(payload);
    setEvents(payload.events || []);
    if (payload.run_id) setRunId(payload.run_id);
    setBusy(payload.state === "running" || payload.state === "queued");
    return payload;
  }, [runId]);

  React.useEffect(() => {
    loadLatest().catch(() => {});
  }, []);

  React.useEffect(() => {
    if (!runId || !busy) return;
    const timer = setInterval(() => {
      loadLatest(runId).catch(err => setError(String(err.message || err)));
    }, 700);
    return () => clearInterval(timer);
  }, [runId, busy, loadLatest]);

  async function startRun() {
    setError("");
    setBusy(true);
    setRunId("");
    setEvents([]);
    setStatus({
      state: "queued",
      stage: "等待启动",
      stage_index: 0,
      message: "正在创建全新验收任务，本轮不会复用上一轮 submission、debug、评分结果或 Judge 缓存。",
      progress: { answered: 0, total: 0, percent: 0 },
      llm_judge: true,
      mode: "hermes",
      no_fallback: true,
      fresh_run: true,
    });
    try {
      const payload = await contestApi("/api/demo/full-run/start", {
        method: "POST",
        body: JSON.stringify({ mode: "hermes", isolation: "question", llm_judge: true }),
      });
      setStatus(payload);
      setEvents(payload.events || []);
      setRunId(payload.run_id);
    } catch (err) {
      setError(String(err.message || err));
      setBusy(false);
    }
  }

  const stages = status?.stages || [
    "检查模型与官方 Judge",
    "读取官方题包",
    "从零构建独立记忆库",
    "三次独立 Agent 作答",
    "生成三份 submission",
    "官方 Benchmark 汇总评分",
    "审计与交付",
  ];
  const stageIndex = Number(status?.stage_index || 0);
  const state = status?.state || "idle";
  const progress = status?.progress || { answered: 0, total: 0, percent: 0 };
  const metrics = status?.metrics || {};
  const result = status?.result || {};
  const currentQuestion = status?.current_question || {};
  const questionEvents = events.filter(ev => ev.event === "question_answered");
  const recentEvents = events.slice(-18).reverse();
  const completed = state === "completed";
  const failed = state === "error";

  return (
    <div className="page full-run-page">
      <PageHead
        kicker="现场完整验收 · 官方 Benchmark"
        title="完整动态验收流程"
        sub="一次点击从 0 开始真实跑完：正式官方题包 → 400 个独立记忆库 → Hermes Agent 三次独立逐题作答 → 三份 submission → 官方 Benchmark + 官方 LLM Judge 汇总评分 → 审计交付。"
        actions={<><button className="btn primary" disabled={busy} onClick={startRun}>{busy ? "完整验收运行中..." : completed ? "重新开始完整验收" : "开始完整验收"}</button><button className="btn" onClick={() => navigate("user/chat")}>用户体验演示</button><button className="btn" onClick={() => navigate("eval/overview")}>测评后台</button></>}
      />

      {error && <Callout kind="error" icon="!">{error}</Callout>}
      {failed && <Callout kind="error" icon="!">{status.error || "完整验收失败，请查看事件日志。"}</Callout>}

      <div className="full-run-layout">
        <aside className="full-run-panel stage-panel">
          <div className="panel-title"><b>完整流程</b><span>{state === "idle" ? "等待启动" : status?.stage}</span></div>
          <div className="full-stage-list">
            {stages.map((stage, index) => {
              const done = completed || index < stageIndex;
              const active = !completed && !failed && index === stageIndex && state !== "idle";
              return (
                <div className={`full-stage ${done ? "done" : active ? "active" : failed && index === stageIndex ? "error" : ""}`} key={stage}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <b>{stage}</b>
                  <small>{done ? "已完成" : active ? "运行中" : "等待"}</small>
                </div>
              );
            })}
          </div>
          <div className="full-run-note">
            <b>主评分口径</b>
            <p>作答阶段必须使用 Hermes Memory Agent（LLM-Wiki-style 独立记忆库）；没有模型连接就直接失败，不允许降级。评分阶段使用官方 Benchmark 评分脚本 + 官方 LLM Judge。</p>
          </div>
        </aside>

        <main className="full-run-panel log-panel">
          <div className="panel-title">
            <b>实时运行</b>
            <span>{runId || "尚未开始"}</span>
          </div>
          <div className={`full-run-status ${busy ? "running" : completed ? "done" : failed ? "error" : ""}`}>
            <span></span>
            <div>
              <b>{status?.message || "点击开始后，平台会真实调用后端完整流程。"}</b>
              <p>{currentQuestion.qa_pair_id ? `当前题目：${currentQuestion.qa_pair_id} · ${currentQuestion.task_label} · ${currentQuestion.strategy}` : "等待 Agent 开始处理题目"}</p>
            </div>
          </div>
          <div className="answer-progress">
            <div><b>{progress.answered || 0}</b><span>已作答</span></div>
            <div><b>{progress.total || 0}</b><span>题目总数</span></div>
            <div><b>{Math.round(progress.percent || 0)}%</b><span>进度</span></div>
          </div>
          <Bar value={progress.percent || 0} kind={failed ? "error" : completed ? "green" : "blue"} />

          <div className="full-log-grid">
            <section>
              <div className="inspector-title">逐题作答输出 <span>{questionEvents.length}/{progress.total || 1200}</span></div>
              <div className="question-live-list">
                {questionEvents.length ? questionEvents.slice().reverse().map(ev => <FullRunQuestionEvent event={ev} key={`${ev.payload?.qa_pair_id}-${ev.payload?.index}`} />) : <div className="small-muted">开始后这里会逐题显示 qa_pair_id、问题、完整答案、证据来源和耗时。不是静态动画。</div>}
              </div>
            </section>
            <section>
              <div className="inspector-title">事件日志</div>
              <div className="full-event-list">
                {recentEvents.length ? recentEvents.map((ev, idx) => <FullRunEvent event={ev} key={`${ev.event}-${idx}`} />) : <div className="small-muted">后端事件会写入 outputs/demo_runs/&lt;run_id&gt;/events.jsonl。</div>}
              </div>
            </section>
          </div>
        </main>

        <aside className="full-run-panel result-panel">
          <div className="panel-title"><b>实时结果</b><span>{completed ? "已完成" : busy ? "运行中" : "待运行"}</span></div>
          <div className="result-score">
            <span>官方得分</span>
            <b>{metrics.official_score ?? result.score ?? "--"}</b>
            <small>官方 Benchmark + 官方 LLM Judge</small>
          </div>
          <div className="result-metrics">
            <MetricMini label="已作答" value={`${metrics.answered_queries ?? progress.answered ?? 0}/${metrics.total_queries ?? progress.total ?? 0}`} />
            <MetricMini label="缺失" value={metrics.missing_queries ?? "--"} />
            <MetricMini label="校验问题" value={metrics.validation_issue_count ?? "--"} />
            <MetricMini label="LLM Judge" value={status?.llm_judge === false ? "关闭" : "启用"} />
            <MetricMini label="Agent 模式" value={status?.mode === "hermes" ? "Hermes" : "--"} />
            <MetricMini label="降级" value={status?.no_fallback ? "禁止" : "--"} />
          </div>
          <div className="audit-note">
            <b>公平性审计</b>
            <p>每次点击都会清空本轮输出并重新构建题目库；官方 Judge 本轮禁用缓存。生成阶段只读取 questions/context 和独立记忆库；<code>answers.json</code> 仅在官方评分阶段由 Benchmark 脚本读取。</p>
          </div>
          <div className="deliverables">
            <ArtifactLine name="提交文件" path={result.output_path || "data/dataset/submission/run_01~run_03/submission.json"} state={completed ? "pass" : "check"} />
            <ArtifactLine name="调试证据" path={result.debug_path || "outputs/debug_traces.json"} state={completed ? "pass" : "check"} />
            <ArtifactLine name="评分汇总" path={result.summary_path || "data/dataset/scoring_results/final_summary.json"} state={completed ? "pass" : "check"} />
            <ArtifactLine name="流程事件" path={result.events_path || "outputs/demo_runs/<run_id>/events.jsonl"} state={runId ? "pass" : "check"} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function MetricMini({ label, value }) {
  return <div className="metric-mini"><span>{label}</span><b>{value}</b></div>;
}

function FullRunQuestionEvent({ event }) {
  const p = event.payload || {};
  const answer = Array.isArray(p.answer) ? p.answer.join("；") : (p.answer_preview || "");
  const evidence = Array.isArray(p.evidence) ? p.evidence : [];
  return (
    <div className="full-question-event">
      <div><b>{p.qa_pair_id}</b><span>{p.run_name || "run"} · {p.index}/{p.total} · 总进度 {p.global_index || p.index}/{p.global_total || p.total} · {p.task_label}</span></div>
      <p className="question-text">{p.question}</p>
      <p className="answer-text"><span>Agent 输出</span>{answer}</p>
      <small>{strategyDisplayName(p.strategy).split("（")[0]} · 证据 {p.evidence_count || 0} 条 · 耗时 {p.solve_seconds ?? "--"}s · 隔离{p.isolation_pass ? "通过" : "待检查"}</small>
      {evidence.length > 0 && (
        <details className="question-evidence">
          <summary>查看本题证据</summary>
          {evidence.map((hit, idx) => (
            <div className="question-evidence-hit" key={`${hit.chunk_id}-${idx}`}>
              <b>{hit.chunk_id}</b><span>{hit.source_path} · score={hit.score}</span>
              <p>{hit.text}</p>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function FullRunEvent({ event }) {
  return (
    <div className="full-event">
      <span>{event.time}</span>
      <b>{event.message || eventDisplayName(event.event)}</b>
      <small>{event.stage || event.event}</small>
    </div>
  );
}

function PageScoreOverview({ navigate, refreshKey = 0 }) {
  const { data, loading, error } = useContest("/api/contest/overview", refreshKey);
  if (loading || error) return <div className="page"><ContestLoading error={error} /></div>;

  const s = data.scoring;
  const sub = data.submission;
  const audit = data.audit;
  const functionTasks = data.scoring.tasks || [];
  const scorecard = data.scorecard || [];
  const qualityItems = scorecard.filter(item => item.id !== "function");
  const functionItem = scorecard.find(item => item.id === "function") || {};

  return (
    <div className="page contest-page">
      <section className="score-hero">
        <div className="score-hero-copy">
          <div className="page-kicker">评分标准验收台</div>
          <h1>赛题4 AI智能体记忆管理能力设计与评测</h1>
          <p>按评分表组织的最终演示：先看客观基准评测结果，再现场输入新记忆，观察 Hermes LLM Wiki 智能体如何建库、检索、作答和审计。</p>
        </div>
        <div className="score-hero-metrics">
          <MetricCard label="评测得分" value={s.official_score} delta="summary.json" />
          <MetricCard label="覆盖率" value={`${sub.answered}/${sub.total_expected}`} delta={`缺失=${sub.missing_count}`} />
          <MetricCard label="格式校验" value={s.validation_issue_count === 0 ? "通过" : "待检查"} delta={`问题数=${s.validation_issue_count}`} />
          <MetricCard label="审计" value={`${audit.passed}/${audit.total}`} delta="公平性检查" />
        </div>
      </section>

      <div className="grid grid-4" style={{marginBottom:14}}>
        {functionTasks.map(task => (
          <div className="metric" key={task.task}>
            <div className="metric-corner">{task.points} 分</div>
            <div className="metric-label">{task.label}</div>
            <div className="metric-value">{task.task_score.toFixed(1)}</div>
            <div className="metric-delta">{task.answered_queries}/{task.total_queries} 已作答</div>
            <Bar value={task.task_score} kind={task.task_score >= 99 ? "green" : "warn"} />
          </div>
        ))}
      </div>

      <div className="row">
        <div className="card" style={{flex:1.15}}>
          <div className="card-head"><div className="card-title">评分矩阵</div><div className="card-sub">评分映射</div></div>
          <div className="card-body score-standard-grid">
            <ScoreStandardBlock item={functionItem} />
          </div>
          <div className="card-body">
            <div style={{display:"flex", gap:10, flexWrap:"wrap"}}>
              <button className="btn primary" onClick={() => navigate("eval/benchmark")}>进入 Benchmark 运行</button>
              <button className="btn" onClick={() => navigate("eval/audit")}>查看提交审计</button>
            </div>
          </div>
        </div>
        <div className="card" style={{flex:.85}}>
          <div className="card-head"><div className="card-title">综合评分项</div><div className="card-sub">性能 / 体验 / 工程 / 创新</div></div>
          <div className="card-body col">
            {qualityItems.map(item => (
              <div className={`score-tile compact ${item.status}`} key={item.id}>
                <div className="score-tile-top"><Badge kind={scoreKind(item.status)}>{item.weight}</Badge><span>{item.score}/100</span></div>
                <h2>{item.title}</h2>
                <p>{qualityEvidence(item, data)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{marginTop:14}}>
        <div className="card-head"><div className="card-title">评分表映射</div><div className="card-sub">六项评审逻辑</div></div>
        <div className="card-body rubric-grid">
          {RUBRIC_GROUPS.map(item => (
            <div className="rubric-card" key={item.title}>
              <div><b>{item.title}</b><Badge kind="blue">{item.weight}</Badge></div>
              <p>{item.detail}</p>
              <small>{item.proof}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="row" style={{marginTop:14}}>
        <div className="card" style={{flex:1.2}}>
          <div className="card-head"><div className="card-title">验收闭环</div><div className="card-sub">本地流程</div></div>
          <div className="card-body contest-flow">
            {["读取题包", "独立建库", "智能体作答", "生成提交文件", "基准评测评分", "审计提交"].map((step, i) => (
              <div className="flow-chip" key={step}><span>{String(i + 1).padStart(2, "0")}</span>{step}</div>
            ))}
          </div>
        </div>
        <div className="card" style={{flex:.8}}>
          <div className="card-head"><div className="card-title">真实产物</div><div className="card-sub">可追溯</div></div>
          <div className="card-body col">
            <ArtifactLine name="题包入口" path={data.dataset.all_questions_path} state="pass" />
            <ArtifactLine name="提交文件" path={sub.output_path} state={sub.exists ? "pass" : "check"} />
            <ArtifactLine name="评分汇总" path={s.summary_path} state={s.exists ? "pass" : "check"} />
            <ArtifactLine name="调试证据" path={data.traces.debug_path} state={data.traces.exists ? "pass" : "check"} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PageContestBenchmark({ refreshKey = 0, runContestAction, scoreRun = {} }) {
  const { data, loading, error, reload } = useContest("/api/contest/overview", refreshKey);
  const [judgeMode, setJudgeMode] = React.useState("llm");
  async function run(kind) {
    try {
      if (runContestAction) {
        await runContestAction(kind, judgeMode);
      } else {
        await contestApi(kind === "generate" ? "/api/contest/generate" : "/api/contest/score", {
          method: "POST",
          body: JSON.stringify({ mode: "hermes", isolation: "question", llm_judge: judgeMode === "llm" }),
        });
      }
      await reload();
    } catch (err) {
      // The shared scoreRun notice shows the error.
    }
  }
  if (loading || error) return <div className="page"><ContestLoading error={error} /></div>;
  const busy = !!scoreRun.busy;
  const log = scoreRun.log || "";
  const sub = data.submission || {};
  const audit = data.audit || { checks: [], passed: 0, total: 0 };
  const rows = Object.entries(sub.by_task || {});
  return (
    <div className="page">
      <PageHead
        kicker="基准评测 · 运行"
        title="评测提交"
        sub="评分以官方 Benchmark 脚本为准；默认启用官方 LLM Judge，规则评分仅作为本地对照。"
        actions={<><button className="btn primary" disabled={busy} onClick={() => run("generate")}>{busy ? "运行中..." : "生成提交文件"}</button><button className="btn" disabled={busy} onClick={() => run("score")}>{busy ? "官方评分中..." : "运行官方评分"}</button></>}
      />
      <div className="card" style={{marginBottom:14}}>
        <div className="card-head"><div className="card-title">官方基准评测接入</div><div className="card-sub">评价脚本</div></div>
        <div className="card-body contest-benchmark-bridge">
          <div>
            <Badge kind="green">已接入</Badge>
            <b>评分按钮直接调用官方脚本，并默认启用 LLM Judge</b>
            <p>后端执行 <code>benchmark/scripts/run_scoring.py</code>，读取官方 <code>reference/answers.json</code>，对当前 <code>outputs/submission.json</code> 评分；启用 LLM Judge 时由官方评分器调用比赛模型参与 AR/LRU 等判分。答案文件只在评分阶段读取。</p>
          </div>
          <div className="judge-switch">
            <button className={judgeMode === "rule" ? "active" : ""} onClick={() => setJudgeMode("rule")}>规则评分</button>
            <button className={judgeMode === "llm" ? "active" : ""} onClick={() => setJudgeMode("llm")}>LLM Judge</button>
          </div>
          <div className="mono small-muted">
            当前模式：{judgeMode === "llm" ? "官方 Benchmark 基准评测 + 官方 LLM Judge" : "官方 Benchmark 基准评测 + 规则评分对照"}
          </div>
        </div>
      </div>
      <div className="grid grid-4" style={{marginBottom:14}}>
        <MetricCard label="题目总数" value={data.scoring.total_queries} />
        <MetricCard label="已作答" value={data.scoring.answered_queries} />
        <MetricCard label="缺失" value={data.scoring.missing_queries} />
        <MetricCard label="得分" value={data.scoring.official_score} />
      </div>
      <Callout kind="info" icon="i">默认评分口径为 <b>官方 Benchmark + 官方 LLM Judge</b>。生成参数仍为 <code>isolation=question</code>：每个 qa_pair_id 使用物理独立记忆存储实例（MemoryStore）。</Callout>
      <div className="card">
        <div className="card-head"><div className="card-title">运行日志</div><div className="card-sub">{busy ? "运行中" : "就绪"}</div></div>
        <div className="card-body"><pre className="json">{log || "点击按钮后，这里显示真实后端返回的生成/评分结果。"}</pre></div>
      </div>
      <div className="row" style={{marginTop:14}}>
        <div className="card" style={{flex:1}}>
          <div className="card-head"><div className="card-title">提交覆盖</div><div className="card-sub">submission.json</div></div>
          <div className="card-body flush">
            <table className="tbl"><thead><tr><th>题型</th><th>已作答</th><th>应作答</th><th>覆盖率</th></tr></thead><tbody>{rows.map(([task, item]) => <tr key={task}><td>{taskDisplayName(task)}<div className="mono small-muted">{task}</div></td><td>{item.answered}</td><td>{item.expected}</td><td><Bar value={(item.answered / Math.max(1, item.expected)) * 100} kind="green" /></td></tr>)}</tbody></table>
          </div>
        </div>
        <div className="card" style={{flex:1}}>
          <div className="card-head"><div className="card-title">交付文件</div><div className="card-sub">提交材料</div></div>
          <div className="card-body col">
            <ArtifactLine name="系统原型" path="可运行的软件原型系统/" state="pass" />
            <ArtifactLine name="答案文件" path={sub.output_path} state={sub.exists ? "pass" : "check"} />
            <ArtifactLine name="技术说明" path="README.md" state="pass" />
            <ArtifactLine name="评分结果" path={data.scoring.summary_path} state={data.scoring.exists ? "pass" : "check"} />
          </div>
        </div>
      </div>
      <div className="card" style={{marginTop:14}}>
        <div className="card-head"><div className="card-title">公平性审计</div><div className="card-sub">{audit.passed}/{audit.total} 通过</div></div>
        <div className="card-body flush">
          <table className="tbl">
            <thead><tr><th>检查项</th><th>预期</th><th>状态</th><th>证据</th></tr></thead>
            <tbody>{(audit.checks || []).map(c => <tr key={c.item}><td>{localizeEvidenceText(c.item)}</td><td><Badge kind={c.expect === "禁止" ? "error" : "blue"}>{c.expect}</Badge></td><td><Badge kind={c.state === "pass" ? "green" : "warn"}>{statusLabel(c.state)}</Badge></td><td>{localizeEvidenceText(c.evidence)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{marginTop:14}}>
        <div className="card-head"><div className="card-title">复现命令</div><div className="card-sub">可复现</div></div>
        <div className="card-body"><pre className="json">{`PORT=7861 python run_web.py\npython generate_submission.py --dataset data/dataset --out outputs/submission.json --mode heuristic --isolation question\npython benchmark/scripts/run_scoring.py --answers data/dataset/reference --submission outputs/submission.json --output-dir data/dataset/scoring_results\n# 规则评分对照才添加：--no-llm-judge`}</pre></div>
      </div>
    </div>
  );
}

function PageEvalAudit({ refreshKey = 0 }) {
  const { data, loading, error } = useContest("/api/contest/overview", refreshKey);
  if (loading || error) return <div className="page"><ContestLoading error={error} /></div>;
  const sub = data.submission || {};
  const scoring = data.scoring || {};
  const audit = data.audit || { checks: [], passed: 0, total: 0 };
  const rows = Object.entries(sub.by_task || {});
  return (
    <div className="page">
      <PageHead
        kicker="提交审计 · 交付检查"
        title="提交审计"
        sub="集中展示 submission 覆盖率、格式校验、公平性审计和交付文件路径。"
        actions={<Badge kind={audit.passed === audit.total ? "green" : "warn"}>{audit.passed}/{audit.total} 通过</Badge>}
      />
      <div className="grid grid-4" style={{marginBottom:14}}>
        <MetricCard label="题目总数" value={sub.total_expected} />
        <MetricCard label="已作答" value={sub.answered} />
        <MetricCard label="缺失" value={sub.missing_count} />
        <MetricCard label="格式校验" value={scoring.validation_issue_count === 0 ? "通过" : scoring.validation_issue_count} />
      </div>
      <div className="row">
        <div className="card" style={{flex:1}}>
          <div className="card-head"><div className="card-title">提交覆盖</div><div className="card-sub">submission.json</div></div>
          <div className="card-body flush">
            <table className="tbl">
              <thead><tr><th>题型</th><th>已作答</th><th>应作答</th><th>覆盖率</th></tr></thead>
              <tbody>{rows.map(([task, item]) => <tr key={task}><td>{taskDisplayName(task)}<div className="mono small-muted">{task}</div></td><td>{item.answered}</td><td>{item.expected}</td><td><Bar value={(item.answered / Math.max(1, item.expected)) * 100} kind="green" /></td></tr>)}</tbody>
            </table>
          </div>
        </div>
        <div className="card" style={{flex:1}}>
          <div className="card-head"><div className="card-title">交付文件</div><div className="card-sub">提交材料</div></div>
          <div className="card-body col">
            <ArtifactLine name="系统原型" path="可运行的软件原型系统/" state="pass" />
            <ArtifactLine name="答案文件" path={sub.output_path} state={sub.exists ? "pass" : "check"} />
            <ArtifactLine name="评分结果" path={scoring.summary_path} state={scoring.exists ? "pass" : "check"} />
            <ArtifactLine name="调试证据" path={data.traces.debug_path} state={data.traces.exists ? "pass" : "check"} />
          </div>
        </div>
      </div>
      <div className="card" style={{marginTop:14}}>
        <div className="card-head"><div className="card-title">公平性审计</div><div className="card-sub">answers.json 禁读检查</div></div>
        <div className="card-body flush">
          <table className="tbl">
            <thead><tr><th>检查项</th><th>预期</th><th>状态</th><th>证据</th></tr></thead>
            <tbody>{(audit.checks || []).map(c => <tr key={c.item}><td>{localizeEvidenceText(c.item)}</td><td><Badge kind={c.expect === "禁止" ? "error" : "blue"}>{c.expect}</Badge></td><td><Badge kind={c.state === "pass" ? "green" : "warn"}>{statusLabel(c.state)}</Badge></td><td>{localizeEvidenceText(c.evidence)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function PageUserAudit() {
  const { data, loading, error } = useContest("/api/memory/libraries");
  if (loading || error) return <div className="page"><ContestLoading error={error} /></div>;
  const dynamicLibraries = (data.libraries || []).filter(lib => lib.scope_type === "dynamic_demo").slice(0, 8);
  return (
    <div className="page user-audit-page">
      <PageHead
        kicker="用户模式 · 证据与审计"
        title="证据与审计"
        sub="这里只展示用户能理解的记忆边界、证据追踪和隔离状态；复杂评分信息留在测评模式。"
        actions={<Badge kind="blue">动态库 {data.counts?.dynamic_demo || 0}</Badge>}
      />
      <div className="grid grid-3">
        <div className="card"><div className="card-head"><div className="card-title">独立记忆</div></div><div className="card-body"><p className="small-muted">每次导入都会创建一个独立记忆库，后续检索和作答只使用当前库的来源。</p></div></div>
        <div className="card"><div className="card-head"><div className="card-title">证据可追溯</div></div><div className="card-body"><p className="small-muted">答案旁边会显示证据文本、来源路径和切块编号，便于用户判断可信度。</p></div></div>
        <div className="card"><div className="card-head"><div className="card-title">Wiki 编译</div></div><div className="card-body"><p className="small-muted">Hermes LLM Wiki 会把当前记忆整理为 index、evidence、entities、conflicts 等页面。</p></div></div>
      </div>
      <div className="card" style={{marginTop:14}}>
        <div className="card-head"><div className="card-title">最近动态记忆库</div><div className="card-sub">用户导入记录</div></div>
        <div className="card-body col">
          {dynamicLibraries.length ? dynamicLibraries.map(lib => (
            <ArtifactLine key={lib.library_id} name={lib.title || "动态记忆库"} path={`${lib.library_id} · 切块=${lib.chunk_count}`} state="pass" />
          )) : <div className="small-muted">还没有动态导入记录。进入“对话”页导入一批文本后，这里会显示对应的独立记忆库。</div>}
        </div>
      </div>
    </div>
  );
}

function PageIsolatedLibraries() {
  const { data, loading, error, reload } = useContest("/api/memory/libraries");
  const [query, setQuery] = React.useState("");
  const [task, setTask] = React.useState("");
  const [selected, setSelected] = React.useState("");
  const [detail, setDetail] = React.useState(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let alive = true;
    contestApi(`/api/memory/libraries/${encodeURIComponent(selected)}`)
      .then(payload => { if (alive) setDetail(payload); })
      .catch(err => { if (alive) setDetail({ ok: false, error: String(err.message || err) }); });
    return () => { alive = false; };
  }, [selected]);

  if (loading || error) return <div className="page"><ContestLoading error={error} /></div>;
  const libraries = data.libraries || [];
  const filtered = libraries.filter(lib => {
    const q = query.trim().toLowerCase();
    const text = `${lib.library_id} ${lib.qa_pair_id} ${lib.title}`.toLowerCase();
    return (!q || text.includes(q)) && (!task || lib.task === task);
  });
  const tasks = Array.from(new Set(libraries.map(lib => lib.task).filter(Boolean))).sort();

  async function rebuild() {
    setBusy(true);
    try {
      await contestApi("/api/memory/benchmark/rebuild", { method: "POST", body: "{}" });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page library-page">
      <PageHead
        kicker="独立记忆库 · 按题隔离"
        title="独立记忆"
        sub="每个 qa_pair_id 拥有物理独立记忆存储实例（MemoryStore）、切块列表和倒排索引；题量由 all_questions.json 动态决定。"
        actions={<><Badge kind="green">{data.counts.benchmark_question} 个题目库</Badge><button className="btn sm" onClick={rebuild} disabled={busy}>{busy ? "重建中..." : "重建题目库"}</button></>}
      />
      <div className="library-toolbar">
        <input className="product-textarea library-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索 qa_pair_id / library_id" />
        <select value={task} onChange={e => setTask(e.target.value)}>
          <option value="">全部任务</option>
          {tasks.map(item => <option key={item} value={item}>{taskDisplayName(item)}</option>)}
        </select>
        <Badge kind="blue">{filtered.length}/{libraries.length}</Badge>
      </div>
      <div className="library-layout">
        <div className="library-list">
          {filtered.map(lib => (
            <button key={lib.library_id} className={`library-row ${selected === lib.library_id ? "active" : ""}`} onClick={() => setSelected(lib.library_id)}>
              <span className="mono">{lib.qa_pair_id || lib.library_id}</span>
              <b>{taskDisplayName(lib.task || lib.scope_type)}</b>
              <small>上下文={lib.context_index} · 切块={lib.chunk_count}</small>
            </button>
          ))}
        </div>
        <div className="library-detail">
          {!selected && <Callout kind="info" icon="i">选择一个题目库查看允许来源、切块、索引统计和隔离审计。</Callout>}
          {selected && !detail && <ContestLoading />}
          {detail && detail.error && <Callout kind="error" icon="!">{detail.error}</Callout>}
          {detail && detail.ok && (
            <div className="col">
              <div className="grid grid-4">
                <MetricCard label="记忆库类型" value={detail.manifest.scope_type === "benchmark_question" ? "题目库" : "动态库"} delta={detail.manifest.library_id} />
                <MetricCard label="切块数" value={detail.chunk_count} delta="独立切块列表" />
                <MetricCard label="索引词项" value={detail.index_stats.unique_tokens} delta="独立倒排索引" />
                <MetricCard label="审计" value={detail.audit.isolation.passed ? "通过" : "待检查"} delta={`${detail.audit.allowed_sources.length} 个允许来源`} />
              </div>
              <div className="card">
                <div className="card-head"><div className="card-title">允许来源</div><div className="card-sub">来源边界</div></div>
                <div className="card-body col">{(detail.manifest.source_paths || []).map(path => <ArtifactLine key={path} name="允许来源" path={path} state="pass" />)}</div>
              </div>
              <div className="card">
                <div className="card-head"><div className="card-title">切块与索引</div><div className="card-sub">{detail.chunk_count} 个切块</div></div>
                <div className="card-body library-chunks">
                  {(detail.chunks || []).slice(0, 12).map(chunk => (
                    <div className="trace-evidence" key={`${chunk.chunk_id}-${chunk.text.slice(0, 12)}`}>
                      <b>{chunk.chunk_id}</b><span>{chunk.metadata?.source_path}</span><p>{chunk.text}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card">
                <div className="card-head"><div className="card-title">隔离审计</div><div className="card-sub">审计详情</div></div>
                <div className="card-body"><JsonView obj={detail.audit} /></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PageDynamicMemoryDemo() {
  const [title, setTitle] = React.useState("现场演示数据批次");
  const [paste, setPaste] = React.useState(DEMO_SAMPLE_TEXT);
  const [files, setFiles] = React.useState([]);
  const [library, setLibrary] = React.useState(null);
  const [question, setQuestion] = React.useState(DEMO_SAMPLE_QUESTION);
  const [answer, setAnswer] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [flowError, setFlowError] = React.useState("");
  const [liveEvents, setLiveEvents] = React.useState([]);
  const [messages, setMessages] = React.useState([
    {
      role: "assistant",
      title: "智能体已就绪",
      text: "左侧导入一批新数据后，我会创建一个独立记忆库，调用 Hermes 编译 LLM Wiki，再基于当前库回答你的问题。",
      meta: "等待导入数据",
    },
  ]);
  const supported = [".txt", ".md", ".json", ".csv"];

  function fillSample() {
    setTitle("现场演示数据批次");
    setPaste(DEMO_SAMPLE_TEXT);
    setQuestion(DEMO_SAMPLE_QUESTION);
    setFlowError("");
  }

  function resetSession() {
    setLibrary(null);
    setAnswer(null);
    setFlowError("");
    setLiveEvents([]);
    setMessages([
      {
        role: "assistant",
        title: "智能体已就绪",
        text: "左侧导入一批新数据后，我会创建一个独立记忆库，调用 Hermes 编译 LLM Wiki，再基于当前库回答你的问题。",
        meta: "等待导入数据",
      },
    ]);
  }

  async function readFiles(event) {
    const selected = Array.from(event.target.files || []);
    const docs = [];
    for (const file of selected) {
      const suffix = "." + (file.name.split(".").pop() || "").toLowerCase();
      if (!supported.includes(suffix)) {
        alert(`${file.name} 暂不支持，请转成 txt/md/json/csv 后导入。`);
        continue;
      }
      const content = await file.text();
      docs.push({ name: file.name, content, source_type: "upload" });
    }
    setFiles(docs);
  }

  async function askLibrary(libraryId, questionText = question) {
    const q = questionText.trim();
    if (!q) return null;
    setMessages(prev => [...prev, { role: "user", title: "用户提问", text: q, meta: libraryId }]);
    setMessages(prev => [...prev, {
      role: "assistant",
      title: "智能体开始处理",
      text: "我正在读取当前独立库，检索证据，并调用 Hermes 编译 LLM Wiki。右侧会实时显示后端事件。",
      meta: "实时事件来自 events.jsonl",
    }]);
    let timer = null;
    const pollEvents = async () => {
      try {
        const detail = await contestApi(`/api/memory/libraries/${encodeURIComponent(libraryId)}`);
        if (detail?.events) setLiveEvents(detail.events);
      } catch (err) {
        // Keep the main answer request authoritative; transient polling errors stay quiet.
      }
    };
    await pollEvents();
    timer = setInterval(pollEvents, 1000);
    try {
      const payload = await contestApi(`/api/memory/libraries/${encodeURIComponent(libraryId)}/ask`, {
        method: "POST",
        body: JSON.stringify({ question: q, use_llm: true }),
      });
      setAnswer(payload);
      setLiveEvents(payload.events || []);
      setMessages(prev => [...prev, {
        role: "assistant",
        title: strategyDisplayName(payload.strategy),
        text: payload.answer,
        meta: `证据 ${payload.evidence?.length || 0} 条 · 隔离${payload.isolation?.passed ? "通过" : "待检查"}`,
      }]);
      return payload;
    } finally {
      if (timer) clearInterval(timer);
      await pollEvents();
    }
  }

  async function ingest() {
    const documents = [];
    if (paste.trim()) documents.push({ name: "pasted-note.txt", content: paste, source_type: "paste" });
    documents.push(...files);
    if (!documents.length) {
      alert("请先粘贴文本或上传 txt/md/json/csv 文件。");
      return;
    }
    setBusy("pipeline");
    setFlowError("");
    setAnswer(null);
    try {
      const payload = await contestApi("/api/memory/dynamic/ingest", {
        method: "POST",
        body: JSON.stringify({ title, documents }),
      });
      setLibrary(payload);
      setLiveEvents(payload.events || []);
      setMessages(prev => [...prev, {
        role: "assistant",
        title: "独立记忆库已建立",
        text: `已写入 ${payload.library.chunk_count || 0} 个切块，并完成来源哈希与隔离审计。接下来将基于这个库回答问题。`,
        meta: payload.library.library_id,
      }]);
      if (question.trim()) {
        await askLibrary(payload.library.library_id, question);
      }
    } catch (err) {
      setFlowError(String(err.message || err));
    } finally {
      setBusy("");
    }
  }

  async function ask() {
    if (!library?.library?.library_id || !question.trim()) return;
    setBusy("ask");
    setFlowError("");
    try {
      await askLibrary(library.library.library_id);
    } catch (err) {
      setFlowError(String(err.message || err));
    } finally {
      setBusy("");
    }
  }

  const events = liveEvents.length ? liveEvents : (answer?.events || library?.events || []);
  const pipeline = [
    ["接收数据", "dynamic_ingest_received"],
    ["写入来源", "sources_written"],
    ["生成哈希", "source_hashes_created"],
    ["切块建索引", "chunks_indexed"],
    ["检索证据", "evidence_retrieved"],
    ["编译 Wiki", "llm_wiki_pages_written"],
    ["生成答案", "answer_generated"],
    ["隔离审计", "question_answered"],
  ];
  const eventNames = new Set(events.map(ev => ev.event));
  const evidenceCount = answer?.evidence?.length || 0;
  const wikiPages = answer?.llm_wiki?.pages || [];
  const agentStatus = busy
    ? "智能体正在调用后端流水线"
    : answer
      ? answer.strategy === "hermes_llm_wiki_memory_agent"
        ? `Hermes LLM Wiki 已完成：检索 ${evidenceCount} 条证据，写入 ${(answer.llm_wiki?.pages || []).length} 个 Wiki 页面`
        : answer.strategy === "hermes_llm_wiki_not_configured"
          ? "Hermes LLM Wiki 未启用：当前服务没有模型 key"
          : `智能体已完成：检索 ${evidenceCount} 条证据，${answer.isolation?.passed ? "隔离审计通过" : "隔离待检查"}`
      : library
        ? "动态库已建立，可以继续向当前独立库提问"
        : "等待导入数据";
  const latestEvents = events.slice(-6).reverse();
  const activeLibraryId = library?.library?.library_id || "";
  const currentEvent = events[events.length - 1];

  return (
    <div className="page agent-page">
      <PageHead
        kicker="现场演示 · Hermes LLM Wiki"
        title="智能体对话"
        sub="像真实用户一样导入一批新记忆，然后直接提问；右侧同步展示建库、Wiki、证据和隔离审计。"
        actions={<><button className="btn sm" onClick={fillSample}>填入测试样例</button><button className="btn sm" onClick={resetSession}>清空会话</button></>}
      />

      <div className="agent-console">
        <aside className="memory-import-panel">
          <div className="panel-title">
            <b>导入记忆</b>
            <span>粘贴或上传文本</span>
          </div>
          <div className="col">
            <label className="field-label">批次标题</label>
            <input className="product-textarea single-line" value={title} onChange={e => setTitle(e.target.value)} />
            <label className="field-label">粘贴文本</label>
            <textarea className="product-textarea import-text" value={paste} onChange={e => setPaste(e.target.value)} placeholder="粘贴会议记录、更新通知、决策说明等文本。" />
            <label className="file-drop">
              <input type="file" multiple accept=".txt,.md,.json,.csv" onChange={readFiles} />
              <span>上传 txt / md / json / csv</span>
              <b>{files.length ? `${files.length} 个文件已读取` : "选择文件"}</b>
            </label>
            <button className="tb-run-btn wide" onClick={ingest} disabled={!!busy}>{busy === "pipeline" ? "智能体运行中..." : "导入并自动提问"}</button>
            {flowError && <Callout kind="error" icon="!">{flowError}</Callout>}
          </div>
        </aside>

        <main className="chat-card">
          <div className="chat-head">
            <div>
              <b>用户对话</b>
              <span>{activeLibraryId || "尚未建立独立库"}</span>
            </div>
            <Badge kind={busy ? "warn" : answer ? "green" : "blue"}>{busy ? "运行中" : answer ? "已完成" : "待导入"}</Badge>
          </div>
          <div className={`live-run-strip ${busy ? "active" : answer ? "done" : ""}`}>
            <span></span>
            <b>{busy ? "后端正在运行" : answer ? "运行完成" : "等待用户导入"}</b>
            <em>{currentEvent ? eventDisplayName(currentEvent.event) : "导入后会实时显示建库、检索、Wiki 和作答事件"}</em>
          </div>
          <div className="chat-stream">
            {messages.map((msg, index) => (
              <div className={`chat-message ${msg.role}`} key={`${msg.role}-${index}`}>
                <div className="chat-bubble">
                  <span>{msg.title}</span>
                  <p>{msg.text}</p>
                  {msg.meta && <small>{msg.meta}</small>}
                </div>
              </div>
            ))}
            {busy && <div className="chat-message assistant"><div className="chat-bubble working"><span>智能体正在工作</span><p>正在读取独立库、编译 Wiki、检索证据并生成回答。</p></div></div>}
          </div>
          <div className="chat-composer">
            <textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder="向当前独立记忆库提问，例如：最终房间是什么？" />
            <button className="tb-run-btn" onClick={ask} disabled={!library || !!busy}>{busy === "ask" ? "作答中" : "发送"}</button>
          </div>
        </main>

        <aside className="agent-inspector">
          <div className={`agent-status ${busy ? "running" : answer ? "done" : ""}`}>
            <span className="agent-dot"></span>
            <div>
              <b>{agentStatus}</b>
              <p>{activeLibraryId || "导入后这里会显示当前独立库编号"}</p>
            </div>
          </div>

          <div className="inspector-block">
            <div className="inspector-title">处理流水线</div>
            <div className="pipeline vertical">
              {pipeline.map(([step, ev], index) => (
                <div className={`pipeline-step ${eventNames.has(ev) ? "done" : busy && index === 0 ? "current" : ""}`} key={step}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <b>{step}</b>
                </div>
              ))}
            </div>
          </div>

          <div className="inspector-block">
            <div className="inspector-title">证据与 Wiki</div>
            <div className="inspector-badges">
              <Badge kind={answer?.isolation?.passed ? "green" : "blue"}>隔离 {answer ? (answer.isolation?.passed ? "通过" : "待检查") : "待运行"}</Badge>
              <Badge kind={answer?.strategy === "hermes_llm_wiki_memory_agent" ? "green" : "blue"}>{answer ? strategyDisplayName(answer.strategy).split("（")[0] : "Hermes LLM Wiki"}</Badge>
              <Badge>证据 {evidenceCount} 条</Badge>
              {wikiPages.length > 0 && <Badge kind="violet">Wiki {wikiPages.length} 页</Badge>}
            </div>
            {wikiPages.length > 0 && <div className="wiki-pages">{wikiPages.map(page => <span key={page}>{page}</span>)}</div>}
            <div className="product-evidence-list compact">
              {(answer?.evidence || []).slice(0, 3).map(ev => <div className="trace-evidence" key={`${ev.chunk_id}-${ev.source_path}`}><b>{ev.chunk_id}</b><span>{ev.source_path}</span><p>{ev.text}</p></div>)}
              {!answer && <div className="small-muted">智能体作答后这里会展示真实证据，不展示伪造答案。</div>}
            </div>
          </div>

          <div className="inspector-block events">
            <div className="inspector-title">事件日志</div>
            {latestEvents.length ? latestEvents.map((ev, idx) => <EventLine event={ev} key={`${ev.event}-${idx}`} />) : <div className="small-muted">运行后显示 events.jsonl 中的后端事件。</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}

function eventDisplayName(name) {
  return {
    dynamic_ingest_received: "收到导入数据",
    sources_written: "写入原始来源",
    source_hashes_created: "生成来源哈希",
    chunks_indexed: "完成切块建索引",
    retrieval_started: "开始检索",
    evidence_retrieved: "取回证据",
    llm_wiki_compile_started: "Hermes 编译 Wiki",
    llm_wiki_pages_written: "写入 Wiki 页面",
    llm_wiki_fallback_used: "启用超时兜底",
    answer_generated: "生成答案",
    question_answered: "完成问答",
  }[name] || name;
}

function EventLine({ event }) {
  const payload = event.payload || {};
  const detail = payload.evidence_count != null
    ? `证据 ${payload.evidence_count} 条`
    : payload.chunk_count != null
      ? `切块 ${payload.chunk_count} 个`
      : Array.isArray(payload.pages)
        ? `Wiki ${payload.pages.length} 页`
      : payload.documents != null
        ? `文档 ${payload.documents} 个`
        : payload.strategy || "";
  return (
    <div className="event-line">
      <span>{eventDisplayName(event.event)}</span>
      <b>{detail}</b>
    </div>
  );
}

function ScoreStandardBlock({ item = {} }) {
  return (
    <>
      <div><Badge kind="blue">评分标准</Badge><p>{localizeEvidenceText(item.standard || "读取评分表与基准评测结果。")}</p></div>
      <div><Badge kind="green">系统实现</Badge><p>{localizeEvidenceText(item.implementation || "真实后端生成、评分和审计。")}</p></div>
      <div><Badge kind="violet">运行证据</Badge><p>{localizeEvidenceText(item.evidence || "outputs 目录 / debug traces / summary.json")}</p></div>
    </>
  );
}

function TraceEvidenceCard({ trace }) {
  const ev = (trace.evidence || [])[0] || {};
  return (
    <div className="trace-card">
      <div style={{display:"flex",justifyContent:"space-between",gap:10}}>
        <Badge kind="blue">{trace.qa_pair_id}</Badge>
        <span className="mono">置信度 {Math.round((trace.confidence || 0) * 100)}%</span>
      </div>
      <h3>{trace.answer}</h3>
      <div className="mono small-muted">策略：{strategyDisplayName(trace.strategy)}</div>
      {ev.chunk_id && <div className="trace-evidence"><b>{ev.chunk_id}</b><span>{ev.source_path}</span><p>{ev.text}</p></div>}
    </div>
  );
}

function ArtifactLine({ name, path, state }) {
  return (
    <div className="artifact-line">
      <Badge kind={state === "pass" ? "green" : "warn"}>{statusLabel(state)}</Badge>
      <div><b>{name}</b><div className="mono">{path}</div></div>
    </div>
  );
}

Object.assign(window, {
  PageUserEntry,
  PageFullRunDemo,
  PageUserAudit,
  PageEvalAudit,
  PageScoreOverview,
  PageContestBenchmark,
  PageIsolatedLibraries,
  PageDynamicMemoryDemo,
});
