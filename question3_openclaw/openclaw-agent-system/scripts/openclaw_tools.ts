import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type JsonRecord = Record<string, unknown>;

interface ToolArgs {
  command: string;
  query: string;
}

function findRoot(start: string): string {
  let current = start;
  while (current !== path.dirname(current)) {
    if (existsSync(path.join(current, "package.json")) && existsSync(path.join(current, "skills"))) {
      return current;
    }
    current = path.dirname(current);
  }
  return process.cwd();
}

const ROOT = findRoot(__dirname);

function parseArgs(argv: string[]): ToolArgs {
  const args: ToolArgs = { command: argv[0] ?? "catalog", query: "" };
  for (let index = 1; index < argv.length; index += 1) {
    if (argv[index] === "--query") {
      args.query = argv[index + 1] ?? "";
      index += 1;
    }
  }
  return args;
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf8")) as T;
}

function normalize(input: string): string {
  return input.toLowerCase().replace(/\s+/g, "");
}

function scoreText(query: string, text: string): number {
  const normalizedQuery = normalize(query);
  const normalizedText = normalize(text);
  if (!normalizedQuery) {
    return 1;
  }
  let score = 0;
  for (const token of normalizedQuery.split(/[，,。；;:：/\\-_|]+/).filter(Boolean)) {
    if (normalizedText.includes(token)) {
      score += token.length;
    }
  }
  if (/jhb100|中原一号|开发板|手册/.test(normalizedQuery) && /jhb100|中原一号|userguide|开发板/.test(normalizedText)) {
    score += 20;
  }
  if (/接线|485|rs485|ab|a\/b|线序|供电|网口|ssh/.test(normalizedQuery) && /接线|485|rs485|ssh|网口|供电/.test(normalizedText)) {
    score += 20;
  }
  if (/温湿度|温度|湿度|传感器/.test(normalizedQuery) && /温湿度|传感器|sensor/.test(normalizedText)) {
    score += 20;
  }
  if (/三色灯|红灯|绿灯|黄灯|报警/.test(normalizedQuery) && /三色灯|tricolor|light|报警/.test(normalizedText)) {
    score += 20;
  }
  if (/sscom|mobaxterm|串口调试|调试工具/.test(normalizedQuery) && /sscom|mobaxterm|调试工具|windows/.test(normalizedText)) {
    score += 20;
  }
  return score;
}

function isCapabilityQuery(query: string): boolean {
  return (
    /(?:你|系统|agent|openclaw|fusionclaw|控制台|项目|赛题|方案).{0,24}(?:能|可以|会|支持|干什么|做什么|功能|能力|用途|作用|介绍|说明)/i.test(query) ||
    /(?:介绍|说明|解释|详细|讲讲|说说).{0,24}(?:你|系统|agent|openclaw|fusionclaw|控制台|项目|赛题|方案|功能|能力|用途|作用)/i.test(query) ||
    /(?:怎么|怎样|如何).{0,24}(?:使用|操作|演示|运行|验收|展示)/i.test(query) ||
    /(?:你是谁|这是(?:什么|啥)|这个系统|整个系统|有哪些模块|有什么用|能干什么|能做什么)/i.test(query)
  );
}

function queryTopics(query: string): string[] {
  const topics: string[] = [];
  const checks: Array<[string, RegExp]> = [
    ["capability", /你是谁|能干什么|能做什么|功能|能力|用途|作用|介绍|说明|整个系统|这个系统/i],
    ["workflow", /流程|链路|架构|拓扑|原理|怎么工作|如何工作|agent|openclaw|fusionclaw/i],
    ["sensor", /温湿度|温度|湿度|传感器|ws105|ws115|寄存器|读数/i],
    ["light", /三色灯|红灯|绿灯|黄灯|报警器|声光|蜂鸣|警报|蓝灯|yx75r/i],
    ["wiring", /接线|线序|连接|485a|485b|rs485|供电|电源|端口|串口/i],
    ["resources", /资料|附件|手册|说明书|图集|接线图|sscom|mobaxterm|知识库/i],
    ["evidence", /日志|证据|导出|历史|验收|报告|追溯/i],
    ["limits", /限制|不支持|能不能|是否支持|蓝灯|mock|sim|模拟/i],
  ];
  for (const [topic, pattern] of checks) {
    if (pattern.test(query)) {
      topics.push(topic);
    }
  }
  if (topics.length === 0 && isCapabilityQuery(query)) {
    topics.push("capability");
  }
  return [...new Set(topics)];
}

