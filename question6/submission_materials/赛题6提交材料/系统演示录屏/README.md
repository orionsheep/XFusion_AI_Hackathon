# 系统演示录屏说明

录屏文件请放在本目录下。建议录制完整流程，作为现场演示异常时的备选评估依据。

## 建议录制流程

1. 启动服务：

```powershell
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun run serve
```

2. 打开 `http://127.0.0.1:4173/`。
3. 选择或粘贴一个描述样例，点击“生成”。
4. 展示页面中的输入内容、生成流程、模型状态、SVG 预览、图类型和耗时。
5. 展示 SVG 生成成功后，“下载 SVG”“下载 PNG”“下载 PPTX”按钮可用。
6. 在“AI 生图结果”区域手动点击“生成图片”，展示 gpt-image-2 是 SVG 成功后的独立手动步骤，不会在 SVG 生成后自动触发。
7. Image2 成功后展示 PNG 预览和“下载图片”按钮；如接口较慢，可说明 Image2 不影响主 SVG/PPTX 交付。
8. 切换到 OODA、Robust GNN 或 Waterfall 样例再生成一次，展示系统不是固定单样例页面。
9. 终端演示批处理命令：

```powershell
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun batch.ts --input "完整集dataset目录" --output "E:\赛题6\赛题6提交材料\示意图生成结果" --ai --model kimi-k2.6 --kimi-base-url "http://218.28.9.108:50053/v1" --concurrency 2
```

## 关键口径

- 主交付物是可编辑 SVG/PPTX，不是 Image2 位图。
- Kimi K2.6 是默认主模型，DeepSeek V4 Flash 不在默认链路中。
- 比赛版本已内置 Kimi Key 和 Image2 Key，现场无需在前端输入卡密。
- 批处理 AI 失败默认返回非 0 退出码，避免把失败兜底误判为成功。
- 如确需兜底批次，可显式添加 `--fallback`。
