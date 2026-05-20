# JHB100 现场硬件联调速查

## 当前已确认

- 电脑以太网：`192.168.1.100/24`
- JHB100：`192.168.1.101`
- SSH 端口：`192.168.1.101:22` 已通
- 当前阻塞点：`root@192.168.1.101` 需要账号密码或密钥，尚未登录成功
- Windows 侧 CH344 候选串口：`COM9`、`COM10`、`COM11`、`COM12`

## 每次上场前先跑

```powershell
cd E:\赛题三
npm run board -- --host 192.168.1.101 --user root
npm run serial
npm test
```

`npm run board` 的判断方式：

- `tcp22: true`：网线和 IP 没问题。
- `ssh.ok: false` 且提示 `ssh auth failed`：只差账号密码，不是代码问题。
- `tcp22: false`：检查电脑以太网是否还是 `192.168.1.100/24`，板子是否还是 `192.168.1.101`。

## 拿到 SSH 后在板子上查

```sh
whoami
hostname
uname -a
node -v
ls /dev/ttyUSB* /dev/ttyACM* /dev/ttyCH* /dev/ttyS* 2>/dev/null
```

如果 `node -v` 有版本号，就可以直接从电脑上传并远程执行生成代码。

## 远程执行 TypeScript 生成代码

读取温湿度：

```powershell
npm run remote -- --host 192.168.1.101 --user root -- read --port /dev/ttyUSB0 --baud 9600 --sensor-addr AUTO
```

控制三色灯：

```powershell
npm run remote -- --host 192.168.1.101 --user root -- light --port /dev/ttyUSB0 --baud 9600 --color red --mode steady --light-addr 0xFF
npm run remote -- --host 192.168.1.101 --user root -- light --port /dev/ttyUSB0 --baud 9600 --color off --light-addr 0xFF
```

如果传感器和三色灯在不同 RS485 口，联动用两个端口：

```powershell
npm run remote -- --host 192.168.1.101 --user root -- link --sensor-port /dev/ttyUSB0 --light-port /dev/ttyUSB1 --threshold 25 --above red --else green --alarm true --once
```

## 如果 SSH 账号还没拿到

用 MobaXterm 或串口工具打开 CH344 控制台串口，优先试 `COM9`、`COM10`、`COM11`、`COM12`，波特率 `115200`，按回车看是否出现 Linux 登录提示。

登录后如果没有 IP：

```sh
ip addr add 192.168.1.101/24 dev eth1
ip link set eth1 up
```

## 端口不确定时

先在板子上列设备：

```sh
ls /dev/ttyUSB* /dev/ttyACM* /dev/ttyCH* /dev/ttyS* 2>/dev/null
```

再逐个试读：

```powershell
npm run remote -- --host 192.168.1.101 --user root -- read --port /dev/ttyUSB0 --baud 9600 --sensor-addr AUTO
npm run remote -- --host 192.168.1.101 --user root -- read --port /dev/ttyUSB1 --baud 9600 --sensor-addr AUTO
```

无响应时，现场优先检查：A/B 是否接反、电源是否 12V、GND 是否共地、串口是否被 MobaXterm/SSCOM 占用。
