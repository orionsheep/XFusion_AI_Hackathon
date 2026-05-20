// @ts-nocheck
const assert = require("node:assert");

const planner = require("./ai-planner.ts");

const {
  DEFAULT_KIMI,
  generateAiDiagram,
  runDiagramAgent,
  normalizeDiagramSpec,
  renderDiagramSpecToSvg,
} = planner;

function jsonResponse(payload) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => JSON.stringify(payload),
  };
}

function errorResponse(status, payload = {}) {
  return {
    ok: false,
    status,
    statusText: "Gateway Timeout",
    text: async () => JSON.stringify(payload),
  };
}

function chatPayload(content) {
  return {
    choices: [
      {
        message: {
          content,
        },
      },
    ],
  };
}

async function withTemporaryEnv(name, value, callback) {
  const previous = process.env[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
  try {
    return await callback();
  } finally {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  }
}

async function testAiPlannerRendersModelSpec() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          analysis: {
            titleCandidate: "订单履约流程",
            inputKind: "enterprise_description",
            language: "zh",
            recommendedDiagramType: "flow",
            coreEntities: [
              { name: "订单接收", role: "流程入口", importance: 1, evidence: "订单接收" },
              { name: "库存校验", role: "履约校验", importance: 1, evidence: "库存校验" },
              { name: "物流发货", role: "履约输出", importance: 1, evidence: "物流发货" },
            ],
            relationships: [
              { from: "订单接收", to: "库存校验", verb: "校验", evidence: "订单接收、库存校验" },
              { from: "库存校验", to: "物流发货", verb: "通过", evidence: "物流发货" },
            ],
            mustPreserveTerms: ["订单接收", "库存校验", "物流发货"],
          },
          diagramSpec: {
            title: "订单履约流程",
            diagramType: "flow",
            nodes: [
              { id: "receive", label: "订单接收", description: "接收客户订单" },
              { id: "check", label: "库存校验", description: "确认可用库存" },
              { id: "ship", label: "物流发货", description: "生成运单并出库" },
            ],
            edges: [
              { from: "receive", to: "check", label: "校验" },
              { from: "check", to: "ship", label: "通过" },
            ],
            annotations: ["来自模型规划"],
          },
        })
      )
    );
  };

  const result = await generateAiDiagram("订单系统包含订单接收、库存校验、物流发货。", {
    apiKey: "test-key",
    fetchImpl,
  });

  assert.equal(result.source, "ai");
  assert.equal(result.model.type, "flow");
  assert.ok(result.svg.includes("订单履约流程"));
  assert.ok(result.svg.includes("订单接收"));
  assert.ok(result.svg.includes("物流发货"));
  assert.ok(result.svg.includes('data-from="receive"'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.model, "kimi-k2.6");
  assert.equal(calls[0].body.stream, false);
  assert.ok(calls[0].body.max_tokens >= 8192);
  assert.equal(calls[0].body.temperature, 0.6);
  assert.equal(calls[0].body.thinking, undefined);
  assert.match(calls[0].url, /\/chat\/completions$/);
  assert.equal(calls[0].headers.Authorization, "Bearer test-key");
}

async function testStreamingPlannerResponse() {
  const fetchImpl = async () =>
    new Response(
      [
        'data: {"choices":[{"delta":{"content":"{\\"analysis\\":{\\"titleCandidate\\":\\"知识库流程\\"},\\"diagramSpec\\":{\\"title\\":\\"知识库流程\\",\\"diagramType\\":\\"flow\\",\\"nodes\\":["}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"{\\"id\\":\\"collect\\",\\"label\\":\\"数据采集\\"},{\\"id\\":\\"index\\",\\"label\\":\\"索引构建\\"}],\\"edges\\":[{\\"from\\":\\"collect\\",\\"to\\":\\"index\\",\\"label\\":\\"处理\\"}]}}"}}]}\n\n',
        "data: [DONE]\n\n",
      ].join(""),
      {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      }
    );

  const result = await generateAiDiagram("知识库系统先数据采集，再索引构建。", {
    apiKey: "test-key",
    fetchImpl,
    stream: true,
  });

  assert.equal(result.source, "ai");
  assert.ok(result.svg.includes("知识库流程"));
  assert.ok(result.svg.includes("数据采集"));
}

