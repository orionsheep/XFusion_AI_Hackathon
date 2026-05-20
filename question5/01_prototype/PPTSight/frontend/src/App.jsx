import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  Database,
  Download,
  FileQuestion,
  FileJson,
  FileSearch,
  Globe2,
  LayoutDashboard,
  Moon,
  PlayCircle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "./api";
import "./styles.css";

const i18n = {
  zh: {
    app: "PPTSight",
    subtitle: "PPT / PDF 结构化检索与问答控制台",
    nav: ["总览", "文档", "检索问答", "Benchmark", "设置"],
    loadSample: "加载样例集",
    upload: "上传文档",
    search: "检索",
    ask: "问答",
    run: "运行样例 Benchmark",
    uploadQuestionSet: "上传测试集 JSON",
    generateJson: "生成提交 JSON",
    downloadJson: "下载 JSON",
    questionSetReady: "测试集已载入",
    questionSetMissing: "请先上传 question_set.json",
    invalidQuestionSet: "JSON 格式不正确，需包含 tasks 数组。",
    benchmarkProgressRunning: "正在生成提交 JSON",
    benchmarkProgressQueued: "等待生成",
    benchmarkProgressDone: "生成完成",
    benchmarkProgressFailed: "生成失败",
    delete: "删除",
    ready: "系统就绪",
    offline: "后端未连接",
    docs: "文档",
    pages: "页面",
    readyDocs: "可用文档",
    failed: "失败",
    file: "文件",
    type: "类型",
    status: "状态",
    indexed: "已索引",
    questionPlaceholder: "输入问题，例如：FusionDirector的故障诊断准确率是多少？",
    searchPlaceholder: "输入关键词、指标、年份、产品型号",
    answer: "答案",
    evidence: "证据来源",
    studyPack: "研读包",
    coverage: "索引覆盖",
    coverageUnits: { pages: "页", chunks: "片段", facts: "事实" },
    suggestedQuestions: "建议问题",
    deterministicMode: "规则评测模式",
    optionalLlmMode: "LLM 综合模式",
    benchmarkLlmCount: "模型候选题",
    benchmarkHybridMode: "智能混合模式",
    benchmarkHybridDetail: "单一智能混合管线：高置信单选题跳过 LLM，短答、判断、多选和疑难题调用模型；单题 8 秒未返回会自动回退规则答案。",
    llmAnswer: "LLM 智能回答",
    model: "模型",
    endpoint: "API 端点",
    credential: "服务端密钥",
    credentialReady: "已配置",
    credentialMissing: "未配置",
    useLlm: "启用 LLM",
    answerMode: "回答模式",
    llmChain: "模型链路",
    fallback: "模型失败，已回退规则答案",
    confidence: "置信度",
    latency: "耗时",
    evidenceCount: "条证据",
    optionsPlaceholder: '选项，例如：["A 选项", "B 选项"]',
    questionTypes: {
      short_answer: "简答题",
      single_choice: "单选题",
      multiple_choice: "多选题",
      true_false: "判断题",
      open_ended: "开放题",
    },
    sourceTypes: {
      page: "页面",
      chunk: "片段",
      fact: "事实",
    },
    llmStatuses: {
      disabled: "未启用",
      missing_api_key: "密钥未配置",
      skipped_no_evidence: "无证据未调用",
      skipped_confident: "高置信跳过",
      called: "已调用模型",
      fallback: "模型失败回退",
    },
    documents: "文档管理",
    benchmark: "评测输出",
    language: "中文",
    theme: "主题",
    emptyDocs: "还没有文档，先加载样例集或上传 PDF/PPTX。",
    noEvidence: "暂无证据，先执行一次检索或问答。",
    noQuestions: "加载文档后会生成建议问题。",
  },
  en: {
    app: "PPTSight",
    subtitle: "Structured retrieval and QA console for PPT / PDF documents",
    nav: ["Overview", "Documents", "Search QA", "Benchmark", "Settings"],
    loadSample: "Load Sample Set",
    upload: "Upload Document",
    search: "Search",
    ask: "Ask",
    run: "Run Sample Benchmark",
    uploadQuestionSet: "Upload Question JSON",
    generateJson: "Generate Submission JSON",
    downloadJson: "Download JSON",
    questionSetReady: "Question set loaded",
    questionSetMissing: "Upload question_set.json first.",
    invalidQuestionSet: "Invalid JSON. It must contain a tasks array.",
    benchmarkProgressRunning: "Generating submission JSON",
    benchmarkProgressQueued: "Queued",
    benchmarkProgressDone: "Generation complete",
    benchmarkProgressFailed: "Generation failed",
    delete: "Delete",
    ready: "System Ready",
    offline: "Backend Offline",
    docs: "Documents",
    pages: "Pages",
    readyDocs: "Ready Docs",
    failed: "Failed",
    file: "File",
    type: "Type",
    status: "Status",
    indexed: "Indexed",
    questionPlaceholder: "Ask, e.g. What is FusionDirector's diagnosis accuracy?",
    searchPlaceholder: "Search metrics, years, products, claims",
    answer: "Answer",
    evidence: "Evidence",
    studyPack: "Study Pack",
    coverage: "Index Coverage",
    coverageUnits: { pages: "pages", chunks: "chunks", facts: "facts" },
    suggestedQuestions: "Suggested Questions",
    deterministicMode: "Deterministic benchmark mode",
    optionalLlmMode: "LLM synthesis mode",
    benchmarkLlmCount: "Model candidates",
    benchmarkHybridMode: "Smart hybrid mode",
    benchmarkHybridDetail: "One smart hybrid pipeline: confident single-choice tasks skip LLM; short-answer, true/false, multiple-choice, and uncertain tasks call the model; slow calls fall back after 8 seconds.",
    llmAnswer: "LLM Answer",
    model: "Model",
    endpoint: "API Endpoint",
    credential: "Server Credential",
    credentialReady: "Configured",
    credentialMissing: "Not Configured",
    useLlm: "Use LLM",
    answerMode: "Answer Mode",
    llmChain: "LLM Chain",
    fallback: "Model failed; deterministic fallback used",
    confidence: "Confidence",
    latency: "Latency",
    evidenceCount: "evidence",
    optionsPlaceholder: 'Options, e.g. ["A option", "B option"]',
    questionTypes: {
      short_answer: "Short answer",
      single_choice: "Single choice",
      multiple_choice: "Multiple choice",
      true_false: "True / false",
      open_ended: "Open ended",
    },
    sourceTypes: {
      page: "Page",
      chunk: "Chunk",
      fact: "Fact",
    },
    llmStatuses: {
      disabled: "Disabled",
      missing_api_key: "Missing API key",
      skipped_no_evidence: "Skipped: no evidence",
      skipped_confident: "Skipped: confident",
      called: "Model called",
      fallback: "Fallback used",
    },
    documents: "Document Library",
    benchmark: "Benchmark Output",
    language: "English",
    theme: "Theme",
    emptyDocs: "No documents yet. Load the sample set or upload PDF/PPTX.",
    noEvidence: "No evidence yet. Run a search or ask a question.",
    noQuestions: "Suggested questions appear after documents are indexed.",
  },
};

