// Main app — separated user mode and evaluation mode with hash routing.

const ROUTES = {
  "entry": PageUserEntry,
  "demo/full-run": PageFullRunDemo,
  "user/chat": PageDynamicMemoryDemo,
  "user/import": PageDynamicMemoryDemo,
  "user/audit": PageUserAudit,
  "eval/overview": PageScoreOverview,
  "eval/benchmark": PageContestBenchmark,
  "eval/audit": PageEvalAudit,
};

const DEFAULT_CONTEST_JUDGE_MODE = "llm";

function normalizeRoute(raw) {
  const route = String(raw || "").replace(/^#\/?/, "").replace(/^\/+/, "");
  if (!route) return "entry";
  if (ROUTES[route]) return route;
  if (route === "dashboard") return "eval/overview";
  if (route === "dynamic") return "user/chat";
  if (route === "benchmark") return "eval/benchmark";
  return "entry";
}

function readRoute() {
  return normalizeRoute(window.location.hash);
}

function App() {
  const [route, setRoute] = React.useState(readRoute);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [scoreRun, setScoreRun] = React.useState({ busy: false, message: "", error: "", log: "" });

  React.useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = "#/entry";
      return;
    }
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function navigate(next) {
    const normalized = normalizeRoute(next);
    if (`#/${normalized}` === window.location.hash) {
      setRoute(normalized);
    } else {
      window.location.hash = `#/${normalized}`;
    }
    window.scrollTo(0, 0);
  }

  async function runContestAction(kind = "score", judgeMode = DEFAULT_CONTEST_JUDGE_MODE) {
    const started = Date.now();
    const isScore = kind === "score";
    const useLlmJudge = judgeMode === "llm";
    setScoreRun({
      busy: true,
      judgeMode,
      message: isScore
        ? useLlmJudge
          ? "正在调用官方 Benchmark 评分脚本，并启用官方 LLM Judge..."
          : "正在调用官方 Benchmark 评分脚本（规则评分对照）..."
        : "正在生成提交文件...",
      error: "",
      log: "",
    });
    try {
      const res = await contestApi(isScore ? "/api/contest/score" : "/api/contest/generate", {
        method: "POST",
        body: JSON.stringify({ mode: "hermes", isolation: "question", llm_judge: useLlmJudge }),
      });
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const summary = res.summary || res.overview?.scoring || {};
      const scoreText = summary.official_score != null ? `得分 ${summary.official_score}` : `${res.generated || 0} 条结果`;
      const message = isScore
        ? `${useLlmJudge ? "官方 Benchmark + 官方 LLM Judge 完成" : "官方 Benchmark 规则评分完成"}，用时 ${seconds}s，${scoreText}，missing=${summary.missing_queries ?? 0}，validation=${summary.validation_issue_count ?? 0}`
        : `提交文件生成完成，用时 ${seconds}s，生成 ${res.generated || 0} 条答案`;
      if (res.overview?.scoring && window.MAS_DATA?.metrics) {
        const live = res.overview.scoring;
        window.MAS_DATA.metrics.officialScore = live.official_score ?? window.MAS_DATA.metrics.officialScore;
        window.MAS_DATA.metrics.answered = live.answered_queries ?? window.MAS_DATA.metrics.answered;
        window.MAS_DATA.metrics.total = live.total_queries ?? window.MAS_DATA.metrics.total;
        window.MAS_DATA.metrics.validation = live.validation_issue_count === 0 ? "PASS" : "CHECK";
      }
      setScoreRun({ busy: false, judgeMode, message, error: "", log: res.stdout || JSON.stringify(res, null, 2) });
      setRefreshKey(v => v + 1);
      return res;
    } catch (err) {
      const error = String(err.message || err);
      setScoreRun({ busy: false, judgeMode, message: "", error, log: error });
      throw err;
    }
  }

  const Page = ROUTES[route] || PageUserEntry;

  if (route === "entry") {
    return <Page navigate={navigate} />;
  }

  if (route.startsWith("user/")) {
    return (
      <div className="user-mode-shell">
        <UserHeader current={route} onNavigate={navigate} />
        <Page navigate={navigate} refreshKey={refreshKey} />
      </div>
    );
  }

  if (route.startsWith("demo/")) {
    return (
      <div className="user-mode-shell">
        <UserHeader current={route} onNavigate={navigate} />
        <Page navigate={navigate} refreshKey={refreshKey} />
      </div>
    );
  }

  return (
    <div className="app">
      <EvalSidebar current={route} onNavigate={navigate} />
      <div style={{minWidth: 0}}>
        <EvalTopbar current={route} onRunScore={() => runContestAction("score", DEFAULT_CONTEST_JUDGE_MODE)} scoreRun={scoreRun} />
        <ScoreRunNotice scoreRun={scoreRun} />
        <Page
          navigate={navigate}
          refreshKey={refreshKey}
          runContestAction={runContestAction}
          scoreRun={scoreRun}
        />
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