function buildAnswerSections(query: string, hardware: JsonRecord): JsonRecord[] {
  const topics = new Set(queryTopics(query));
  if (topics.size === 0) {
    topics.add("capability");
  }
  const contest = hardware.contest as JsonRecord | undefined;
  const sensor = hardware.sensor as JsonRecord | undefined;
  const light = hardware.tricolor_light as JsonRecord | undefined;
  const sections: JsonRecord[] = [];

  if (topics.has("capability")) {
    sections.push({
      title: "我能做什么",
      bullets: [
        "把自然语言分成知识问答和硬件执行；知识问答只查资料，不误触发设备。",
        "读取 WS105/WS115 温湿度传感器，返回温度、湿度、端口、地址和执行证据。",
        "控制 YX75R-RYG 三色声光报警器：红、黄、绿、关灯、慢闪、爆闪和独立声警报。",
        "执行温度阈值联动，例如超过阈值红灯报警，否则绿灯。",
        "检索 JHB100 手册、接线参考图、温湿度/三色灯图集、SSCOM/MobaXterm 调试资料，并导出验收证据。",
      ],
    });
  }

  if (topics.has("workflow")) {
    sections.push({
      title: "工作流程",
      bullets: [
        "Web Chat 接收自然语言后，先判断是知识问题还是明确硬件指令。",
        "知识问题会查询 config/hardware.json、tools.catalog、system-prompt、Skill 和附件索引。",
        "硬件指令会走 runner：记录 instruction_received、ai_analysis、compile、execution_result，再调用 TypeScript 控制入口。",
        "真实硬件链路是 FusionClaw/OpenClaw -> Gateway -> JHB100 -> RS485/Modbus -> 温湿度传感器或三色灯。",
      ],
    });
  }

  if (topics.has("sensor")) {
    const registers = sensor?.registers as JsonRecord | undefined;
    const standard = registers?.standard as JsonRecord | undefined;
    sections.push({
      title: "温湿度传感器",
      bullets: [
        `型号：${sensor?.model ?? "WS105 / WS115 RS485 屏显温湿度传感器"}。`,
        `协议：${sensor?.protocol ?? "Modbus RTU"}，${sensor?.default_baud ?? 9600} baud，8N1。`,
        `地址扫描：${Array.isArray(sensor?.default_addresses) ? sensor?.default_addresses.join("、") : "0x11、0x01"}。`,
        `标准寄存器：状态 ${standard?.status ?? "0x0000"}，温度 ${standard?.temperature ?? "0x0001"}，湿度 ${standard?.humidity ?? "0x0002"}。`,
        "真实硬件默认从 JHB100 的 /dev/ttyUSB1 读取。",
      ],
    });
  }

  if (topics.has("light")) {
    const commands = light?.commands as JsonRecord | undefined;
    sections.push({
      title: "三色声光报警器",
      bullets: [
        `型号：${light?.model ?? "YX75R-RYG 声光报警器"}。`,
        `协议：${light?.protocol ?? "Modbus RTU"}，地址 ${light?.default_address ?? "0x01"}，控制寄存器 ${light?.control_register ?? "0x00C2"}。`,
        `支持颜色和状态：red/yellow/green/off；红灯常亮 ${asCommand(commands, "red", "steady", "0x0011")}，黄灯常亮 ${asCommand(commands, "yellow", "steady", "0x0012")}，绿灯常亮 ${asCommand(commands, "green", "steady", "0x0013")}，关灯 ${String(commands?.off ?? "0x0060")}。`,
        "支持独立声警报/蜂鸣播放；单独声音不会强行点亮警灯，声光报警才会联动红灯爆闪。",
        "明确限制：不支持蓝灯，不能把蓝色伪装成可执行动作。",
      ],
    });
  }

  if (topics.has("wiring")) {
    const sensorWiring = sensor?.wiring as JsonRecord | undefined;
    const lightWiring = light?.wiring as JsonRecord | undefined;
    sections.push({
      title: "接线与端口",
      bullets: [
        `温湿度传感器：红线 ${sensorWiring?.red ?? "VIN/VCC"}，黑线 ${sensorWiring?.black ?? "GND"}，黄线 ${sensorWiring?.yellow ?? "485A"}，白线 ${sensorWiring?.white ?? "485B"}。`,
        `三色灯：电源 ${lightWiring?.power ?? "DC 6-30V"}，RS485 A/B 接 ${lightWiring?.rs485_a ?? "485A"} / ${lightWiring?.rs485_b ?? "485B"}。`,
        "真实硬件默认传感器端口 /dev/ttyUSB1，三色灯端口 /dev/ttyUSB0。",
        "无响应优先检查供电、A/B 是否接反、GND 是否共地、波特率 9600 和设备地址。",
      ],
    });
  }

  if (topics.has("resources")) {
    sections.push({
      title: "可检索资料",
      bullets: [
        "JHB100 Mini-ITX User Guide PDF。",
        "三色灯说明文档图集、温湿度传感器说明文档图集。",
        "中原一号开发板及传感器接线参考图集。",
        "SSCOM 与 MobaXterm Windows 调试工具包；在当前 Mac 工作区中作为资料/下载资源，不直接运行。",
      ],
    });
  }

  if (topics.has("evidence")) {
    sections.push({
      title: "证据与验收",
      bullets: [
        "每次硬件执行写入 logs/dialogue.jsonl，包含自然语言指令、编译、执行命令和 JSON 结果。",
        "Web 控制台展示状态、时间线、工具结果、历史记录和证据 JSON。",
        "可以导出 HTML 历史报告，默认路径遵循 /Users/mychanging/Desktop/HTML报告/。",
      ],
    });
  }

  if (topics.has("limits")) {
    sections.push({
      title: "能力边界",
      bullets: [
        "三色灯只支持红、黄、绿、关灯和对应闪烁/爆闪，不支持蓝灯。",
        "sim/mock 模式只能证明软件链路可用，不能冒充真实硬件结果。",
        "知识问答不会执行硬件；只有明确的读取、灯控、警报、联动等指令才会调用设备。",
      ],
    });
  }

  return sections.map((section) => ({
    ...section,
    source: `${contest?.board ?? "JHB100"} industrial-control knowledge base`,
  }));
}

