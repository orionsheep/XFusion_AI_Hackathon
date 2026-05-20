#!/usr/bin/env python3
import argparse
import os
import sys
import threading
import time
from pathlib import Path


LAB_ROOT = Path(__file__).resolve().parents[1]
LOG_DIR = LAB_ROOT / "logs"
LOG_FILE = LOG_DIR / "thread_storm.log"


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
    parser = argparse.ArgumentParser(description="Create many sleeping threads")
    parser.add_argument("--threads", type=int, default=500)
    parser.add_argument("--duration", type=int, default=60)
    return parser.parse_args()


def worker(stop_at):
    while time.time() < stop_at:
        time.sleep(1)


def main():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a", encoding="utf-8") as log:
        sys.stdout = Tee(sys.stdout, log)
        sys.stderr = Tee(sys.stderr, log)
        args = parse_args()
        if args.threads < 1 or args.duration < 1:
            print("--threads and --duration must be positive", file=sys.stderr)
            return 2

        pid = os.getpid()
        stop_at = time.time() + args.duration
        threads = []
        print(f"[{time.strftime('%Y-%m-%dT%H:%M:%S%z')}] pid={pid} target_threads={args.threads} duration={args.duration}s")
        print(f"inspect with: grep '^Threads:' /proc/{pid}/status")
        try:
            for index in range(args.threads):
                thread = threading.Thread(target=worker, args=(stop_at,), name=f"xmon-thread-{index}")
                thread.start()
                threads.append(thread)
                if (index + 1) % 50 == 0:
                    print(f"started {index + 1} threads")
        except RuntimeError as exc:
            print(f"stopped creating threads after {len(threads)} threads: {exc}", file=sys.stderr)

        while time.time() < stop_at:
            try:
                fd_count = len(os.listdir(f"/proc/{pid}/task"))
                print(f"current task count={fd_count}")
            except OSError as exc:
                print(f"could not read task count: {exc}", file=sys.stderr)
            time.sleep(min(10, max(1, args.duration)))

        for thread in threads:
            thread.join(timeout=1)
        print("thread storm finished")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