async function testFailsWithoutApiKeyByDefault() {
  await assert.rejects(
    () =>
      generateAiDiagram("企业知识库系统包含采集、清洗、索引、检索和治理。", {
        apiKey: "",
      }),
    /KIMI_API_KEY/
  );
}

async function testFallbackWithoutApiKeyWhenEnabled() {
  const result = await generateAiDiagram("企业知识库系统包含采集、清洗、索引、检索和治理。", {
    apiKey: "",
    allowFallback: true,
  });

  assert.equal(result.source, "fallback");
  assert.ok(result.fallbackReason.includes("KIMI_API_KEY"));
  assert.ok(result.svg.includes("<svg"));
  assert.ok(result.model.title);
}

async function testKimiTemperatureEnvIsNeverSentIllegal() {
  const requestedTemperatures = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    requestedTemperatures.push(body.temperature);
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Risk Review Flow",
          diagramType: "flow",
          nodes: [
            { id: "intake", label: "Data Intake" },
            { id: "score", label: "Risk Scoring" },
            { id: "approve", label: "Approval" },
          ],
          edges: [
            { from: "intake", to: "score" },
            { from: "score", to: "approve" },
          ],
        })
      )
    );
  };

  for (const value of ["0", "0.2", "1"]) {
    await withTemporaryEnv("KIMI_TEMPERATURE", value, () =>
      generateAiDiagram("Data Intake, Risk Scoring, Approval", {
        apiKey: "test-key",
        fetchImpl,
      })
    );
  }
  await withTemporaryEnv("KIMI_TEMPERATURE", "", () =>
    generateAiDiagram("Data Intake, Risk Scoring, Approval", {
      apiKey: "test-key",
      fetchImpl,
    })
  );

  assert.deepEqual(requestedTemperatures, [0.6, 0.6, 0.6, 0.6]);
}

async function testKimiTemperatureOptionIsClamped() {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Risk Review Flow",
          diagramType: "flow",
          nodes: [
            { id: "intake", label: "Data Intake" },
            { id: "score", label: "Risk Scoring" },
            { id: "approve", label: "Approval" },
          ],
          edges: [
            { from: "intake", to: "score" },
            { from: "score", to: "approve" },
          ],
        })
      )
    );
  };

  await generateAiDiagram("Data Intake, Risk Scoring, Approval", {
    apiKey: "test-key",
    fetchImpl,
    temperature: 1,
  });

  assert.equal(calls[0].temperature, 0.6);
}

async function testKimiTemperatureErrorRetriesWithoutTemperature() {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (calls.length === 1) {
      return errorResponse(400, { error: { message: "invalid temperature: only 0.6 is allowed for this model" } });
    }
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Risk Review Flow",
          diagramType: "flow",
          nodes: [
            { id: "intake", label: "Data Intake" },
            { id: "score", label: "Risk Scoring" },
            { id: "approve", label: "Approval" },
          ],
          edges: [
            { from: "intake", to: "score" },
            { from: "score", to: "approve" },
          ],
        })
      )
    );
  };

  const result = await generateAiDiagram("Data Intake, Risk Scoring, Approval", {
    apiKey: "test-key",
    fetchImpl,
  });

  assert.equal(result.source, "ai");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].temperature, 0.6);
  assert.equal(calls[1].temperature, undefined);
}

async function testFallbackAfterModelFailureReturnsEditableSpec() {
  const fetchImpl = async () => errorResponse(400, { error: { message: "invalid temperature: only 0.6 is allowed for this model" } });

  const result = await generateAiDiagram(
    "Robust Graph Neural Architecture Search. The method contains clean graph input, attack proxy, perturbed graph samples, robust search space, graph structure mask, adjacency matrix A, mask matrix M, message passing layer, supernet training, evolutionary search, final robust GNN architecture, Skip Connection and Layer Aggregation.",
    {
      apiKey: "test-key",
      fetchImpl,
      allowFallback: true,
    }
  );

  assert.equal(result.source, "fallback");
  assert.ok(result.fallbackReason.includes("invalid temperature"));
  assert.ok(result.svg.startsWith("<svg"));
  assert.ok(Array.isArray(result.spec.nodes));
  assert.ok(result.spec.nodes.length >= 6);
  assert.ok(Array.isArray(result.spec.edges));
  assert.ok(result.spec.edges.length >= 5);
}

