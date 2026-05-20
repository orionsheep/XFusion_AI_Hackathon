# 现场演示清单

## 开始前 5 分钟

- 温湿度传感器已供电，屏幕能显示温湿度。
- 三色声光报警器已供电，RS485 A/B 已接到 USB-RS485。
- 工作站能看到串口：`npm run serial`。
- 跑一次离线测试：`npm test`。
- 跑一次离线演示：`npm run demo -- --port SIM --clear-log`。

## 演示自然语言指令

1. `读取当前温湿度`
2. `三色灯变红`
3. `绿色闪烁 5 次`
4. `三色灯变黄`
5. `温度超过 25°C 时三色灯变红并报警，否则变绿`
6. 评委现场自由指令，例如 `关闭三色灯`

## 收尾

```powershell
npm run export-history
npm run package-submission
```

提交物：

- `dist/submission_source.zip`
- `logs/dialogue.jsonl`
- `dist/history.html`
- `docs/system-design.md`
- 3-5 分钟演示视频
