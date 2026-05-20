import { existsSync } from "node:fs";
import path from "node:path";
import { candidatePorts, serialPortPackageAvailable } from "../generated/current_task";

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

async function main(): Promise<number> {
  const root = findRoot(__dirname);
  const ports = await candidatePorts();
  const serialportAvailable = await serialPortPackageAvailable();
  console.log(
    JSON.stringify({
      ok: true,
      serialport: {
        available: serialportAvailable,
        package: "serialport",
      },
      candidate_ports: ports,
      hint:
        process.platform === "win32"
          ? "优先试 USB-Enhanced-SERIAL 对应的 COM 口；蓝牙串口通常不是本题硬件。"
          : "优先试 /dev/ttyUSB*、/dev/ttyACM*、/dev/ttyCH*；如果没有 serialport 包，会自动退回 stty+设备文件。",
      root,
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