async function testRepairAfterBadJson() {
  let callCount = 0;
  const fetchImpl = async (_url, init) => {
    callCount += 1;
    const prompt = init.body;
    if (prompt.includes("DiagramSpec JSON") && !prompt.includes("validationErrors")) {
      return jsonResponse(chatPayload("not json at all"));
    }
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "研发发布流程",
          diagramType: "flow",
          nodes: [
            { id: "demand", label: "需求评审" },
            { id: "dev", label: "开发实现" },
            { id: "release", label: "发布上线" },
          ],
          edges: [
            { from: "demand", to: "dev" },
            { from: "dev", to: "release" },
          ],
        })
      )
    );
  };

  const result = await generateAiDiagram("需求评审后开发实现，测试通过后发布上线。", {
    apiKey: "test-key",
    fetchImpl,
  });

  assert.equal(result.source, "ai");
  assert.equal(callCount, 2);
  assert.ok(result.svg.includes("研发发布流程"));
  assert.ok(result.repairAttempts >= 1);
}

async function testModelPlanPrioritizesKimiThenQwenThenPool() {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.model);
    if (body.model === "deepseek-v4-pro") {
      return jsonResponse(
        chatPayload(
          JSON.stringify({
            title: "Risk Review Flow",
            diagramType: "flow",
            nodes: [
              { id: "intake", label: "Data Intake" },
              { id: "score", label: "Risk Scoring" },
              { id: "approve", label: "Approval" },
            ],
            edges: [
              { from: "intake", to: "score" },
              { from: "score", to: "approve" },
            ],
          })
        )
      );
    }
    return errorResponse(504, { error: { message: `${body.model} upstream timeout` } });
  };

  const result = await generateAiDiagram("Data Intake, Risk Scoring, Approval", {
    apiKey: "test-key",
    fetchImpl,
  });

  assert.equal(result.source, "ai");
  assert.equal(result.ai.modelName, "deepseek-v4-pro");
  assert.equal(result.ai.failoverUsed, true);
  assert.deepEqual(calls, ["kimi-k2.6", "qwen3.6-plus", "deepseek-v4-pro"]);
}

function testDefaultModelListPrioritizesKimiAndQwen() {
  assert.equal(DEFAULT_KIMI.model, "kimi-k2.6");
  assert.equal(DEFAULT_KIMI.preferredFallbackModel, "qwen3.6-plus");
  assert.ok(DEFAULT_KIMI.fallbackModels.includes("deepseek-v4-pro"));
  assert.ok(!DEFAULT_KIMI.fallbackModels.includes("kimi-k2.6"));
  assert.ok(!DEFAULT_KIMI.fallbackModels.includes("qwen3.6-plus"));
}

async function testDiagramAgentAnswersWithoutUpdatingSvg() {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          answer: "这篇材料先采集论文信息，再抽取方法步骤，最后输出实验流程图。",
          shouldUpdateDiagram: true,
          diagramSpec: {
            title: "论文方法流程",
            diagramType: "research_pipeline",
            nodes: [
              { id: "read", label: "阅读论文", description: "理解研究问题" },
              { id: "method", label: "抽取方法", description: "整理方法步骤" },
              { id: "experiment", label: "实验验证", description: "记录指标结果" },
            ],
            edges: [
              { from: "read", to: "method", label: "形成步骤" },
              { from: "method", to: "experiment", label: "进入验证" },
            ],
          },
          scoreHints: ["论文流程已同步"],
        })
      )
    );
  };

  const result = await runDiagramAgent(
    {
      text: "论文介绍一种方法：先阅读问题，再设计方法，最后实验验证。",
      question: "第一步从哪里开始？请同步 SVG。",
      allowDiagramUpdate: true,
      currentSvg: '<svg><title>已有图</title></svg>',
      currentSpec: null,
      history: [],
    },
    { apiKey: "test-key", fetchImpl }
  );

  assert.equal(result.shouldUpdateDiagram, false);
  assert.ok(result.answer.includes("先采集"));
  assert.equal(result.svg, undefined);
  assert.equal(result.model, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, "kimi-k2.6");
  assert.ok(calls[0].messages.at(-1).content.includes("agentMode: answer_only"));
}

