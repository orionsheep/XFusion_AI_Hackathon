# 招投标信息聚合工具

黑客松赛题 1 项目：本地可运行的招投标信息聚合工具，支持 CLI 与 FastAPI Web UI。

## 核心能力

- 自然语言解析：关键词、区域、时间范围、频率和发送时间。
- 多源抓取：中国政府采购网、中国招标投标公共服务平台、中国采购与招标网、剑鱼标讯登录态、采招网登录态等。
- 清洗去重：过滤噪声、按链接/标题相似度合并重复公告。
- Word 输出：生成 `{用户问题}_{时间}.docx`，包含来源状态、风险预警、公告明细和证据链接。
- 定时增量：APScheduler + SQLite 记录任务和已推送内容。
- Agent 增强：可选接入比赛 OpenAI 兼容模型 API，真实运行“意图解析、多源检索、字段抽取、质量复核、Word 成稿”5 段 Agent；失败自动回退。

## 仓库语言

GitHub Linguist 已配置为 TypeScript 展示，接口契约见 `types/contracts.ts`。运行时后端仍是 Python + FastAPI，Bun 作为统一任务入口。

## 快速启动

### Bun 入口（推荐）

本项目后端是 Python + FastAPI，不是 Node/NPM 后端；Bun 已配置为统一任务入口：

```powershell
cd E:\赛题1
bun run setup
bun run dev
```

常用命令：

```powershell
bun run test
bun run check
bun run doctor
bun run demo
bun run cli -- parse "最近3个月上海充电桩招标信息都有哪些"
```

### Python 入口

```powershell
cd E:\赛题1
python -m pip install -r requirements.txt
python main.py web --host 127.0.0.1 --port 8000
```

打开：

```text
http://127.0.0.1:8000
```

CLI 示例：

```powershell
python main.py run "最近12个月软件招标信息都有哪些"
```

运行体检：

```powershell
python main.py doctor
```

Web 页面也可以直接配置剑鱼登录态：打开工作台后点击“剑鱼登录态”，粘贴 Cookie 并保存即可写入本地 `config.local.json`。

## 模型 API

比赛模型 API Key 不写入提交内容。现场设置环境变量即可：

```powershell
$env:HACKATHON_API_KEY='粘贴比赛提供的API Key'
```

如果现场演示更想省事，也可以写入本地 `config.json` 或 `config.local.json`，这两个文件已在 `.gitignore` 中忽略：

```json
{
  "llm": {
    "enabled": true,
    "api_key": "粘贴比赛提供的API Key"
  }
}
```

默认模型为 `kimi-k2.6`。如现场网络或模型状态变化，可在本地 `config.json` 中切换到 `glm-5.1`、`qwen3.6-plus`、`deepseek-v4-pro` 或 `xfusion/DeepSeek-V4-Flash`。

模型启用后，每次生成 Word 会按 5 个 Agent 节点调用模型并写入 `AgentTrace`：四要素复核、来源覆盖复核、字段抽取、质量复核、报告级洞察。未配置 Key 或模型异常时，系统继续使用规则解析、来源抓取和 Word 模板生成，不阻断交付。

更多说明见：

- `操作文档.md`
- `详设文档.md`
- `Agent提示词工程与开源调研.md`