const tabs = [
  { id: "overview", icon: LayoutDashboard },
  { id: "documents", icon: Database },
  { id: "qa", icon: FileSearch },
  { id: "benchmark", icon: BarChart3 },
  { id: "settings", icon: Settings },
];

const questionTypeOptions = ["short_answer", "single_choice", "multiple_choice", "true_false", "open_ended"];

const defaultDashboard = {
  documentsTotal: 0,
  documentsReady: 0,
  pagesIndexed: 0,
  failedDocuments: 0,
};

function normalizeBenchmarkSubmission(result) {
  return {
    ...(result || {}),
    tasks: (result?.tasks || []).map((task) => ({
      ...task,
      answer: task.answer ?? task.modelAnswer,
    })),
  };
}

function shouldUseSmartHybridLlm(questionType) {
  return questionType !== "open_ended";
}

export default function App() {
  const [locale, setLocale] = useState(() => localStorage.getItem("locale") || "zh");
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "light");
  const [activeTab, setActiveTab] = useState("overview");
  const [dashboard, setDashboard] = useState(defaultDashboard);
  const [documents, setDocuments] = useState([]);
  const [searchQuery, setSearchQuery] = useState("FusionDirector的故障诊断准确率是多少？");
  const [question, setQuestion] = useState("FusionDirector的故障诊断准确率是多少？");
  const [questionType, setQuestionType] = useState("short_answer");
  const [options, setOptions] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [answer, setAnswer] = useState(null);
  const [benchmark, setBenchmark] = useState(null);
  const [benchmarkPayload, setBenchmarkPayload] = useState(null);
  const [benchmarkFileName, setBenchmarkFileName] = useState("");
  const [benchmarkProgress, setBenchmarkProgress] = useState(null);
  const [benchmarkJobId, setBenchmarkJobId] = useState("");
  const [insight, setInsight] = useState(null);
  const [modelCatalog, setModelCatalog] = useState({ models: [] });
  const [useLlm, setUseLlm] = useState(() => localStorage.getItem("useLlm") === "true");
  const [llmBaseUrl, setLlmBaseUrl] = useState(() => localStorage.getItem("llmBaseUrl") || "http://218.28.9.108:50053/v1");
  const [llmModel, setLlmModel] = useState(() => localStorage.getItem("llmModel") || "xfusion/DeepSeek-V4-Flash");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef(null);
  const benchmarkInputRef = useRef(null);

  const t = i18n[locale];
  const navLabels = useMemo(() => Object.fromEntries(tabs.map((tab, index) => [tab.id, t.nav[index]])), [t]);

  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      return undefined;
    }

    let frame = 0;
    const setPointerField = (clientX, clientY, glow = 0.16) => {
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      const xRatio = clientX / width - 0.5;
      const yRatio = clientY / height - 0.5;

      root.style.setProperty("--pointer-x", `${clientX}px`);
      root.style.setProperty("--pointer-y", `${clientY}px`);
      root.style.setProperty("--particle-warm-x", `${(xRatio * 28).toFixed(2)}px`);
      root.style.setProperty("--particle-warm-y", `${(yRatio * 20).toFixed(2)}px`);
      root.style.setProperty("--particle-cool-x", `${(-xRatio * 24).toFixed(2)}px`);
      root.style.setProperty("--particle-cool-y", `${(-yRatio * 18).toFixed(2)}px`);
      root.style.setProperty("--particle-glow", String(glow));
    };

    const schedulePointerField = (clientX, clientY, glow) => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setPointerField(clientX, clientY, glow));
    };

    const handlePointerMove = (event) => {
      schedulePointerField(event.clientX, event.clientY, 0.18);
    };
    const resetPointerField = () => {
      schedulePointerField(window.innerWidth * 0.5, window.innerHeight * 0.42, 0.04);
    };

    resetPointerField();
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", resetPointerField);
    window.addEventListener("blur", resetPointerField);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", resetPointerField);
      window.removeEventListener("blur", resetPointerField);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("locale", locale);
  }, [locale]);

  useEffect(() => {
    refresh();
    loadModels();
  }, []);

  useEffect(() => {
    localStorage.setItem("useLlm", String(useLlm));
  }, [useLlm]);

  useEffect(() => {
    localStorage.setItem("llmBaseUrl", llmBaseUrl);
  }, [llmBaseUrl]);

  useEffect(() => {
    localStorage.setItem("llmModel", llmModel);
  }, [llmModel]);

  async function refresh() {
    try {
      const [nextDashboard, nextDocuments] = await Promise.all([api.dashboard(), api.documents()]);
      setDashboard(nextDashboard);
      setDocuments(nextDocuments);
      try {
        const nextInsight = await api.insights();
        setInsight(nextInsight);
      } catch {
        setInsight(null);
      }
      setNotice(t.ready);
    } catch (error) {
      setNotice(t.offline);
    }
  }

  async function loadModels() {
    try {
      const catalog = await api.models();
      setModelCatalog(catalog);
      setLlmBaseUrl((current) => current || catalog.baseUrl || "http://218.28.9.108:50053/v1");
      setLlmModel((current) => current || catalog.defaultModel || "xfusion/DeepSeek-V4-Flash");
      if (localStorage.getItem("useLlm") === null && catalog.apiKeyConfigured) {
        setUseLlm(true);
      }
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function runAction(name, action) {
    setBusy(name);
    setNotice("");
    try {
      const result = await action();
      await refresh();
      return result;
    } catch (error) {
      setNotice(error.message);
      return null;
    } finally {
      setBusy("");
    }
  }

  async function handleLoadSample() {
    await runAction("sample", async () => {
      const result = await api.loadSample(6);
      setNotice(`${t.loadSample}: ${result.documentsLoaded} docs / ${result.pagesIndexed} pages`);
      return result;
    });
  }

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    await runAction("upload", async () => {
      const result = await api.uploadDocument(file);
      setNotice(`${t.upload}: ${result.filename}`);
      return result;
    });
    event.target.value = "";
  }

  async function handleDelete(id) {
    await runAction(`delete-${id}`, () => api.deleteDocument(id));
  }

  async function handleSearch() {
    const result = await runAction("search", () => api.search(searchQuery, 6));
    if (result) {
      setSearchResults(result.results || []);
      setActiveTab("qa");
    }
  }

  async function handleAsk() {
    const task = {
      id: Date.now(),
      questionType,
      question,
      options,
      llm: {
        enabled: useLlm,
        baseUrl: llmBaseUrl,
        model: llmModel,
        stream: false,
        topK: 8,
      },
    };
    const result = await runAction("ask", () => api.ask(task));
    if (result) {
      setAnswer(result);
      setSearchResults(result.evidence?.map((item, index) => ({ ...item, title: item.docId, score: 1 - index * 0.08 })) || []);
      setActiveTab("qa");
    }
  }

  async function handleBenchmark() {
    const result = await runAction("benchmark", () => api.runSampleBenchmark(30, useLlm));
    if (result) {
      setBenchmark(result);
      setActiveTab("benchmark");
    }
  }

  async function handleBenchmarkFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      if (!payload || !Array.isArray(payload.tasks)) {
        throw new Error(t.invalidQuestionSet);
      }
      setBenchmarkPayload(payload);
      setBenchmarkFileName(file.name);
      setBenchmark(null);
      setBenchmarkProgress(null);
      setBenchmarkJobId("");
      setNotice(`${t.questionSetReady}: ${file.name} / ${payload.tasks.length} tasks`);
    } catch (error) {
      setBenchmarkPayload(null);
      setBenchmarkFileName("");
      setBenchmarkProgress(null);
      setBenchmarkJobId("");
      setNotice(error.message || t.invalidQuestionSet);
    } finally {
      event.target.value = "";
    }
  }

  function benchmarkPayloadForRun() {
    if (!benchmarkPayload) return null;
    const payload = JSON.parse(JSON.stringify(benchmarkPayload));
    payload.tasks = payload.tasks.map((task) => {
      const useTaskLlm = shouldUseSmartHybridLlm(task.questionType);
      if (!useTaskLlm) {
        const { llm, ...rest } = task;
        return rest;
      }
      return {
        ...task,
        llm: {
          enabled: true,
          baseUrl: llmBaseUrl,
          model: llmModel,
          stream: false,
          topK: 8,
          maxEvidenceChars: 700,
          timeoutSeconds: 8,
          maxRetries: 0,
          retryBaseSeconds: 0,
          smartRouting: true,
        },
      };
    });
    return payload;
  }

  async function handleFillBenchmarkJson() {
    const payload = benchmarkPayloadForRun();
    if (!payload) {
      setNotice(t.questionSetMissing);
      return;
    }
    setBusy("benchmark-json");
    setNotice("");
    setBenchmark(null);
    setBenchmarkProgress({
      status: "queued",
      done: 0,
      total: payload.tasks.length,
      percent: payload.tasks.length ? 0 : 100,
    });
    try {
      const { jobId } = await api.startBenchmarkJob(payload);
      setBenchmarkJobId(jobId);
      let job = null;
      while (true) {
        job = await api.benchmarkJob(jobId);
        setBenchmarkProgress(job);
        if (job.status === "completed" || job.status === "failed") {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
      }
      if (job.status === "failed") {
        throw new Error(job.error || t.benchmarkProgressFailed);
      }
      const submission = normalizeBenchmarkSubmission(job.result);
      const success = submission.tasks.filter((task) => task.status === "success").length;
      setBenchmark({
        tasksTotal: submission.tasks.length,
        success,
        outputPath: locale === "zh" ? "浏览器下载文件" : "Browser download",
        submission,
        sourceFile: benchmarkFileName,
      });
      setNotice(`${t.generateJson}: ${success}/${submission.tasks.length}`);
      setActiveTab("benchmark");
    } catch (error) {
      setNotice(error.message);
      setBenchmarkProgress((current) => (current ? { ...current, status: "failed", error: error.message } : null));
    } finally {
      setBusy("");
    }
  }

  function handleDownloadBenchmarkJson() {
    if (!benchmark?.submission) {
      return;
    }
    const blob = new Blob([JSON.stringify(benchmark.submission, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const baseName = benchmarkFileName ? benchmarkFileName.replace(/\.json$/i, "") : "question_set";
    anchor.href = url;
    anchor.download = `${baseName}_filled_submission.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const metrics = [
    { label: t.docs, value: dashboard.documentsTotal, icon: Database },
    { label: t.pages, value: dashboard.pagesIndexed, icon: BookOpenCheck },
    { label: t.readyDocs, value: dashboard.documentsReady, icon: CheckCircle2 },
    { label: t.failed, value: dashboard.failedDocuments, icon: Activity },
  ];
  const benchmarkPercent = Math.max(0, Math.min(100, Number(benchmarkProgress?.percent || 0)));
  const benchmarkLlmTaskCount = useMemo(() => {
    const tasks = benchmarkPayload?.tasks || [];
    return tasks.filter((task) => shouldUseSmartHybridLlm(task.questionType)).length;
  }, [benchmarkPayload]);
  const benchmarkProgressLabel = {
    queued: t.benchmarkProgressQueued,
    running: t.benchmarkProgressRunning,
    completed: t.benchmarkProgressDone,
    failed: t.benchmarkProgressFailed,
  }[benchmarkProgress?.status] || t.benchmarkProgressRunning;

  return (
    <main className="app-shell">
      <header className="site-header">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Sparkles size={20} />
          </div>
          <div>
            <strong>{t.app}</strong>
            <span>{t.subtitle}</span>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Primary">
          {tabs.map(({ id, icon: Icon }) => (
            <button
              className={activeTab === id ? "nav-tab active" : "nav-tab"}
              key={id}
              onClick={() => setActiveTab(id)}
              type="button"
            >
              <Icon size={16} />
              <span>{navLabels[id]}</span>
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <button className="icon-button" onClick={() => setLocale(locale === "zh" ? "en" : "zh")} type="button">
            <Globe2 size={17} />
            <span>{locale === "zh" ? "EN" : "中"}</span>
          </button>
          <button className="icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} type="button">
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      <section className="hero-band">
        <div className="hero-copy">
          <div className="hero-meta" aria-label="System metadata">
            <span>PRTCL_STDI</span>
            <span>[ 2026 COLLECTION ]</span>
            <span>BENCH / 054.243</span>
          </div>
          <p className="eyebrow">AI Hackathon 2026</p>
          <h1>
            <span>{locale === "zh" ? "企业 PPT" : "ENTERPRISE"}</span>
            <span className="title-overlay">{locale === "zh" ? "知识资产" : "PPT KNOWLEDGE"}</span>
            <span>{locale === "zh" ? "检索问答" : "QA SYSTEMS"}</span>
          </h1>
          <p>{locale === "zh" ? "面向赛题 5 的可运行控制台：文档接入、页级索引、证据定位、批量 JSON 输出都放在同一个工作流里。" : "A runnable console for challenge 5: ingestion, page indexing, grounded answers, and benchmark JSON output in one workflow."}</p>
          <div className="workflow-strip" aria-label="Workflow">
            <span>01 / INGEST</span>
            <span>02 / RETRIEVE</span>
            <span>03 / ANSWER</span>
            <span>04 / EVALUATE</span>
          </div>
        </div>
        <div className="hero-side">
          <div className="system-disc" aria-hidden="true">
            <span></span>
          </div>
          <div className="operation-card">
            <span>{locale === "zh" ? "本地索引" : "LOCAL INDEX"}</span>
            <strong>{dashboard.pagesIndexed}</strong>
            <small>{locale === "zh" ? "页级证据已接入" : "pages grounded"}</small>
          </div>
          <div className="hero-actions">
            <button className="primary-button" onClick={handleLoadSample} disabled={!!busy} type="button">
              <RefreshCw size={17} />
              {busy === "sample" ? "Loading..." : t.loadSample}
            </button>
            <button className="secondary-button" onClick={() => fileInputRef.current?.click()} type="button">
              <Upload size={17} />
              {t.upload}
            </button>
            <input hidden ref={fileInputRef} type="file" accept=".pdf,.ppt,.pptx" onChange={handleUpload} />
          </div>
        </div>
      </section>

      {notice && <div className={notice === t.offline ? "notice danger" : "notice"}>{notice}</div>}

      <section className="metrics-grid">
        {metrics.map(({ label, value, icon: Icon }) => (
          <article className="metric-card" key={label}>
            <Icon size={20} />
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>

      {activeTab === "overview" && (
        <section className="content-grid">
          <Panel title={t.documents} icon={Database}>
            <DocumentList documents={documents} onDelete={handleDelete} t={t} busy={busy} />
          </Panel>
          <Panel title={t.evidence} icon={FileSearch}>
            <EvidenceList items={searchResults} t={t} />
          </Panel>
          <Panel title={t.studyPack} icon={BookOpenCheck}>
            <StudyPack insight={insight} t={t} />
          </Panel>
        </section>
      )}

      {activeTab === "documents" && (
        <Panel title={t.documents} icon={Database}>
          <div className="toolbar">
            <button className="primary-button" onClick={handleLoadSample} disabled={!!busy} type="button">
              <RefreshCw size={17} />
              {t.loadSample}
            </button>
            <button className="secondary-button" onClick={() => fileInputRef.current?.click()} type="button">
              <Upload size={17} />
              {t.upload}
            </button>
          </div>
          <DocumentList documents={documents} onDelete={handleDelete} t={t} busy={busy} />
        </Panel>
      )}

      {activeTab === "qa" && (
        <section className="content-grid qa-grid">
          <Panel title={locale === "zh" ? "检索" : "Search"} icon={Search}>
            <label className="field-label" htmlFor="search-query">{locale === "zh" ? "检索内容" : "Search query"}</label>
            <textarea id="search-query" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t.searchPlaceholder} />
            <button className="primary-button" onClick={handleSearch} disabled={busy === "search"} type="button">
              <Search size={17} />
              {t.search}
            </button>
            <EvidenceList items={searchResults} t={t} />
          </Panel>

          <Panel title={locale === "zh" ? "问答" : "Question Answering"} icon={FileQuestion}>
            <ModelControls
              compact
              t={t}
              useLlm={useLlm}
              setUseLlm={setUseLlm}
              llmBaseUrl={llmBaseUrl}
              setLlmBaseUrl={setLlmBaseUrl}
              llmModel={llmModel}
              setLlmModel={setLlmModel}
              modelCatalog={modelCatalog}
            />
            <label className="field-label" htmlFor="question">{locale === "zh" ? "问题" : "Question"}</label>
            <textarea id="question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={t.questionPlaceholder} />
            <div className="form-row">
              <select value={questionType} onChange={(event) => setQuestionType(event.target.value)}>
                {questionTypeOptions.map((type) => (
                  <option key={type} value={type}>
                    {t.questionTypes[type] || type}
                  </option>
                ))}
              </select>
              <button className="primary-button" onClick={handleAsk} disabled={busy === "ask"} type="button">
                <ChevronRight size={17} />
                {t.ask}
              </button>
            </div>
            <input value={options} onChange={(event) => setOptions(event.target.value)} placeholder={t.optionsPlaceholder} />
            <AnswerCard answer={answer} t={t} />
          </Panel>
        </section>
      )}

      {activeTab === "benchmark" && (
        <Panel title={t.benchmark} icon={PlayCircle}>
          <div className="benchmark-layout">
            <div>
              <p className="muted">{locale === "zh" ? "可以上传官方 question_set.json 或任意同结构测试集，系统会用当前已索引文档批量填写 modelAnswer/evidence/status/latencyMs，并导出可提交 JSON。" : "Upload question_set.json or any compatible test set. The system fills modelAnswer/evidence/status/latencyMs from the current index and exports a submission JSON."}</p>
              <div className="benchmark-mode-panel" aria-label={t.benchmarkHybridMode}>
                <strong>{t.benchmarkHybridMode}</strong>
                <small>{t.benchmarkHybridDetail}</small>
                <p className="mode-note">
                  {t.optionalLlmMode}
                  {benchmarkPayload?.tasks?.length ? ` · ${t.benchmarkLlmCount}: ${benchmarkLlmTaskCount}/${benchmarkPayload.tasks.length}` : ""}
                </p>
              </div>
              <div className="benchmark-actions">
                <button className="secondary-button" onClick={() => benchmarkInputRef.current?.click()} type="button">
                  <FileJson size={17} />
                  {t.uploadQuestionSet}
                </button>
                <button className="primary-button" onClick={handleFillBenchmarkJson} disabled={busy === "benchmark-json"} type="button">
                  <PlayCircle size={17} />
                  {t.generateJson}
                </button>
                <button className="secondary-button" onClick={handleDownloadBenchmarkJson} disabled={!benchmark?.submission} type="button">
                  <Download size={17} />
                  {t.downloadJson}
                </button>
              </div>
              <input hidden ref={benchmarkInputRef} type="file" accept=".json,application/json" onChange={handleBenchmarkFile} />
              {benchmarkFileName && (
                <p className="trace-line">
                  {t.questionSetReady}: {benchmarkFileName} / {benchmarkPayload?.tasks?.length || 0} tasks
                </p>
              )}
              {benchmarkProgress && (
                <div className={`benchmark-progress ${benchmarkProgress.status || "running"}`} role="status" aria-live="polite">
                  <div className="progress-meta">
                    <span>{benchmarkProgressLabel}</span>
                    <strong>
                      {benchmarkProgress.done || 0}/{benchmarkProgress.total || 0}
                    </strong>
                  </div>
                  <div className="progress-track" aria-label={benchmarkProgressLabel}>
                    <span style={{ width: `${benchmarkPercent}%` }} />
                  </div>
                  <small>
                    {benchmarkPercent.toFixed(1)}%{benchmarkJobId ? ` / ${benchmarkJobId.slice(0, 8)}` : ""}
                  </small>
                </div>
              )}
              <div className="sample-benchmark-row">
                <button className="secondary-button" onClick={handleBenchmark} disabled={busy === "benchmark"} type="button">
                  <PlayCircle size={17} />
                  {t.run}
                </button>
              </div>
            </div>
            <pre>{benchmark ? JSON.stringify({ tasksTotal: benchmark.tasksTotal, success: benchmark.success, outputPath: benchmark.outputPath, sourceFile: benchmark.sourceFile }, null, 2) : "{}"}</pre>
          </div>
          {benchmark?.submission && (
            <details className="json-preview">
              <summary>{locale === "zh" ? "预览生成 JSON 前 1 题" : "Preview first generated task"}</summary>
              <pre>{JSON.stringify({ ...benchmark.submission, tasks: benchmark.submission.tasks?.slice(0, 1) || [] }, null, 2)}</pre>
            </details>
          )}
        </Panel>
      )}

      {activeTab === "settings" && (
        <Panel title={locale === "zh" ? "基础设置" : "Settings"} icon={Settings}>
          <div className="settings-grid">
            <button className="setting-tile" onClick={() => setLocale(locale === "zh" ? "en" : "zh")} type="button">
              <Globe2 size={20} />
              <span>{t.language}</span>
              <strong>{locale === "zh" ? "中文 / English" : "English / 中文"}</strong>
            </button>
            <button className="setting-tile" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} type="button">
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
              <span>{t.theme}</span>
              <strong>{theme === "dark" ? "Dark" : "Light"}</strong>
            </button>
          </div>
          <ModelControls
            t={t}
            useLlm={useLlm}
            setUseLlm={setUseLlm}
            llmBaseUrl={llmBaseUrl}
            setLlmBaseUrl={setLlmBaseUrl}
            llmModel={llmModel}
            setLlmModel={setLlmModel}
            modelCatalog={modelCatalog}
          />
        </Panel>
      )}
    </main>
  );
}

function ModelControls({
  compact = false,
  t,
  useLlm,
  setUseLlm,
  llmBaseUrl,
  setLlmBaseUrl,
  llmModel,
  setLlmModel,
  modelCatalog,
}) {
  const models = modelCatalog?.models?.length ? modelCatalog.models : [{ id: llmModel, label: llmModel }];
  return (
    <div className={compact ? "model-box compact" : "model-box"}>
      <label className="toggle-row">
        <input type="checkbox" checked={useLlm} onChange={(event) => setUseLlm(event.target.checked)} />
        <span>{t.useLlm}</span>
      </label>
      <div className="model-grid">
        <label>
          <span>{t.model}</span>
          <select value={llmModel} onChange={(event) => setLlmModel(event.target.value)}>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.label || model.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t.endpoint}</span>
          <input value={llmBaseUrl} onChange={(event) => setLlmBaseUrl(event.target.value)} placeholder="http://218.28.9.108:50053/v1" />
        </label>
        <div className={modelCatalog?.apiKeyConfigured ? "credential-status ready" : "credential-status"}>
          <span>{t.credential}</span>
          <strong>{modelCatalog?.apiKeyConfigured ? t.credentialReady : t.credentialMissing}</strong>
        </div>
      </div>
    </div>
  );
}

function Panel({ title, icon: Icon, children }) {
  return (
    <article className="panel">
      <header className="panel-header">
        <div>
          <Icon size={20} />
          <h2>{title}</h2>
        </div>
      </header>
      {children}
    </article>
  );
}

function DocumentList({ documents, onDelete, t, busy }) {
  if (!documents.length) {
    return <p className="empty-state">{t.emptyDocs}</p>;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{t.file}</th>
            <th>{t.type}</th>
            <th>{t.pages}</th>
            <th>{t.status}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <tr key={doc.id}>
              <td>
                <div className="file-title">
                  <strong>{doc.displayName || doc.filename}</strong>
                </div>
              </td>
              <td>{doc.kind}</td>
              <td>{doc.pages}</td>
              <td><span className="status-pill">{doc.status === "indexed" ? t.indexed : doc.status}</span></td>
              <td>
                <button className="ghost-button" disabled={busy === `delete-${doc.id}`} onClick={() => onDelete(doc.id)} type="button">
                  <Trash2 size={16} />
                  {t.delete}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EvidenceList({ items, t }) {
  if (!items?.length) {
    return <p className="empty-state">{t.noEvidence}</p>;
  }
  return (
    <div className="evidence-list">
      {items.map((item, index) => (
        <article className="evidence-item" key={`${item.docId}-${item.page}-${index}`}>
          <div className="page-chip">P{item.page}</div>
          <div>
            <strong>{item.title || item.docId}</strong>
            <span>{item.docId}</span>
            {item.sourceType && <small className="source-type">{t.sourceTypes?.[item.sourceType] || item.sourceType}</small>}
            <p>{item.quote}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

function StudyPack({ insight, t }) {
  const coverage = insight?.sourceCoverage || {};
  const questions = insight?.suggestedQuestions || [];
  return (
    <div className="study-pack">
      <div className="coverage-row">
        <span>{t.coverage}</span>
        <strong>
          {coverage.pages || 0} {t.coverageUnits.pages} · {coverage.chunks || 0} {t.coverageUnits.chunks} · {coverage.facts || 0} {t.coverageUnits.facts}
        </strong>
      </div>
      <div className="health-strip">
        <span className={insight?.evidenceHealth?.hasChunks ? "ready" : ""}>Chunks</span>
        <span className={insight?.evidenceHealth?.hasFacts ? "ready" : ""}>Facts</span>
        <span className={insight?.evidenceHealth?.hasVisualSignals ? "ready" : ""}>Visual</span>
      </div>
      <h3>{t.suggestedQuestions}</h3>
      {questions.length ? (
        <ul>
          {questions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
      ) : (
        <p className="empty-state">{t.noQuestions}</p>
      )}
    </div>
  );
}

function AnswerCard({ answer, t }) {
  if (!answer) {
    return <p className="empty-state">{t.noEvidence}</p>;
  }
  const llmStatus = answer.llmStatus || "disabled";
  return (
    <div className="answer-card">
      <span>{t.answer}</span>
      <strong>{Array.isArray(answer.modelAnswer) ? answer.modelAnswer.join(", ") : answer.modelAnswer}</strong>
      <small>
        {t.answerMode}: {answer.answerMode || "deterministic"}
        {answer.llmModel ? ` · ${answer.llmModel}` : ""}
        {" · "}{t.confidence} {Math.round((answer.confidence || 0) * 100)}% · {t.latency} {answer.latencyMs}ms
      </small>
      <div className={`llm-state ${llmStatus}`}>
        {t.llmChain}: {t.llmStatuses?.[llmStatus] || llmStatus}
        {answer.llmReason ? ` · ${answer.llmReason}` : ""}
      </div>
      {answer.llmError && <p className="answer-warning">{t.fallback}: {answer.llmError}</p>}
      {answer.retrievalTrace && (
        <div className="trace-line">
          {answer.retrievalTrace.evidenceCount} {t.evidenceCount} · {answer.retrievalTrace.sourceTypes?.map((type) => t.sourceTypes?.[type] || type).join(" / ")}
        </div>
      )}
    </div>
  );
}