async function testDiagramAgentDoesNotUpdateWithoutPermission() {
  const fetchImpl = async () =>
    jsonResponse(
      chatPayload(
        JSON.stringify({
          answer: "我是 Kimi K2.6 驱动的论文理解 Agent。",
          shouldUpdateDiagram: true,
          diagramSpec: {
            title: "不应更新",
            diagramType: "flow",
            nodes: [
              { id: "a", label: "A" },
              { id: "b", label: "B" },
              { id: "c", label: "C" },
            ],
            edges: [
              { from: "a", to: "b" },
              { from: "b", to: "c" },
            ],
          },
        })
      )
    );

  const result = await runDiagramAgent(
    {
      text: "Paper method has three stages: data collection, model training, and experiment validation.",
      question: "你是什么模型？",
      allowDiagramUpdate: false,
      currentSpec: {
        title: "已有图",
        diagramType: "flow",
        nodes: [{ id: "old", label: "已有节点" }],
        edges: [],
      },
    },
    { apiKey: "test-key", fetchImpl }
  );

  assert.equal(result.shouldUpdateDiagram, false);
  assert.equal(result.svg, undefined);
  assert.ok(result.answer.includes("Kimi K2.6"));
}

async function testDiagramAgentRejectsAccidentalDiagramMutation() {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          answer: "这张流程图展示了材料从输入、方法设计到实验验证的主线。由于当前 applicationAllowDiagramUpdate=false，我无法直接修改图表。",
          shouldUpdateDiagram: true,
          diagramSpec: {
            title: "不应被写回",
            diagramType: "flow",
            nodes: [
              { id: "a", label: "A" },
              { id: "b", label: "B" },
              { id: "c", label: "C" },
            ],
            edges: [
              { from: "a", to: "b" },
              { from: "b", to: "c" },
            ],
          },
        })
      )
    );
  };

  const result = await runDiagramAgent(
    {
      text: "论文介绍一种方法：先阅读问题，再设计方法，最后实验验证。",
      question: "这张流程图讲的是什么？应该怎么理解？",
      allowDiagramUpdate: true,
      currentSvg: '<svg><title>已有图</title></svg>',
      currentSpec: {
        title: "已有图",
        diagramType: "flow",
        nodes: [{ id: "old", label: "已有节点" }],
        edges: [],
      },
    },
    { apiKey: "test-key", fetchImpl }
  );

  assert.equal(result.shouldUpdateDiagram, false);
  assert.equal(result.svg, undefined);
  assert.ok(calls[0].messages.at(-1).content.includes("agentMode: answer_only"));
  assert.equal(result.answer.includes("applicationAllowDiagramUpdate"), false);
}

function testDiagramAgentSurfaceExcludesMutationHelpers() {
  assert.equal("isExplicitDiagramUpdateRequest" in planner, false);
  assert.equal("buildInstructionPreviewSpec" in planner, false);
  assert.equal("diagramPayloadFromSpec" in planner, false);
}

async function testListInputTriggersCoverageRepair() {
  const listText = ["张咋啦", "把自己产品化", "李继刚", "数字生命卡兹克", "AI进化论-花生", "机器人（AI版）", "朴素的学者", "AI前沿观察", "AI工具集"].join("\n");
  let repaired = false;
  const fetchImpl = async (_url, init) => {
    const prompt = init.body;
    if (prompt.includes("DiagramSpec JSON") && !prompt.includes("validationErrors")) {
      return jsonResponse(
        chatPayload(
          JSON.stringify({
            analysis: {
              titleCandidate: "AI内容账号知识图谱",
              inputKind: "list_or_terms",
              language: "zh",
              recommendedDiagramType: "generic",
              coreEntities: ["张咋啦", "把自己产品化", "李继刚", "数字生命卡兹克", "AI进化论-花生", "机器人（AI版）", "朴素的学者", "AI前沿观察", "AI工具集"].map((name) => ({
                name,
                role: "名单项目",
                importance: 1,
                evidence: name,
              })),
              groups: [{ name: "输入名单", members: ["张咋啦", "把自己产品化", "李继刚"] }],
              relationships: [],
              mustPreserveTerms: ["张咋啦", "把自己产品化", "李继刚", "数字生命卡兹克", "AI进化论-花生", "机器人（AI版）", "朴素的学者", "AI前沿观察", "AI工具集"],
            },
            diagramSpec: {
            title: "OODA决策循环",
            diagramType: "loop",
            nodes: [
              { id: "observe", label: "观察" },
              { id: "orient", label: "认知处理" },
              { id: "decide", label: "决策" },
              { id: "act", label: "行动" },
            ],
            edges: [
              { from: "observe", to: "orient" },
              { from: "orient", to: "decide" },
              { from: "decide", to: "act" },
            ],
            },
          })
        )
      );
    }
    repaired = true;
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "AI内容账号知识图谱",
          diagramType: "generic",
          nodes: [
            { id: "zhang", label: "张咋啦" },
            { id: "product", label: "把自己产品化" },
            { id: "lijigang", label: "李继刚" },
            { id: "kazike", label: "数字生命卡兹克" },
            { id: "huasheng", label: "AI进化论-花生" },
            { id: "robot", label: "机器人（AI版）" },
            { id: "scholar", label: "朴素的学者" },
            { id: "frontier", label: "AI前沿观察" },
            { id: "tools", label: "AI工具集" },
          ],
          edges: [
            { from: "zhang", to: "product", label: "个人产品化" },
            { from: "frontier", to: "tools", label: "工具观察" },
            { from: "huasheng", to: "kazike", label: "AI内容" },
          ],
        })
      )
    );
  };

  const result = await generateAiDiagram(listText, { apiKey: "test-key", fetchImpl });
  assert.equal(result.source, "ai");
  assert.equal(result.repairAttempts, 1);
  assert.equal(repaired, true);
  assert.ok(result.svg.includes("张咋啦"));
  assert.ok(result.svg.includes("AI工具集"));
  assert.ok(!result.svg.includes("OODA决策循环"));
}

