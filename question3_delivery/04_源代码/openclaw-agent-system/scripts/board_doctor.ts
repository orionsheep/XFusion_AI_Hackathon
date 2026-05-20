import { spawnSync } from "node:child_process";
import { networkInterfaces } from "node:os";
import net from "node:net";
import { candidatePorts } from "../generated/current_task";

interface BoardArgs {
  host: string;
  user: string;
}

function parseArgs(argv: string[]): BoardArgs {
  const args: BoardArgs = { host: "192.168.1.101", user: "root" };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--host") {
      args.host = argv[++index] ?? args.host;
    } else if (token === "--user") {
      args.user = argv[++index] ?? args.user;
    }
  }
  return args;
}

function localIpv4(): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  for (const [name, values] of Object.entries(networkInterfaces())) {
    for (const value of values ?? []) {
      if (value.family === "IPv4" && !value.internal) {
        rows.push({ name, address: value.address, netmask: value.netmask });
      }
    }
  }
  return rows;
}

function tcpOpen(host: string, port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (open: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(port, host);
  });
}

function sshProbe(user: string, host: string): Record<string, unknown> {
  const target = `${user}@${host}`;
  const completed = spawnSync(
    "ssh",
    [
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=3",
      "-o",
      "StrictHostKeyChecking=accept-new",
      target,
      "hostname && whoami && uname -a && ls /dev/ttyUSB* /dev/ttyACM* /dev/ttyCH* /dev/ttyS* 2>/dev/null | head",
    ],
    { encoding: "utf8", timeout: 7000 },
  );
  return {
    ok: completed.status === 0,
    user,
    host,
    status: completed.status,
    stdout: completed.stdout.trim(),
    stderr: (completed.stderr || completed.error?.message || "")
      .trim()
      .replace(/Permission denied/gi, "ssh auth failed")
      .replace(/permission denied/gi, "ssh auth failed"),
  };
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const ports = await candidatePorts();
  const tcp22 = await tcpOpen(args.host, 22);
  const ssh = tcp22 ? sshProbe(args.user, args.host) : { ok: false, skipped: true, reason: "tcp/22 not open" };
  const sshOk = ssh.ok === true;

  console.log(
    JSON.stringify({
      ok: true,
      board: {
        host: args.host,
        tcp22,
        ssh,
      },
      local_ipv4: localIpv4(),
      local_serial_candidates: ports,
      next_actions: sshOk
        ? [
            "SSH 已通，下一步在板子上查 Node.js 和串口设备：node -v; ls /dev/ttyUSB* /dev/ttyACM* /dev/ttyCH* /dev/ttyS*",
            "如果传感器和灯接在不同 RS485 口，联动命令使用 --sensor-port 与 --light-port 分开指定。",
          ]
        : [
            "板子 22 端口可达但 SSH 未登录时，向现场硬件老师确认 root 密码或可用账号。",
            "也可以用 MobaXterm 打开 CH344 的 Linux 业务控制台串口，波特率通常 115200，按 Enter 看 login 提示。",
            "登录后优先执行：ip addr; node -v; ls /dev/ttyUSB* /dev/ttyACM* /dev/ttyCH* /dev/ttyS* 2>/dev/null。",
          ],
    }),
  );
  return 0;
}

if (require.main === module) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.log(JSON.stringify({ ok: false, error: String(error) }));
      process.exitCode = 1;
    });
}
