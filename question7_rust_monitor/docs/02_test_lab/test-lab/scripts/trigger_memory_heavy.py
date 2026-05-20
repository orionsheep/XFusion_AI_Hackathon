#!/usr/bin/env python3
import argparse
import gc
import os
import sys
import time
from pathlib import Path


LAB_ROOT = Path(__file__).resolve().parents[1]
LOG_DIR = LAB_ROOT / "logs"
LOG_FILE = LOG_DIR / "memory_heavy.log"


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
    parser = argparse.ArgumentParser(description="Controlled memory pressure for sysmonitor tests")
    parser.add_argument("--gb", type=float, default=8.0, help="GB to allocate, default 8")
    parser.add_argument("--duration", type=int, default=60, help="seconds to hold memory, default 60")
    parser.add_argument("--step-mb", type=int, default=256, help="MB per allocation step, default 256")
    parser.add_argument("--touch", action=argparse.BooleanOptionalAction, default=True, help="touch pages to force commit")
    return parser.parse_args()


def touch_block(block, page_size):
    for index in range(0, len(block), page_size):
        block[index] = 1
    if block:
        block[-1] = 1


def main():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a", encoding="utf-8") as log:
        sys.stdout = Tee(sys.stdout, log)
        sys.stderr = Tee(sys.stderr, log)
        args = parse_args()

        if args.gb <= 0 or args.duration <= 0 or args.step_mb <= 0:
            print("--gb, --duration and --step-mb must be positive", file=sys.stderr)
            return 2

        target_bytes = int(args.gb * 1024 * 1024 * 1024)
        step_bytes = args.step_mb * 1024 * 1024
        page_size = os.sysconf("SC_PAGE_SIZE")
        blocks = []
        allocated = 0

        print(f"[{time.strftime('%Y-%m-%dT%H:%M:%S%z')}] pid={os.getpid()} target={args.gb}GB duration={args.duration}s step={args.step_mb}MB touch={args.touch}")
        try:
            while allocated < target_bytes:
                size = min(step_bytes, target_bytes - allocated)
                block = bytearray(size)
                if args.touch:
                    touch_block(block, page_size)
                blocks.append(block)
                allocated += size
                print(f"allocated {allocated / (1024 ** 3):.2f}GB / {args.gb:.2f}GB")
            print(f"holding allocated memory for {args.duration}s")
            time.sleep(args.duration)
        except MemoryError:
            print(f"MemoryError after allocating {allocated / (1024 ** 3):.2f}GB", file=sys.stderr)
        finally:
            print("releasing memory")
            blocks.clear()
            gc.collect()
            print("done")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

