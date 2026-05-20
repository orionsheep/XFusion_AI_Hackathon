# HyperFrames 启用记录（本地）

## 下载位置
- 仓库目录：`E:\赛题6\hyperframes`
- 示例输出：`E:\赛题6\hyperframes-demo\out.mp4`

## 本机验证结果
- `bun run --filter @hyperframes/cli dev -- --help`：通过
- `bun run --filter @hyperframes/cli dev -- doctor`：通过（FFmpeg、FFprobe、Chrome 可用）
- 实际渲染：通过（3s 示例输出 MP4）

## 可复用命令
```powershell
cd E:\赛题6\hyperframes
bun install --ignore-scripts
bun run build:hyperframes-runtime
bun run --filter @hyperframes/studio build
bun run --filter @hyperframes/cli dev -- doctor
```

## 最小渲染（已验证）
```powershell
# 1) 准备项目目录（含 index.html）
# 2) 渲染
bun run --filter @hyperframes/cli dev -- render "E:\赛题6\hyperframes-demo" --output "E:\赛题6\hyperframes-demo\out.mp4" --quality draft --workers 1
```

## 备注
- 直接执行 `hyperframes init` 在该源码 checkout 环境下返回 code 9（无日志），因此本次采用“手工最小模板 + render”方式完成启用验证。
- 不影响核心能力（preview/render/doctor）使用。
