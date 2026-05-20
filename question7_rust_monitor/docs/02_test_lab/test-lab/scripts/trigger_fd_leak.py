#!/usr/bin/env python3
import argparse
import os
import subprocess
import sys
import time
from pathlib import Path


LAB_ROOT = Path(__file__).resolve().parents[1]
LOG_DIR = LAB_ROOT / "logs"
LOG_FILE = LOG_DIR / "fd_leak.log"


class Tee:
    def __init__(self, *streams):
        self.streams = streams

    def write(self, data):
        for stream in self.streams:
            stream.write(data)
            stream.flush()

    def flush(self):
        for stream in self.streams:
            stream.flush()


def parse_args():
    parser = argparse.ArgumentParser(description="Open many files and hold descriptors")
    parser.add_argument("--count", type=int, default=5000)
    parser.add_argument("--duration", type=int, default=60)
    parser.add_argument("--dir", default="/tmp/sysmonitor-fd-leak")
    return parser.parse_args()


def proc_fd_count(pid):
    return len(os.listdir(f"/proc/{pid}/fd"))


def lsof_count(pid):
    try:
        result = subprocess.run(["lsof", "-p", str(pid)], check=False, text=True, capture_output=True)
        if result.returncode == 0:
            return max(0, len(result.stdout.splitlines()) - 1)
    except FileNotFoundError:
        return None
    return None


def main():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a", encoding="utf-8") as log:
        sys.stdout = Tee(sys.stdout, log)
        sys.stderr = Tee(sys.stderr, log)
        args = parse_args()
        if args.count < 1 or args.duration < 1:
            print("--count and --duration must be positive", file=sys.stderr)
            return 2

        target_dir = Path(args.dir).resolve()
        target_dir.mkdir(parents=True, exist_ok=True)
        handles = []
        pid = os.getpid()
        print(f"[{time.strftime('%Y-%m-%dT%H:%M:%S%z')}] pid={pid} count={args.count} duration={args.duration}s dir={target_dir}")
        try:
            for index in range(args.count):
                path = target_dir / f"fd_{index}.log"
                handle = path.open("a", encoding="utf-8")
                handle.write("held by trigger_fd_leak.py\n")
                handle.flush()
                handles.append(handle)
                if (index + 1) % 500 == 0:
                    print(f"opened {index + 1} files; /proc fd count={proc_fd_count(pid)}")
        except OSError as exc:
            print(f"stopped opening files after {len(handles)} handles: {exc}", file=sys.stderr)

        print(f"/proc/{pid}/fd count={proc_fd_count(pid)}")
        count = lsof_count(pid)
        if count is not None:
            print(f"lsof descriptor count={count}")
        else:
            print("lsof count unavailable")
        time.sleep(args.duration)
        print("closing files")
        for handle in handles:
            handle.close()
        print(f"closed; /proc fd count={proc_fd_count(pid)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