function asCommand(commands: JsonRecord | undefined, color: string, mode: string, fallback: string): string {
  const colorCommands = commands?.[color] as JsonRecord | undefined;
  return String(colorCommands?.[mode] ?? fallback);
}

function capabilitySummary(hardware: JsonRecord): JsonRecord {
  const contest = hardware.contest as JsonRecord | undefined;
  const sensor = hardware.sensor as JsonRecord | undefined;
  const light = hardware.tricolor_light as JsonRecord | undefined;
  return {
    source: "hardware_knowledge_lookup",
    board: {
      model: contest?.board ?? "JHB100",
      remote_host: "192.168.1.101",
      ssh_user: "root",
      role: "承载 OpenClaw Agent 生成/调用的 TypeScript 控制代码，通过 RS485/Modbus 控制外设。",
    },
    capabilities: [
      "读取 WS105/WS115 RS485 温湿度传感器，返回温度、湿度、端口、地址、耗时和执行证据。",
      "控制 YX75R-RYG 三色声光报警器：红灯、黄灯、绿灯、关灯、慢闪、爆闪。",
      "触发独立声警报/蜂鸣器播放通道，也能做红灯声光报警。",
      "执行温度阈值联动：先读温度，再按超过/低于阈值自动控制灯光和警报。",
      "执行 JHB100 SSH、串口、RS485 A/B、CRC、地址和供电相关排障。",
      "检索 JHB100 手册、温湿度传感器图集、三色灯图集、接线参考图和 SSCOM/MobaXterm 调试资料。",
      "导出 logs/dialogue.jsonl 和 HTML 历史证据报告，便于比赛验收追溯。",
    ],
    hardware: {
      sensor: {
        model: sensor?.model ?? "WS105 / WS115 RS485 屏显温湿度传感器",
        protocol: sensor?.protocol ?? "Modbus RTU",
        baud: sensor?.default_baud ?? 9600,
        serial: sensor?.serial ?? { interface: "RS485", format: "8N1" },
        wiring: sensor?.wiring ?? { red: "VIN/VCC", black: "GND", yellow: "485A", white: "485B" },
      },
      tricolor_light: {
        model: light?.model ?? "YX75R-RYG 声光报警器",
        protocol: light?.protocol ?? "Modbus RTU",
        baud: light?.default_baud ?? 9600,
        address: light?.default_address ?? "0x01",
        supported_colors: ["red", "yellow", "green", "off"],
        unsupported_colors: ["blue"],
        sound_alarm: light?.sound_alarm ?? { has_independent_buzzer: true },
      },
    },
    example_instructions: [
      "读取当前温湿度",
      "三色灯变红",
      "绿色闪烁 5 次",
      "让第 2 首警报声响 2 秒",
      "温度超过 25°C 时三色灯变红并报警，否则变绿",
      "帮我查 JHB100 接线图",
      "导出对话和执行历史",
    ],
    limitations: [
      "当前三色灯只支持红、黄、绿和关闭，不支持蓝灯。",
      "sim/mock 只能作为仿真证据，不能冒充真实硬件结果。",
      "MobaXterm 和 SSCOM 是 Windows 外部调试资料，在当前 Mac 工作区中不是可直接执行的控制工具。",
    ],
    sources: [
      "config/hardware.json",
      "openclaw/tools.catalog.json",
      "openclaw/system-prompt.md",
      "skills/industrial-control-board/SKILL.md",
      "openclaw/resources/attachment-index.json",
    ],
  };
}

