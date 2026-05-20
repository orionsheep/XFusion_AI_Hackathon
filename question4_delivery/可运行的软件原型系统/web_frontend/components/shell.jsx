// Shell components for separated user mode and evaluation mode.

const USER_NAV = [
  { id: "demo/full-run", name: "完整验收" },
  { id: "user/chat", name: "对话" },
  { id: "user/import", name: "记忆导入" },
  { id: "user/audit", name: "证据与审计" },
];

const EVAL_NAV = [
  { id: "eval/overview", no: "01", name: "评分总览", badge: "验收" },
  { id: "eval/benchmark", no: "02", name: "Benchmark 运行", badge: "运行" },
  { id: "eval/audit", no: "03", name: "提交审计" },
];

const PAGE_TITLES = [...USER_NAV, ...EVAL_NAV].reduce((m, it) => {
  m[it.id] = { no: it.no || "", name: it.name };
  return m;
}, { entry: { no: "", name: "首页" } });

function displayDatasetName(value) {
  return String(value || "样例集").replace(/^sample\b/i, "样例集");
}

function displayValidationStatus(value) {
  if (value === "PASS") return "通过";
  if (value === "CHECK") return "待检查";
  return value;
}

function UserHeader({ current, onNavigate }) {
  return (
    <header className="user-mode-header">
      <button className="user-mode-brand" onClick={() => onNavigate("entry")}>
        <div className="sb-logo">4</div>
        <div>
          <b>记忆智能体</b>
          <span>用户模式</span>
        </div>
      </button>
      <nav className="user-mode-nav">
        {USER_NAV.map(item => (
          <button
            key={item.id}
            className={current === item.id || (item.id === "user/import" && current === "user/chat") ? "active" : ""}
            onClick={() => onNavigate(item.id === "user/import" ? "user/chat" : item.id)}
          >
            {item.name}
          </button>
        ))}
      </nav>
      <button className="btn" onClick={() => onNavigate("entry")}>返回首页</button>
    </header>
  );
}

function EvalSidebar({ current, onNavigate }) {
  const meta = window.MAS_DATA.meta;
  return (
    <aside className="sidebar">
      <div className="sb-brand" onClick={() => onNavigate("entry")}>
        <div className="sb-brand-row">
          <div className="sb-logo">4</div>
          <div>
            <div className="sb-brand-name">赛题4 验收台</div>
            <div className="sb-brand-sub">测评模式</div>
          </div>
        </div>
        <div className="sb-home-link">返回首页</div>
      </div>
      <div className="sb-section">
        <div className="sb-section-label">测评验收</div>
        {EVAL_NAV.map(it => (
          <div
            key={it.id}
            className={`sb-item ${current === it.id ? "active" : ""}`}
            onClick={() => onNavigate(it.id)}
          >
            <span className="sb-item-num">{it.no}</span>
            <span>{it.name}</span>
            {it.badge && <span className={`sb-item-badge ${it.badge === "运行" ? "" : "green"}`}>{it.badge}</span>}
          </div>
        ))}
      </div>
      <div className="sb-footer">
        <div className="sb-footer-row"><span>数据集</span><span style={{color:"#34D399"}}>{displayDatasetName(meta.datasetShort)}</span></div>
        <div className="sb-footer-row"><span>模型</span><span>{meta.model.split("-")[0]}</span></div>
        <div className="sb-footer-row"><span>状态</span><span style={{color:"#34D399"}}>● 可验收</span></div>
      </div>
    </aside>
  );
}

function EvalTopbar({ current, onRunScore, scoreRun }) {
  const t = PAGE_TITLES[current] || { no: "00", name: "" };
  const m = window.MAS_DATA.meta;
  const mt = window.MAS_DATA.metrics;
  const busy = scoreRun?.busy;
  return (
    <header className="topbar">
      <div className="tb-crumb">
        <span className="tb-crumb-no">测评环节 {t.no}</span>
        <span className="tb-crumb-title">{t.name}</span>
      </div>
      <div className="tb-status-group">
        <span className="tb-pill"><span className={`dot ${busy ? "warn" : ""}`}></span>数据集 <b>{displayDatasetName(m.datasetShort)}</b></span>
        <span className="tb-pill">模型 <b>{m.model}</b></span>
        <span className="tb-pill">得分 <b style={{color:"#10B981"}}>{mt.officialScore}</b></span>
        <span className="tb-pill">已作答 <b>{mt.answered}/{mt.total}</b></span>
        <span className="tb-pill">校验 <b>{displayValidationStatus(mt.validation)}</b></span>
        <span className="tb-divider"></span>
        <button className="tb-run-btn" onClick={onRunScore} disabled={busy}>
          <span className="play"></span>{busy ? "官方评分中..." : "运行官方评分"}
        </button>
      </div>
    </header>
  );
}

function ScoreRunNotice({ scoreRun }) {
  if (!scoreRun?.busy && !scoreRun?.message && !scoreRun?.error) return null;
  return (
    <div className={`score-run-notice ${scoreRun.error ? "error" : scoreRun.busy ? "busy" : "done"}`}>
      <span></span>
      <b>{scoreRun.busy ? "正在调用官方 Benchmark + 官方 LLM Judge" : scoreRun.error ? "评分失败" : "评分完成"}</b>
      <em>{scoreRun.error || scoreRun.message}</em>
    </div>
  );
}

window.UserHeader = UserHeader;
window.EvalSidebar = EvalSidebar;
window.EvalTopbar = EvalTopbar;
window.ScoreRunNotice = ScoreRunNotice;
window.USER_NAV = USER_NAV;
window.EVAL_NAV = EVAL_NAV;
window.PAGE_TITLES = PAGE_TITLES;
