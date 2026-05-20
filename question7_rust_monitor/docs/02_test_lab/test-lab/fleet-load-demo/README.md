# 集群轻量负载演示台

这个工具用于现场演示监控仪表盘的动态效果。它只生成受控的小负载，默认不会调用原来 `test-lab/scripts` 里的重型压测脚本。

## 本机启动

```bash
cd /home/xfusion/rust-sysmonitor-work/test-lab/fleet-load-demo
python3 load_demo.py
```

打开：

```text
http://127.0.0.1:18088/
```

## 默认安全上限

- 单次任务最长 300 秒
- 同时最多 3 个任务
- CPU 最多 2 个 worker，单 worker 占空比最多 45%
- 内存默认最多 512MB，并且会按当前可用内存再降一档
- 磁盘默认最多 256MB，只写 `fleet-load-demo/runtime`
- 绑定到非本机地址时必须配置 token

页面参数填得过高时，后端会自动压到上限。

即使命令行手动调高参数，程序仍有硬上限：CPU worker 不超过 4、CPU 单 worker 占空比不超过 95%、内存不超过 2048MB、磁盘临时写入不超过 1024MB。

多 VM 演示时推荐在 VM agent 上显式设置：

```bash
python3 load_demo.py --host 0.0.0.0 --port 1333 --max-cpu-percent 90 --max-cpu-workers "$(nproc)"
```

## 多节点用法

在每台被演示的 VM 或服务器上启动 agent：

```bash
export LOAD_DEMO_TOKEN='change-this-token'
cd /home/xfusion/rust-sysmonitor-work/test-lab/fleet-load-demo
python3 load_demo.py --host 0.0.0.0 --port 18088 --token "$LOAD_DEMO_TOKEN"
```

在控制节点复制示例目标文件：

```bash
cp targets.example.json targets.json
```

把 `targets.json` 里的 IP 改成各 VM 地址，并确保控制节点环境变量里有同一个 token：

```bash
export LOAD_DEMO_TOKEN='change-this-token'
python3 load_demo.py
```

然后在页面选择目标节点，点击任务按钮即可。

## 停止

页面里可以停止选中节点或停止本机任务。命令行兜底：

```bash
pkill -f '/fleet-load-demo/load_demo.py'
```