export function hardwareKnowledgeLookup(query: string): JsonRecord {
  const attachmentIndex = readJson<{
    total_files: number;
    groups: Array<{ id: string; title: string; kind: string; purpose: string; files: string[] }>;
  }>("openclaw/resources/attachment-index.json");
  const toolsCatalog = readJson<{ groups: Array<{ id: string; label: string; tools: Array<JsonRecord> }> }>("openclaw/tools.catalog.json");
  const hardware = readJson<JsonRecord>("config/hardware.json");
  const capabilityQuery = isCapabilityQuery(query);
  const topics = queryTopics(query);

  let matchedGroups = attachmentIndex.groups
    .map((group) => ({
      ...group,
      score: scoreText(query, `${group.id} ${group.title} ${group.kind} ${group.purpose} ${group.files.join(" ")}`),
    }))
    .filter((group) => group.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 6);

  if (capabilityQuery) {
    const capabilityGroupIds = new Set([
      "jhb100_user_guide",
      "temperature_humidity_sensor_docs",
      "tricolor_light_docs",
      "board_wiring_reference",
      "windows_debug_tools",
    ]);
    matchedGroups = attachmentIndex.groups
      .filter((group) => capabilityGroupIds.has(group.id))
      .map((group) => ({ ...group, score: 30 }))
      .concat(matchedGroups.filter((group) => !capabilityGroupIds.has(group.id)))
      .slice(0, 6);
  }

  const catalogTools: JsonRecord[] = toolsCatalog.groups.flatMap((group) =>
    group.tools.map((tool) => ({ group: group.id, groupLabel: group.label, ...(tool as JsonRecord) })),
  );

  let matchedTools: JsonRecord[] = catalogTools
    .map((tool) => ({
      ...tool,
      score: scoreText(query, `${tool.id ?? ""} ${tool.label ?? ""} ${tool.description ?? ""}`),
    }))
    .filter((tool) => tool.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 10);

  if (capabilityQuery) {
    const capabilityToolIds = [
      "read_temperature_humidity",
      "set_rgb_light",
      "blink_rgb_light",
      "trigger_alarm",
      "temperature_condition_control",
      "board_doctor",
      "serial_doctor",
      "export_dialogue_history",
      "hardware_knowledge_lookup",
      "open_attachment_resource",
    ];
    const byId = new Map(catalogTools.map((tool) => [String(tool.id), tool]));
    const prioritizedTools: JsonRecord[] = capabilityToolIds.map((id, index) => ({ ...(byId.get(id) ?? { id }), score: 100 - index }));
    matchedTools = [...prioritizedTools, ...matchedTools.filter((tool) => !capabilityToolIds.includes(String(tool.id)))].slice(0, 10);
  }

  return {
    ok: true,
    action: "resource_lookup",
    query,
    query_type: capabilityQuery ? "capability_overview" : "targeted_lookup",
    topics,
    total_attachment_files: attachmentIndex.total_files,
    capability_summary: capabilitySummary(hardware),
    answer_sections: buildAnswerSections(query, hardware),
    matched_groups: matchedGroups,
    matched_tools: matchedTools,
    hardware_summary: {
      board: (hardware.contest as JsonRecord | undefined)?.board ?? "JHB100",
      sensor: (hardware.sensor as JsonRecord | undefined)?.model ?? "WS105/WS115",
      tricolor_light: (hardware.tricolor_light as JsonRecord | undefined)?.model ?? "YX75R-RYG",
    },
    indexes: {
      tools_catalog: "openclaw/tools.catalog.json",
      attachment_index: "openclaw/resources/attachment-index.json",
      software_attachments: "openclaw/resources/software_attachments",
    },
  };
}

function catalog(): JsonRecord {
  return {
    ok: true,
    action: "tools_catalog",
    tools_catalog: readJson("openclaw/tools.catalog.json"),
    attachment_index: readJson("openclaw/resources/attachment-index.json"),
  };
}

function main(): number {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = args.command === "lookup" ? hardwareKnowledgeLookup(args.query) : catalog();
    console.log(JSON.stringify(result));
    return 0;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, action: "openclaw_tools_error", error: error instanceof Error ? error.message : String(error) }));
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}
