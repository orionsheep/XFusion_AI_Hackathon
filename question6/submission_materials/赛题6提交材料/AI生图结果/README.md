# AI 生图结果

本目录用于存放 gpt-image-2 生成的 PNG 效果图。

说明：

- 主交付物仍以 `示意图生成结果` 中的可编辑 SVG 为准。
- 图形化界面中，Image2 只会在 SVG 生成成功后，由用户手动点击“生成图片”触发。
- 批处理使用 `--with-image` 时会把 PNG 写入本目录或 `--image-output` 指定目录。
- 比赛版本已内置 Image2 Key，`JMRAI_API_KEY` 或 `IMAGE_API_KEY` 仅作为覆盖项。

示例：

```powershell
cd "E:\赛题6\赛题6提交材料\图形化系统界面"
bun batch.ts --input "完整集dataset目录" --output "E:\赛题6\赛题6提交材料\示意图生成结果" --with-image --image-output "E:\赛题6\赛题6提交材料\AI生图结果"
```