function testSpecNormalizationAndRendering() {
  const spec = normalizeDiagramSpec({
    title: "超长节点测试",
    diagramType: "flow",
    nodes: [
      { id: "a", label: "这是一个非常非常非常非常长的节点名称应该被压缩", description: "长说明" },
      { id: "b", label: "结果输出" },
    ],
    edges: [
      { from: "a", to: "b", label: "到达" },
      { from: "missing", to: "b" },
    ],
  });
  const svg = renderDiagramSpecToSvg(spec);

  assert.equal(spec.nodes.length, 2);
  assert.equal(spec.edges.length, 1);
  assert.ok(spec.nodes[0].label.length <= 18);
  assert.ok(svg.includes('data-node-id="a"'));
  assert.ok(svg.includes('data-from="a"'));
}

function testDenseEdgesRenderAsCleanEnterpriseBackbone() {
  const nodes = Array.from({ length: 8 }, (_, index) => ({
    id: `n${index + 1}`,
    label: `模块${index + 1}`,
    description: "核心功能",
  }));
  const edges = [];
  for (let index = 0; index < 14; index += 1) {
    edges.push({
      from: nodes[index % nodes.length].id,
      to: nodes[(index + 3) % nodes.length].id,
      label: index < 8 ? "服务化交互" : `关系${index}`,
    });
  }
  const svg = renderDiagramSpecToSvg({
    title: "密集边标签测试",
    diagramType: "architecture",
    nodes,
    edges,
  });
  const labelCount = (svg.match(/data-edge-label=/gu) || []).length;
  const visibleEdgeCount = (svg.match(/data-edge-role="visible"/gu) || []).length;
  const cubicCurveCount = (svg.match(/ C /gu) || []).length;

  assert.equal(labelCount, 0, "dense enterprise diagrams should hide floating edge labels to avoid visual noise");
  assert.ok(visibleEdgeCount <= nodes.length - 1, "dense enterprise diagrams should show a simplified backbone");
  assert.equal(cubicCurveCount, 0, "dense enterprise diagrams should avoid complex curved arrows");
}

function testVisibleArrowsRenderAboveNodeShapes() {
  const svg = renderDiagramSpecToSvg({
    title: "Arrow Visibility",
    diagramType: "flow",
    nodes: [
      { id: "start", label: "Start" },
      { id: "end", label: "End" },
    ],
    edges: [{ id: "start-to-end", from: "start", to: "end", label: "flow" }],
  });

  const edgeIndex = svg.indexOf('id="start-to-end"');
  const targetNodeShapeIndex = svg.indexOf('id="end-shape"');
  assert.ok(edgeIndex >= 0, "visible edge path should be rendered");
  assert.ok(svg.includes('marker-end="url(#arrow)"'), "visible edge path should carry arrow marker");
  assert.ok(
    edgeIndex > targetNodeShapeIndex,
    "visible edge paths should render above node shapes so arrowheads do not get covered"
  );
}

