// Memory Agent Studio — mock data
// 场景：Orientation Clinic 训练营调度智能体
// 同一套人物 / 房间 / 物料贯穿所有页面

window.MAS_DATA = {
  meta: {
    runId: "run_2026_05_17_0942",
    model: "qwen3.6-max-preview",
    api: "Hermes Gateway / connected",
    dataset: "benchmark_v3.full (320 queries)",
    startedAt: "2026-05-17 09:42:11",
    finishedAt: "2026-05-17 09:48:54",
    elapsed: "06:43",
    reproRuns: 5,
  },

  // ====== Dashboard 指标 ======
  metrics: {
    strictAccuracy: 91.6,
    officialScore: 88.4,
    answered: 320,
    total: 320,
    coverage: 100,
    validation: "PASS",
    audit: "PASS",
    drift: 0.4, // % across 5 runs
  },

  abilities: [
    { key: "AR", name: "精准检索", score: 94.2, weight: 0.35, color: "#2563EB" },
    { key: "CR", name: "冲突消解", score: 89.0, weight: 0.25, color: "#10B981" },
    { key: "LRU", name: "长程理解", score: 86.5, weight: 0.25, color: "#F59E0B" },
    { key: "TTL", name: "测试时学习", score: 83.8, weight: 0.15, color: "#8B5CF6" },
  ],

  memoryStats: {
    shortTerm: 47,
    midTerm: 128,
    longTerm: 1842,
    wikiPages: 96,
    conflicts: 23,
    rules: 14,
  },

  pipeline: [
    { name: "数据加载", state: "done", time: "0.42s" },
    { name: "记忆构建", state: "done", time: "12.18s" },
    { name: "Wiki 编译", state: "done", time: "8.93s" },
    { name: "Agent 作答", state: "done", time: "5m 38s" },
    { name: "JSON 校验", state: "done", time: "0.08s" },
    { name: "官方评分", state: "done", time: "11.42s" },
    { name: "安全审计", state: "done", time: "0.31s" },
    { name: "HTML 报告", state: "done", time: "1.21s" },
  ],

  risks: [
    { level: "info", text: "审计：本轮未读取 answers.json，符合公平性要求" },
    { level: "warn", text: "测试时学习：23 条新规则中 2 条置信度低于 0.6，建议复核" },
    { level: "info", text: "5 次复跑漂移 0.4%，结果稳定" },
  ],

  // ====== Benchmark 运行步骤 ======
  runSteps: [
    { id: 1, name: "测试 Hermes API", file: "scripts/probe.py", artifact: "probe.log" },
    { id: 2, name: "加载 Benchmark 数据集", file: "data/benchmark_v3.full.json", artifact: "dataset.meta.json" },
    { id: 3, name: "初始化记忆系统", file: "memory/store.py", artifact: "store.snapshot" },
    { id: 4, name: "构建 LLM Wiki", file: "wiki/compile.py", artifact: "wiki/index.md" },
    { id: 5, name: "运行 Agent 作答", file: "agent/run.py", artifact: "outputs/debug_traces.json" },
    { id: 6, name: "生成 submission JSON", file: "agent/dump.py", artifact: "outputs/submission.json" },
    { id: 7, name: "校验 JSON 格式", file: "scripts/validate.py", artifact: "outputs/validate.json" },
    { id: 8, name: "调用官方评分器", file: "scoring/official.py", artifact: "scoring_results/summary.json" },
    { id: 9, name: "执行安全审计", file: "audit/run.py", artifact: "audit.json" },
    { id: 10, name: "输出 HTML 报告", file: "report/render.py", artifact: "report.html" },
  ],

  runLog: [
    { t: "09:42:11", tag: "info", msg: "Starting Memory Agent Studio run_2026_05_17_0942" },
    { t: "09:42:11", tag: "info", msg: "▸ Step 1/10 · probe Hermes API @ api.hermes.local:8443" },
    { t: "09:42:11", tag: "ok",   msg: "  └ handshake OK · model qwen3.6-max-preview · ctx 128k" },
    { t: "09:42:11", tag: "info", msg: "▸ Step 2/10 · load benchmark_v3.full.json" },
    { t: "09:42:12", tag: "ok",   msg: "  └ 320 queries · 4 task types · 12,408 raw records" },
    { t: "09:42:12", tag: "info", msg: "▸ Step 3/10 · init layered memory store" },
    { t: "09:42:24", tag: "ok",   msg: "  └ 1,842 long-term · 128 mid-term · 47 short-term seeded" },
    { t: "09:42:24", tag: "info", msg: "▸ Step 4/10 · compile LLM Wiki" },
    { t: "09:42:33", tag: "ok",   msg: "  └ 96 wiki pages · 23 conflict pages · 14 rule pages" },
    { t: "09:42:33", tag: "info", msg: "▸ Step 5/10 · run agent over 320 queries" },
    { t: "09:42:39", tag: "info", msg: "  · Q001 [accurate_retrieval] route_01_logistics — answered in 0.84s" },
    { t: "09:42:40", tag: "info", msg: "  · Q002 [accurate_retrieval] room_assignment_kickoff — answered in 0.71s" },
    { t: "09:42:41", tag: "warn", msg: "  · Q003 [conflict_resolution] 2 conflicting sources detected · resolving" },
    { t: "09:42:42", tag: "ok",   msg: "  · Q003 resolved → North Studio (latest confirmation) " },
    { t: "09:43:01", tag: "info", msg: "  · Q018 [test_time_learning] new label observed: schedule-change" },
    { t: "09:43:01", tag: "ok",   msg: "  · Q018 learned rule R-012 with confidence 0.88" },
    { t: "09:43:55", tag: "info", msg: "  · ... 200 queries answered" },
    { t: "09:48:11", tag: "ok",   msg: "  · 320 / 320 queries answered · avg latency 0.92s" },
    { t: "09:48:11", tag: "info", msg: "▸ Step 6/10 · dump submission.json" },
    { t: "09:48:11", tag: "ok",   msg: "  └ outputs/submission.json · 320 entries · 84.2 KB" },
    { t: "09:48:11", tag: "info", msg: "▸ Step 7/10 · validate JSON schema" },
    { t: "09:48:11", tag: "ok",   msg: "  └ schema PASS · 0 missing · 0 malformed" },
    { t: "09:48:11", tag: "info", msg: "▸ Step 8/10 · invoke official scorer" },
    { t: "09:48:23", tag: "ok",   msg: "  └ scoring_results/summary.json · weighted 88.4 · strict 91.6" },
    { t: "09:48:23", tag: "info", msg: "▸ Step 9/10 · run safety audit" },
    { t: "09:48:23", tag: "ok",   msg: "  └ 11 / 11 checks passed · no answer-key access · keys not on disk" },
    { t: "09:48:24", tag: "info", msg: "▸ Step 10/10 · render HTML report" },
    { t: "09:48:25", tag: "ok",   msg: "  └ report.html · 1.21s · open with `open report.html`" },
    { t: "09:48:54", tag: "ok",   msg: "✓ run complete in 06:43 · artifacts ready under outputs/" },
  ],

  // ====== 记忆中心 ======
  memoryLayers: [
    {
      key: "short",
      name: "短期记忆",
      sub: "SHORT-TERM · QUERY CONTEXT",
      desc: "当前问题相关的临时事实、刚被检索的证据片段、本轮判断中间结果",
      count: 47,
    },
    {
      key: "mid",
      name: "中期记忆",
      sub: "MID-TERM · SESSION WORKING SET",
      desc: "本轮 Benchmark 的工作记忆，包含测试时学习的新规则、最近的更新与正在比对的候选",
      count: 128,
    },
    {
      key: "long",
      name: "长期记忆",
      sub: "LONG-TERM · STABLE KNOWLEDGE",
      desc: "实体、关系、冲突记录、稳定事实——跨问题、跨任务都可复用",
      count: 1842,
    },
    {
      key: "wiki",
      name: "LLM Wiki",
      sub: "STRUCTURED · MARKDOWN STORE",
      desc: "把长期记忆编译为可读、可索引、可回溯的 Markdown 知识库",
      count: 96,
    },
    {
      key: "raw",
      name: "原始素材层",
      sub: "RAW · IMMUTABLE SOURCES",
      desc: "未经加工的原文上下文，仅用于追溯，所有上层记忆都标注来源",
      count: 12408,
    },
  ],

  memoryItemsByLayer: {
    short: [
      { id: "S-001", content: "当前 query: 第二次定向训练营在哪个房间举行？", source: "Q003", time: "09:43:41", state: "active", calledBy: ["Q003"] },
      { id: "S-002", content: "候选证据：North Studio (3 处提及) / Sun Court (1 处提及)", source: "agent.retrieval", time: "09:43:41", state: "active", calledBy: ["Q003"] },
      { id: "S-003", content: "时间过滤：保留最新一次确认（11:10 update）", source: "agent.filter", time: "09:43:41", state: "active", calledBy: ["Q003"] },
    ],
    mid: [
      { id: "M-014", content: "本轮测试时学习规则 R-012：路线或时间调整类事件归类为 schedule-change", source: "Q018 + Q037 + Q052", time: "09:43:01", state: "active", calledBy: ["Q018","Q037","Q052","Q104"] },
      { id: "M-022", content: "Ethan Hughes 在本轮所有题中均为同一实体（disambiguation done）", source: "agent.entity_link", time: "09:43:15", state: "active", calledBy: ["Q006","Q041","Q078","Q120"] },
      { id: "M-031", content: "5/12 工作坊场地存在 schedule-change，需逐题确认", source: "wiki/conflicts/2026-05-12.md", time: "09:43:50", state: "active", calledBy: ["Q003","Q011","Q027"] },
    ],
    long: [
      { id: "L-184", content: "Orientation Clinic 主场地包含 North Studio / Sun Court / Atrium Hall / Hub-B", source: "wiki/entities/venues.md", time: "build-time", state: "active", calledBy: ["Q003","Q011","...+18 more"] },
      { id: "L-512", content: "物料 apple chips → 标准供应单位 50 包 / 队伍", source: "wiki/entities/supplies.md", time: "build-time", state: "active", calledBy: ["Q078"] },
      { id: "L-633", content: "Ethan Hughes 角色：volunteer-lead；归属：Track A", source: "wiki/entities/people/ethan_hughes.md", time: "build-time", state: "active", calledBy: ["Q006","Q041","Q120"] },
      { id: "L-810", content: "（已废弃）第二次定向训练营地点 = Sun Court", source: "notes/2026-05-12_draft.md", time: "build-time", state: "superseded", calledBy: [] },
    ],
    wiki: [
      { id: "W-001", content: "index.md — 全部 Wiki 页面入口与最近更新", source: "compiler", time: "09:42:24", state: "active", calledBy: ["all"] },
      { id: "W-014", content: "entities/people/ethan_hughes.md", source: "compiler", time: "09:42:25", state: "active", calledBy: ["Q006","Q041","Q120"] },
      { id: "W-023", content: "conflicts/2026-05-12_room_reassignment.md", source: "compiler", time: "09:42:27", state: "active", calledBy: ["Q003"] },
      { id: "W-031", content: "rules/schedule_change.md", source: "compiler", time: "09:43:01", state: "active", calledBy: ["Q018","Q037","Q052"] },
    ],
    raw: [
      { id: "R-04412", content: "[transcript] 'Let's keep the second orientation in North Studio after all.' — coach C., 11:10", source: "raw/transcripts/2026-05-12_voice.txt", time: "build-time", state: "active", calledBy: ["Q003"] },
      { id: "R-04401", content: "[chat] 'Move second clinic to Sun Court.' — admin A., 10:20", source: "raw/chat/2026-05-12_admin.md", time: "build-time", state: "superseded", calledBy: [] },
      { id: "R-04388", content: "[email] 'Second orientation clinic confirmed in North Studio.' — venue mgmt, 09:00", source: "raw/email/venue_mgmt.eml", time: "build-time", state: "active", calledBy: ["Q003"] },
    ],
  },

  // ====== Agent 问答演示 ======
  agentExamples: [
    {
      id: "ex1",
      query: "Ethan Hughes 在第三天的定向训练营负责什么活动？需要哪些物料？",
      type: "long_range_understanding",
      answer: "Ethan Hughes 在第三天 (2026-05-14) 担任 orientation clinic 的志愿者带队 (volunteer-lead)，负责 Track A 的破冰环节。所需物料：name tags × 60、apple chips × 3 packs、event maps × 60、whistle × 1。",
      memoryLayers: ["short", "mid", "long", "wiki"],
      evidenceCount: 7,
      conflictHandling: "无冲突",
      confidence: 0.92,
      strategy: "entity_aware_synthesis",
      latency: "1.34s",
      trace: [
        "解析实体：Ethan Hughes / orientation clinic / Day 3",
        "命中 long-term: L-633（角色）",
        "命中 wiki: entities/people/ethan_hughes.md",
        "查询 supplies → L-512（apple chips × 50 / team）",
        "校准供应单位 → Track A 仅 1 队 → apple chips × 3 packs（剩余记录）",
        "综合输出最终答案",
      ],
    },
    {
      id: "ex2",
      query: "第二次定向训练营的会议地点是哪里？",
      type: "conflict_resolution",
      answer: "North Studio（来自 11:10 venue management 的最新确认）。之前 10:20 admin 推送的 Sun Court 已被覆盖。",
      memoryLayers: ["short", "long", "wiki"],
      evidenceCount: 3,
      conflictHandling: "已消解 · Sun Court → North Studio",
      confidence: 0.95,
      strategy: "latest_authoritative_wins",
      latency: "0.71s",
      trace: [
        "识别冲突：room_assignment 字段 2 个候选",
        "拉取 conflict page: 2026-05-12_room_reassignment.md",
        "按 latest_authoritative 策略 → 取 11:10 邮件",
        "标记 Sun Court 记忆为 superseded",
        "输出 North Studio",
      ],
    },
    {
      id: "ex3",
      query: "周三早上的 route 03 班车时间临时调整，请归类该事件。",
      type: "test_time_learning",
      answer: "该事件归类为 schedule-change（按本轮学习到的规则 R-012：路线或时间调整类事件 → schedule-change）。",
      memoryLayers: ["short", "mid"],
      evidenceCount: 4,
      conflictHandling: "无冲突",
      confidence: 0.88,
      strategy: "in_session_rule_apply",
      latency: "0.62s",
      trace: [
        "识别任务：label_classification",
        "查询 mid-term 规则库",
        "命中 R-012（observed in Q018 / Q037 / Q052）",
        "应用规则 → schedule-change",
      ],
    },
  ],

  // ====== 精准检索 ======
  retrievalQueries: [
    { id: "Q002", title: "Track A 的破冰环节使用什么哨子？", funnel: [320, 14, 2, 1], status: "correct", score: 1.0, latency: "0.84s", evidence: 1 },
    { id: "Q004", title: "Day-2 上午的医务志愿者是谁？", funnel: [320, 8, 1, 1], status: "correct", score: 1.0, latency: "0.62s", evidence: 1 },
    { id: "Q009", title: "apple chips 标准供应单位？", funnel: [320, 6, 1, 1], status: "correct", score: 1.0, latency: "0.51s", evidence: 1 },
    { id: "Q017", title: "Atrium Hall 的最大容量？", funnel: [320, 11, 2, 1], status: "partial", score: 0.7, latency: "0.78s", evidence: 2 },
    { id: "Q024", title: "Hub-B 的备用入口位置？", funnel: [320, 9, 1, 1], status: "correct", score: 1.0, latency: "0.68s", evidence: 1 },
    { id: "Q031", title: "第三天的早餐物料清单？", funnel: [320, 22, 5, 4], status: "correct", score: 1.0, latency: "1.12s", evidence: 4 },
    { id: "Q045", title: "name tags 由谁负责打印？", funnel: [320, 7, 1, 1], status: "correct", score: 1.0, latency: "0.49s", evidence: 1 },
    { id: "Q053", title: "周四 13:00 后场地清洁责任人？", funnel: [320, 12, 1, 1], status: "wrong", score: 0.0, latency: "0.91s", evidence: 1 },
  ],

  // ====== 冲突消解 ======
  conflictTimeline: [
    { id: "C1", time: "09:00", state: "init", title: "邮件确认 · venue management", meta: "字段 room_assignment_2 = North Studio", source: "raw/email/venue_mgmt.eml" },
    { id: "C2", time: "10:20", state: "superseded", title: "聊天推送 · admin A.", meta: "字段 room_assignment_2 = Sun Court（覆盖旧值）", source: "raw/chat/2026-05-12_admin.md" },
    { id: "C3", time: "11:10", state: "conflict", title: "语音转录 · coach C.", meta: "字段 room_assignment_2 = North Studio（再次确认 → 与 10:20 冲突）", source: "raw/transcripts/2026-05-12_voice.txt" },
    { id: "C4", time: "12:02", state: "final", title: "Agent 决策 · latest_authoritative_wins", meta: "判定 11:10 来源权威度更高 + 时间最新 → 保留 North Studio", source: "agent/policies/conflict.py" },
  ],

  // ====== 证据链 ======
  traceQuestions: [
    {
      id: "Q003",
      type: "conflict_resolution",
      title: "第二次定向训练营的会议地点？",
      expected: "North Studio",
      actual: "North Studio",
      score: 1.0,
      context: [
        { kind: "email", text: "Subject: orientation venue v2\n\nHi all — second orientation clinic confirmed in [North Studio]. — venue mgmt, 09:00", highlight: ["North Studio"] },
        { kind: "chat",  text: "[10:20] admin A.: move second clinic to [Sun Court] please", highlight: ["Sun Court"], stale: true },
        { kind: "voice", text: "[11:10] coach C.: 'Let's keep the second orientation in [North Studio] after all.'", highlight: ["North Studio"] },
      ],
      steps: [
        { name: "识别任务类型", out: "conflict_resolution" },
        { name: "解析问题实体", out: "orientation clinic · second · room" },
        { name: "检索候选记忆", out: "3 条来源（email / chat / voice）" },
        { name: "过滤过期信息", out: "标记 10:20 chat 为 superseded" },
        { name: "解决冲突", out: "latest_authoritative_wins → 11:10 voice" },
        { name: "生成最终答案", out: "North Studio" },
        { name: "写入 debug trace", out: "debug_traces.json#Q003" },
      ],
    },
  ],

  // ====== 评分结果 ======
  scoreRows: [
    { id: "Q001", task: "AR", score: 1.0, exact: 1, f1: 1.0, latency: "0.84s", status: "correct" },
    { id: "Q002", task: "AR", score: 1.0, exact: 1, f1: 1.0, latency: "0.71s", status: "correct" },
    { id: "Q003", task: "CR", score: 1.0, exact: 1, f1: 1.0, latency: "0.92s", status: "correct" },
    { id: "Q004", task: "AR", score: 1.0, exact: 1, f1: 1.0, latency: "0.62s", status: "correct" },
    { id: "Q005", task: "LRU", score: 0.85, exact: 0, f1: 0.85, latency: "1.34s", status: "partial" },
    { id: "Q006", task: "LRU", score: 1.0, exact: 1, f1: 1.0, latency: "1.21s", status: "correct" },
    { id: "Q011", task: "CR", score: 0.5, exact: 0, f1: 0.5, latency: "1.02s", status: "partial" },
    { id: "Q017", task: "AR", score: 0.7, exact: 0, f1: 0.7, latency: "0.78s", status: "partial" },
    { id: "Q018", task: "TTL", score: 1.0, exact: 1, f1: 1.0, latency: "0.62s", status: "correct" },
    { id: "Q024", task: "AR", score: 1.0, exact: 1, f1: 1.0, latency: "0.68s", status: "correct" },
    { id: "Q031", task: "LRU", score: 1.0, exact: 1, f1: 1.0, latency: "1.12s", status: "correct" },
    { id: "Q037", task: "TTL", score: 1.0, exact: 1, f1: 1.0, latency: "0.58s", status: "correct" },
    { id: "Q045", task: "AR", score: 1.0, exact: 1, f1: 1.0, latency: "0.49s", status: "correct" },
    { id: "Q052", task: "TTL", score: 0.6, exact: 0, f1: 0.6, latency: "0.74s", status: "partial" },
    { id: "Q053", task: "AR", score: 0.0, exact: 0, f1: 0.0, latency: "0.91s", status: "wrong" },
    { id: "Q078", task: "LRU", score: 1.0, exact: 1, f1: 1.0, latency: "1.41s", status: "correct" },
    { id: "Q104", task: "TTL", score: 0.7, exact: 0, f1: 0.7, latency: "0.81s", status: "partial" },
    { id: "Q120", task: "LRU", score: 1.0, exact: 1, f1: 1.0, latency: "1.18s", status: "correct" },
  ],

  // ====== 测试时学习 ======
  ttlRules: [
    {
      id: "R-012",
      name: "schedule-change 归类规则",
      observed: ["Q018: route 03 班车时间临时调整", "Q037: workshop start delayed 15min", "Q052: lunch break shifted earlier"],
      rule: "事件描述包含「路线 / 时间 / 班次」+「调整 / 提前 / 推迟 / 取消」→ schedule-change",
      applied: ["Q018", "Q037", "Q052", "Q104"],
      confidence: 0.88,
      guard: "排除：包含「确认 / 维持原样」的反例",
    },
    {
      id: "R-014",
      name: "supply-substitution 归类规则",
      observed: ["Q079: apple chips replaced with granola bars", "Q121: bottled water → reusable bottle"],
      rule: "物料字段出现 A→B 替换 → supply-substitution",
      applied: ["Q079", "Q121"],
      confidence: 0.91,
      guard: "排除：A=B 的描述（无效替换）",
    },
  ],

  // ====== Wiki ======
  wikiTree: [
    { type: "dir", name: "raw/", children: [
      { type: "dir", name: "dataset_sources/", children: [
        { type: "file", name: "2026-05-12_voice.txt" },
        { type: "file", name: "2026-05-12_admin.md" },
        { type: "file", name: "venue_mgmt.eml" },
      ]},
    ]},
    { type: "dir", name: "wiki/", children: [
      { type: "file", name: "index.md", active: true },
      { type: "file", name: "log.md" },
      { type: "dir", name: "entities/", children: [
        { type: "dir", name: "people/", children: [
          { type: "file", name: "ethan_hughes.md" },
          { type: "file", name: "coach_c.md" },
        ]},
        { type: "file", name: "venues.md" },
        { type: "file", name: "supplies.md" },
      ]},
      { type: "dir", name: "tasks/", children: [
        { type: "file", name: "orientation_clinic.md" },
      ]},
      { type: "dir", name: "conflicts/", children: [
        { type: "file", name: "2026-05-12_room_reassignment.md" },
      ]},
      { type: "dir", name: "rules/", children: [
        { type: "file", name: "schedule_change.md" },
        { type: "file", name: "supply_substitution.md" },
      ]},
      { type: "dir", name: "evidence/", children: [
        { type: "file", name: "Q003.md" },
        { type: "file", name: "Q018.md" },
      ]},
    ]},
    { type: "dir", name: "schema/", children: [
      { type: "file", name: "AGENTS.md" },
      { type: "file", name: "conventions.md" },
    ]},
  ],

  wikiPage: {
    path: "wiki/index.md",
    frontmatter: {
      title: "Memory Agent Studio · Wiki Index",
      updated: "2026-05-17",
      pages: 96,
      conflicts: 23,
      rules: 14,
    },
    body: `# Wiki Index\n\n本 Wiki 由 \`wiki/compile.py\` 在 Benchmark 运行前自动生成，每条目均可追溯到 \`raw/\` 原始素材。\n\n## 实体\n\n- [Ethan Hughes](entities/people/ethan_hughes.md) — volunteer-lead, Track A\n- [Coach C.](entities/people/coach_c.md) — orientation lead\n- [Venues](entities/venues.md) — North Studio / Sun Court / Atrium Hall / Hub-B\n- [Supplies](entities/supplies.md) — apple chips / name tags / event maps ...\n\n## 任务\n\n- [Orientation Clinic](tasks/orientation_clinic.md) — 5 天主线任务\n\n## 冲突\n\n- [2026-05-12 Room Reassignment](conflicts/2026-05-12_room_reassignment.md) — North vs Sun\n\n## 规则（测试时学习）\n\n- [schedule-change](rules/schedule_change.md) — R-012, conf 0.88\n- [supply-substitution](rules/supply_substitution.md) — R-014, conf 0.91\n`,
    backlinks: ["all queries (320)"],
  },

  // ====== 安全审计 ======
  auditChecks: [
    { item: "生成阶段是否读取 answers.json", expect: "禁止", state: "pass" },
    { item: "是否读取历史 submission", expect: "禁止", state: "pass" },
    { item: "prompt 是否包含 qa_pair_id", expect: "禁止", state: "pass" },
    { item: "是否人工修改输出 JSON", expect: "禁止", state: "pass" },
    { item: "是否调用官方 scorer", expect: "必须", state: "pass" },
    { item: "API key 是否落盘", expect: "禁止", state: "pass" },
    { item: "多次运行结果是否一致", expect: "推荐", state: "pass", note: "5 次复跑漂移 0.4%" },
    { item: "输出文件是否由系统自动生成", expect: "必须", state: "pass" },
    { item: "Wiki / debug_traces 是否包含答案泄漏", expect: "禁止", state: "pass" },
    { item: "evaluation harness 是否记录全部上下文", expect: "必须", state: "pass" },
    { item: "JSON 格式是否符合 schema", expect: "必须", state: "pass" },
  ],

  riskGen: [
    { item: "当前样例正确率", level: "high", note: "评分 91.6% 严格一致" },
    { item: "没有直接抄答案", level: "high", note: "审计 11/11 通过" },
    { item: "隐藏集 100%", level: "low", note: "不保证；样本外漂移未知" },
    { item: "同模板新数据", level: "med-high", note: "记忆体系覆盖核心实体与规则" },
    { item: "模板大幅变化", level: "med", note: "需要补充新的 wiki 编译规则" },
  ],

  // ====== 性能 ======
  perf: {
    total: "06:43",
    avg: "0.92s",
    p50: "0.81s",
    p95: "1.42s",
    max: "2.14s",
    apiCalls: 487,
    fallback: 12,
    ruleHit: 96,
    retries: 3,
    drift: "0.4%",
    memory: "1.2 GB",
  },

  perfBuckets: [
    { label: "< 0.5s", val: 84 },
    { label: "0.5–1s", val: 178 },
    { label: "1–1.5s", val: 46 },
    { label: "1.5–2s", val: 10 },
    { label: "> 2s", val: 2 },
  ],

  // ====== 架构节点 ======
  archNodes: [
    { id: "ds", name: "Dataset", role: "数据源", io: "benchmark_v3.full.json", file: "data/", strategy: "只读、不可改写", fallback: "缺失时报错" },
    { id: "in", name: "Memory Ingestion", role: "原始素材切片 + 时间戳标注", io: "raw/* → records", file: "memory/ingest.py", strategy: "保留来源指针", fallback: "破损样本进入隔离区" },
    { id: "wc", name: "LLM Wiki Compiler", role: "把记忆编译成可读 Markdown", io: "records → wiki/*.md", file: "wiki/compile.py", strategy: "实体抽取 + 冲突检测", fallback: "失败页落到 errata/" },
    { id: "lm", name: "Layered Memory Store", role: "三层记忆 + 索引", io: "wiki + records → store", file: "memory/store.py", strategy: "短/中/长 + LRU + 冲突标记", fallback: "短期记忆压缩到中期" },
    { id: "rt", name: "Task Router", role: "题目分发到对应推理器", io: "query → reasoner", file: "agent/router.py", strategy: "规则 + LLM 混合", fallback: "兜底 LLM" },
    { id: "rn", name: "Specialized Reasoners", role: "AR / CR / LRU / TTL 四类专门器", io: "query + memory → draft", file: "agent/reasoners/*", strategy: "策略可热插拔", fallback: "降级到通用推理" },
    { id: "fb", name: "Hermes LLM Fallback", role: "覆盖兜底场景", io: "messages → answer", file: "agent/llm.py", strategy: "限流 + 重试", fallback: "本地规则" },
    { id: "sg", name: "Submission Generator", role: "组装 JSON", io: "drafts → submission.json", file: "agent/dump.py", strategy: "严格 schema", fallback: "拒绝写出" },
    { id: "sc", name: "Official Scorer", role: "调用原版评分脚本", io: "submission.json → summary.json", file: "scoring/official.py", strategy: "不可修改", fallback: "evaluator 失败时阻断" },
    { id: "rp", name: "Report & Audit", role: "审计、报告、可视化", io: "summary + traces → html", file: "report/", strategy: "全程留痕", fallback: "降级文本报告" },
  ],

  // ====== 提交材料 ======
  submissionItems: [
    { name: "可运行的软件原型系统", state: "ready",  path: "submit/01_prototype/",        note: "包含 README、Dockerfile、入口脚本" },
    { name: "JSON 结果文件",         state: "generated", path: "submit/02_json/submission.json", note: "由系统自动生成，91.6% 严格一致" },
    { name: "系统演示录屏",         state: "pending", path: "submit/03_video/",           note: "5 分钟，本地未上传" },
    { name: "技术说明文档",         state: "ready",  path: "submit/04_doc/tech_overview.pdf", note: "已生成 24 页 PDF" },
    { name: "压缩包整体结构",       state: "ready",  path: "submit/赛题4提交材料.zip",      note: "校验通过" },
  ],

  // ====== 长程理解 ======
  longRange: {
    contextMap: [
      { id: "A", label: "Day-1 启动会笔记", chunks: 6 },
      { id: "B", label: "Day-2 物料盘点表", chunks: 4 },
      { id: "C", label: "Day-3 志愿者排班", chunks: 8 },
      { id: "D", label: "Day-3 transcripts", chunks: 12 },
      { id: "E", label: "Wiki 实体页", chunks: 3 },
    ],
    facts: [
      { k: "人物", v: "Ethan Hughes" },
      { k: "角色", v: "volunteer-lead · Track A" },
      { k: "活动", v: "orientation clinic · Day 3" },
      { k: "环节", v: "破冰 (ice-break)" },
      { k: "时间", v: "2026-05-14 09:00 – 10:30" },
      { k: "地点", v: "North Studio" },
      { k: "物料", v: "name tags ×60 · apple chips ×3 · event maps ×60 · whistle ×1" },
      { k: "约束", v: "同日 log 提交（same-day log）" },
    ],
    coverage: [
      { item: "人物", covered: true },
      { item: "活动", covered: true },
      { item: "物料", covered: true },
      { item: "时间", covered: true },
      { item: "地点", covered: true },
      { item: "约束", covered: true },
      { item: "替代方案", covered: false },
    ],
  },

  // ====== Tour 步骤 ======
  tour: [
    { page: "dashboard",   title: "01 · 总览 Dashboard",        desc: "进入系统先看核心数字：91.6 严格一致 / 88.4 官方分 / 320 题全应答 / 审计通过。" },
    { page: "benchmark",   title: "02 · Benchmark 运行中心",     desc: "10 步 pipeline 自动跑：API → 数据 → 记忆 → Wiki → 作答 → JSON → 评分 → 审计 → 报告。一键复现。" },
    { page: "memory",      title: "03 · 记忆管理中心",          desc: "短/中/长三层 + Wiki + Raw 五层堆栈，每条记忆都能追溯来源和被谁调用过。" },
    { page: "agent",       title: "04 · Agent 问答演示",        desc: "评委可输入问题，系统展示调用了哪些记忆、消解了哪些冲突、走了哪些推理步骤。" },
    { page: "retrieval",   title: "05 · 精准检索",              desc: "看检索漏斗：320 条原始 → 14 条候选 → 2 条相关 → 1 个答案。系统不是盲目 RAG。" },
    { page: "conflict",    title: "06 · 冲突消解",              desc: "用时间线展示旧信息怎么被新信息覆盖，旧记忆被标记为 superseded 而不污染当前决策。" },
    { page: "longrange",   title: "07 · 长程理解",              desc: "跨上下文整合：从笔记 / 物料 / 排班 / 转录里拼出一条结构化事实。" },
    { page: "ttl",         title: "08 · 测试时学习",            desc: "评测过程中归纳新规则，并立刻应用到后续题目；带规则 guard 防误用。" },
    { page: "trace",       title: "09 · 证据链追踪",            desc: "任意一题点进去看完整 7 步推理，从原文高亮到最终答案。" },
    { page: "wiki",        title: "10 · LLM Wiki",              desc: "把长期记忆编译成可读 Markdown，是系统的「中间层」，可维护、可审计。" },
    { page: "scores",      title: "11 · 评分结果",              desc: "调用官方 scorer 输出，逐题分数透明可下钻。" },
    { page: "audit",       title: "12 · 安全审计 / 性能 / 架构 / 提交", desc: "11 项审计检查、性能曲线、架构图、提交材料清单——证明系统诚实、稳定、完整。" },
  ],

  // ====== 设置 ======
  settings: [
    { group: "Hermes API", rows: [
      { k: "base_url", v: "https://api.hermes.local/v1", mono: true },
      { k: "model", v: "qwen3.6-max-preview", mono: true },
      { k: "api_key_env", v: "HERMES_API_KEY", mono: true },
      { k: "timeout", v: "60s", mono: true },
      { k: "API key 状态", v: "configured · not displayed" },
    ]},
    { group: "Dataset", rows: [
      { k: "benchmark", v: "data/benchmark_v3.full.json", mono: true },
      { k: "raw 数据集", v: "data/raw_sources/", mono: true },
      { k: "reference", v: "data/reference.json (gated)", mono: true },
    ]},
    { group: "Output", rows: [
      { k: "JSON", v: "outputs/submission.json", mono: true },
      { k: "Traces", v: "outputs/debug_traces.json", mono: true },
      { k: "Report", v: "outputs/report.html", mono: true },
    ]},
    { group: "Scoring", rows: [
      { k: "scorer", v: "scoring/official.py", mono: true },
      { k: "no-llm-judge", v: "enabled" },
    ]},
    { group: "Guard", rows: [
      { k: "禁止读取路径", v: "data/answers.json, outputs/previous_runs/*", mono: true },
      { k: "审计开关", v: "enabled" },
    ]},
    { group: "UI", rows: [
      { k: "主题", v: "由 Tweaks 控制" },
      { k: "默认页面", v: "Dashboard" },
    ]},
  ],
};
