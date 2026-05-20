# 赛题6 AI自动生成示意图

本仓库包含 AI Hackathon 2026 决赛赛题 6 的本地原型、公开样例材料、D2 增强渲染输出、`gpt-image-2` 生图接口适配和最终提交包。运行时采用 Bun，项目源码已迁移为 TypeScript。

## 快速运行

图形化界面：

```powershell
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun install
$env:KIMI_API_KEY="你的比赛 API Key"
$env:KIMI_BASE_URL="http://218.28.9.108:50053/v1"
$env:KIMI_MODEL="kimi-k2.6"
bun run serve
```

浏览器打开 `http://localhost:4173`。推荐用 Bun 本地服务演示，因为 GUI 支持上传 `.txt`、`.pdf`、`.docx` 并由本地后端抽取文本。主画布会先调用 Kimi K2.6 做文档理解和结构规划，再渲染可编辑 SVG；生成后可下载本地 SVG、由 SVG 栅格化得到的 PNG，以及由 SVG 转换出的可编辑 PPTX；如启用 `gpt-image-2` 生图，生成的 PNG 也可单独下载。

批量生成 D2 增强 SVG：

```powershell
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun install
bun batch.ts --input "完整集dataset目录" --output "E:\赛题6\赛题6提交材料\示意图生成结果" --renderer d2 --d2-output "E:\赛题6\赛题6提交材料\D2源文件"
```

同步调用图片生成接口：

```powershell
$env:JMRAI_API_KEY="你的 API Key"
bun batch.ts --input "完整集dataset目录" --output "E:\赛题6\赛题6提交材料\示意图生成结果" --renderer d2 --d2-output "E:\赛题6\赛题6提交材料\D2源文件" --with-image --image-output "E:\赛题6\赛题6提交材料\AI生图结果"
```

## 目录

- `赛题6 AI自动生成示意图_样例集/`：官方公开样例和赛题资料。
- `赛题6提交材料/`：可提交材料目录。
- `赛题6提交材料.zip`：当前打包版本。
- `赛题6提交材料/图形化系统界面/`：GUI、TXT/PDF/DOCX 文本抽取、批处理、D2 渲染器、图片接口适配和测试。
- `赛题6提交材料/技术说明文档/`：技术说明和开源方案调研。

## 安全

仓库不包含 API Key。Kimi 主链路密钥通过服务端环境变量 `KIMI_API_KEY` 提供；图片接口密钥通过 GUI 密码框或 `JMRAI_API_KEY` 环境变量提供。

## Kimi K2.6 Agent 主链路

主画布生成现在优先调用赛题提供的 OpenAI-compatible 模型接口，而不是只用本地固定模板：

```powershell
$env:KIMI_API_KEY="你的比赛 API Key"
$env:KIMI_BASE_URL="http://218.28.9.108:50053/v1"
$env:KIMI_MODEL="kimi-k2.6"
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun run serve
```

点击“生成”后，后端会执行“文档理解 → 结构规划 → JSON 修复 → SVG 渲染”。如果模型不可达或密钥缺失，主界面会明确显示 `Kimi 未调用成功`，不会再静默回退到固定本地模板。API Key 只从环境变量读取，不写入源码、不进入浏览器 localStorage。

批处理 AI 模式：

```powershell
bun batch.ts --input "完整集dataset目录" --output "E:\赛题6\赛题6提交材料\示意图生成结果" --ai --model kimi-k2.6 --concurrency 2
```

批处理如需在模型失败时继续输出兜底 SVG，可追加 `--fallback`。
