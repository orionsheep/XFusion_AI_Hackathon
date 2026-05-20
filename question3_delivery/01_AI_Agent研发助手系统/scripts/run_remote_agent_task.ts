import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

interface RemoteArgs {
  host: string;
  user: string;
  remoteDir: string;
  taskArgs: string[];
}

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

function parseArgs(argv: string[]): RemoteArgs {
  const separator = argv.indexOf("--");
  const ownArgs = separator >= 0 ? argv.slice(0, separator) : argv;
  const taskArgs = separator >= 0 ? argv.slice(separator + 1) : [];
  const args: RemoteArgs = {
    host: "192.168.1.101",
    user: "root",
    remoteDir: "/tmp/openclaw-industrial-agent",
    taskArgs,
  };

  for (let index = 0; index < ownArgs.length; index += 1) {
    const token = ownArgs[index];
    if (token === "--host") {
      args.host = ownArgs[++index] ?? args.host;
    } else if (token === "--user") {
      args.user = ownArgs[++index] ?? args.user;
    } else if (token === "--remote-dir") {
      args.remoteDir = ownArgs[++index] ?? args.remoteDir;
    }
  }

  if (args.taskArgs.length === 0) {
    throw new Error(
      "usage: run_remote_agent_task --host 192.168.1.101 --user root -- read --port /dev/ttyUSB0 --baud 9600",
    );
  }
  return args;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function run(command: string, args: string[]): void {
  const completed = spawnSync(command, args, { stdio: "inherit" });
  if (completed.status !== 0) {
    throw new Error(`${command} exited with ${completed.status ?? completed.error?.message ?? "unknown error"}`);
  }
}

function remoteCommandOk(target: string, command: string): boolean {
  const completed = spawnSync("ssh", [target, command], { stdio: "ignore" });
  return completed.status === 0;
}

function main(): number {
  try {
    const root = findRoot(__dirname);
    const args = parseArgs(process.argv.slice(2));
    const target = `${args.user}@${args.host}`;
    const localTask = path.join(root, "dist-js", "generated", "current_task.js");
    const localRuntime = path.join(root, "dist-js", "scripts", "hardware_runtime.js");
    const localPythonTask = path.join(root, "scripts", "remote_python_agent.py");
    const remoteDist = `${args.remoteDir}/dist-js`;
    const remoteTask = `${remoteDist}/generated/current_task.js`;
    const remoteRuntime = `${remoteDist}/scripts/hardware_runtime.js`;
    const remotePythonTask = `${args.remoteDir}/remote_python_agent.py`;

    run("ssh", [target, `mkdir -p ${shellQuote(args.remoteDir)}`]);
    if (remoteCommandOk(target, "command -v node >/dev/null 2>&1")) {
      run("ssh", [target, `mkdir -p ${shellQuote(`${remoteDist}/generated`)} ${shellQuote(`${remoteDist}/scripts`)}`]);
      run("scp", [localTask, `${target}:${remoteTask}`]);
      run("scp", [localRuntime, `${target}:${remoteRuntime}`]);
      run("ssh", [target, ["node", shellQuote(remoteTask), ...args.taskArgs.map(shellQuote)].join(" ")]);
    } else if (remoteCommandOk(target, "command -v python3 >/dev/null 2>&1")) {
      run("scp", [localPythonTask, `${target}:${remotePythonTask}`]);
      run("ssh", [target, ["python3", shellQuote(remotePythonTask), ...args.taskArgs.map(shellQuote)].join(" ")]);
    } else {
      throw new Error("remote board has neither node nor python3");
    }
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}