async function testResearchWorkflowStructureValidationTriggersRepair() {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      return jsonResponse(
        chatPayload(
          JSON.stringify({
            analysis: {
              inputKind: "scientific_method",
              recommendedDiagramType: "research_pipeline",
              coreEntities: [
                { name: "Problem Definition" },
                { name: "Dataset" },
                { name: "Method" },
                { name: "Training" },
                { name: "Evaluation" },
                { name: "Conclusion" },
              ],
            },
            diagramSpec: {
              title: "Paper Method Flow",
              diagramType: "research_pipeline",
              nodes: [
                { id: "hub", label: "Method Core" },
                { id: "problem", label: "Problem Definition" },
                { id: "data", label: "Dataset" },
                { id: "train", label: "Training" },
                { id: "eval", label: "Evaluation" },
                { id: "result", label: "Conclusion" },
              ],
              edges: [
                { from: "hub", to: "problem" },
                { from: "hub", to: "data" },
                { from: "hub", to: "train" },
                { from: "hub", to: "eval" },
                { from: "hub", to: "result" },
              ],
            },
          })
        )
      );
    }

    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Paper Method Flow",
          diagramType: "research_pipeline",
          nodes: [
            { id: "problem", label: "Problem Definition" },
            { id: "data", label: "Dataset" },
            { id: "method", label: "Method" },
            { id: "train", label: "Training" },
            { id: "eval", label: "Evaluation" },
            { id: "result", label: "Conclusion" },
          ],
          edges: [
            { from: "problem", to: "data" },
            { from: "data", to: "method" },
            { from: "method", to: "train" },
            { from: "train", to: "eval" },
            { from: "eval", to: "result" },
          ],
          annotations: ["stage-ordered DAG"],
        })
      )
    );
  };

  const longPaperText = Array.from({ length: 20 }, () =>
    "Abstract and Method sections describe how the study defines the research problem, prepares datasets, designs the method, trains the model, evaluates experiments, and summarizes conclusions with evidence."
  ).join(" ");
  const result = await generateAiDiagram(longPaperText, {
    apiKey: "test-key",
    fetchImpl,
    planningMode: "combined-first",
  });

  assert.equal(result.repairAttempts, 1);
  assert.equal(calls, 2);
  assert.ok(result.svg.includes("Problem Definition"));
  assert.ok(result.svg.includes("Conclusion"));
}

async function testRobustGnnMissingScoreTermsTriggersRepair() {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      return jsonResponse(
        chatPayload(
          JSON.stringify({
            diagramSpec: {
              title: "Robust Graph Neural Architecture Search",
              diagramType: "research_pipeline",
              nodes: [
                { id: "problem", label: "Robustness Problem" },
                { id: "search", label: "Architecture Search" },
                { id: "metric", label: "Robustness Metric" },
              ],
              edges: [
                { from: "problem", to: "search" },
                { from: "search", to: "metric" },
              ],
            },
          })
        )
      );
    }
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Robust Graph Neural Architecture Search",
          diagramType: "research_pipeline",
          nodes: [
            { id: "clean", label: "Clean Graph" },
            { id: "attack", label: "Attack Proxy" },
            { id: "perturbed", label: "Perturbed Graph" },
            { id: "space", label: "Robust Search Space" },
            { id: "mask", label: "Graph Structure Mask", description: "A x M masked graph" },
            { id: "message", label: "Message Passing Layer", description: "neighbor aggregator and combine function" },
            { id: "skip", label: "Skip Connection" },
            { id: "layer", label: "Layer Aggregation" },
            { id: "supernet", label: "Supernet" },
            { id: "evolution", label: "Evolutionary Search" },
            { id: "validation", label: "Validation" },
          ],
          edges: [
            { from: "clean", to: "attack" },
            { from: "attack", to: "perturbed" },
            { from: "perturbed", to: "space" },
            { from: "space", to: "mask" },
            { from: "mask", to: "message" },
            { from: "message", to: "skip", label: "skip" },
            { from: "message", to: "layer", label: "aggregation" },
            { from: "layer", to: "supernet" },
            { from: "supernet", to: "evolution" },
            { from: "evolution", to: "validation" },
          ],
          annotations: ["robustness metric ACCval + lambda R(alpha)"],
        })
      )
    );
  };

  const result = await generateAiDiagram(
    "Robust Graph Neural Architecture Search with clean graph, attack proxy, perturbed graph, robust search space, graph structure mask A and M, message passing layer, neighbor aggregator, combine function, skip connection, layer aggregation, supernet, evolutionary search, robustness metric, final validation.",
    { apiKey: "test-key", fetchImpl }
  );

  assert.equal(result.repairAttempts, 1);
  assert.equal(calls, 2);
  assert.ok(result.svg.includes("Clean Graph"));
  assert.ok(result.svg.includes("Layer Aggregation"));
  assert.ok(result.svg.includes("Validation"));
}

async function testWaterfallMissingScoreTermsTriggersRepair() {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      return jsonResponse(
        chatPayload(
          JSON.stringify({
            diagramSpec: {
              title: "Waterfall vs Iterative",
              diagramType: "comparison",
              nodes: [
                { id: "waterfall", label: "Waterfall" },
                { id: "iterative", label: "Iterative" },
              ],
              edges: [{ from: "waterfall", to: "iterative", label: "compare" }],
            },
          })
        )
      );
    }
    return jsonResponse(
      chatPayload(
        JSON.stringify({
          title: "Waterfall vs Agile Iterative",
          diagramType: "comparison",
          nodes: [
            { id: "waterfall", label: "Waterfall", description: "linear closed-stage model" },
            { id: "requirements", label: "Requirements" },
            { id: "design", label: "System Design" },
            { id: "implementation", label: "Implementation" },
            { id: "verification", label: "Verification" },
            { id: "maintenance", label: "Maintenance" },
            { id: "agile", label: "Agile Iterative", description: "closed loop with feedback" },
            { id: "planning", label: "Initial Planning", description: "planning requirements" },
            { id: "analysis", label: "Analysis Design" },
            { id: "testing", label: "Testing Evaluation" },
            { id: "deployment", label: "Deployment" },
            { id: "feedback", label: "Feedback" },
          ],
          edges: [
            { from: "waterfall", to: "requirements" },
            { from: "requirements", to: "design" },
            { from: "design", to: "implementation" },
            { from: "implementation", to: "verification" },
            { from: "verification", to: "maintenance" },
            { from: "agile", to: "planning" },
            { from: "planning", to: "analysis" },
            { from: "analysis", to: "testing" },
            { from: "testing", to: "deployment" },
            { from: "testing", to: "feedback" },
            { from: "feedback", to: "planning" },
          ],
          annotations: ["linear stage progression vs agile feedback loop"],
        })
      )
    );
  };

  const result = await generateAiDiagram(
    "Compare waterfall project management model and agile iterative product lifecycle. Waterfall must include requirements analysis, system design, implementation, verification, maintenance and linear stage progression. Agile must include initial planning, planning, requirements, analysis and design, development, testing, evaluation, feedback, deployment and a closed loop.",
    { apiKey: "test-key", fetchImpl }
  );

  assert.equal(result.repairAttempts, 1);
  assert.equal(calls, 2);
  assert.ok(result.svg.includes("Agile Iterative"));
  assert.ok(result.svg.includes("Feedback"));
  assert.ok(result.svg.includes("Deployment"));
}

async function run() {
  await testAiPlannerRendersModelSpec();
  await testStreamingPlannerResponse();
  await testFailsWithoutApiKeyByDefault();
  await testFallbackWithoutApiKeyWhenEnabled();
  await testKimiTemperatureEnvIsNeverSentIllegal();
  await testKimiTemperatureOptionIsClamped();
  await testKimiTemperatureErrorRetriesWithoutTemperature();
  await testFallbackAfterModelFailureReturnsEditableSpec();
  await testRepairAfterBadJson();
  await testModelPlanPrioritizesKimiThenQwenThenPool();
  testDefaultModelListPrioritizesKimiAndQwen();
  testDiagramAgentSurfaceExcludesMutationHelpers();
  await testDiagramAgentAnswersWithoutUpdatingSvg();
  await testDiagramAgentDoesNotUpdateWithoutPermission();
  await testDiagramAgentRejectsAccidentalDiagramMutation();
  await testListInputTriggersCoverageRepair();
  testSpecNormalizationAndRendering();
  testDenseEdgesRenderAsCleanEnterpriseBackbone();
  testVisibleArrowsRenderAboveNodeShapes();
  await testResearchWorkflowStructureValidationTriggersRepair();
  await testRobustGnnMissingScoreTermsTriggersRepair();
  await testWaterfallMissingScoreTermsTriggersRepair();
  console.log("ai planner tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
