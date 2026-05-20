#!/usr/bin/env python3
import argparse
import json
import multiprocessing as mp
import os
import signal
import socket
import sys
import threading
import time
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from socketserver import ThreadingMixIn
from typing import Any, Dict, List, Optional, Tuple
from urllib import request as urlrequest


APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"
DEFAULT_RUNTIME_DIR = APP_DIR / "runtime"
DEFAULT_TARGETS_FILE = APP_DIR / "targets.json"

TASK_LOCK = threading.RLock()
TASKS = {}
EVENTS = []
EVENT_LIMIT = 200

CPU_SAMPLE_LOCK = threading.Lock()
LAST_CPU_SAMPLE = None

SERVER_CONFIG = None
TARGETS = []


class Caps(object):
    def __init__(
        self,
        max_duration_sec=300,
        max_active_tasks=3,
        max_cpu_workers=2,
        max_cpu_percent=45,
        max_memory_mb=512,
        max_disk_mb=256,
        max_http_qps=20,
        max_http_threads=4,
    ):
        self.max_duration_sec = max_duration_sec
        self.max_active_tasks = max_active_tasks
        self.max_cpu_workers = max_cpu_workers
        self.max_cpu_percent = max_cpu_percent
        self.max_memory_mb = max_memory_mb
        self.max_disk_mb = max_disk_mb
        self.max_http_qps = max_http_qps
        self.max_http_threads = max_http_threads

    def __repr__(self):
        return (
            "Caps(max_duration_sec={0.max_duration_sec}, max_active_tasks={0.max_active_tasks}, "
            "max_cpu_workers={0.max_cpu_workers}, max_cpu_percent={0.max_cpu_percent}, "
            "max_memory_mb={0.max_memory_mb}, max_disk_mb={0.max_disk_mb}, "
            "max_http_qps={0.max_http_qps}, max_http_threads={0.max_http_threads})"
        ).format(self)


class ServerConfig(object):
    def __init__(self, host, port, token, caps, runtime_dir, targets_file, hostname=None):
        self.host = host
        self.port = port
        self.token = token
        self.caps = caps
        self.runtime_dir = runtime_dir
        self.targets_file = targets_file
        self.hostname = hostname or socket.gethostname()


class LoadTask(object):
    def __init__(self, task_id, kind, label, started_at, duration_sec, params, stop_event, message=""):
        self.task_id = task_id
        self.kind = kind
        self.label = label
        self.started_at = started_at
        self.duration_sec = duration_sec
        self.params = params
        self.stop_event = stop_event
        self.processes = []
        self.status = "running"
        self.message = message
        self.ended_at = None

    def as_dict(self):
        now = time.time()
        elapsed = max(0.0, (self.ended_at or now) - self.started_at)
        remaining = 0.0 if self.ended_at else max(0.0, self.duration_sec - elapsed)
        alive = sum(1 for process in self.processes if process.is_alive())
        return {
            "id": self.task_id,
            "kind": self.kind,
            "label": self.label,
            "status": self.status,
            "message": self.message,
            "started_at": self.started_at,
            "ended_at": self.ended_at,
            "duration_sec": self.duration_sec,
            "elapsed_sec": round(elapsed, 1),
            "remaining_sec": round(remaining, 1),
            "params": self.params,
            "processes": len(self.processes),
            "alive_processes": alive,
        }


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def add_event(level: str, message: str, **extra: Any) -> None:
    event = {"time": now_iso(), "level": level, "message": message, **extra}
    with TASK_LOCK:
        EVENTS.append(event)
        if len(EVENTS) > EVENT_LIMIT:
            del EVENTS[: len(EVENTS) - EVENT_LIMIT]


def read_meminfo() -> Dict[str, float]:
    total_kb = 0
    available_kb = 0
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as handle:
            for line in handle:
                if line.startswith("MemTotal:"):
                    total_kb = int(line.split()[1])
                elif line.startswith("MemAvailable:"):
                    available_kb = int(line.split()[1])
    except OSError:
        return {"total_mb": 0, "available_mb": 0, "used_percent": 0}

    total_mb = total_kb / 1024
    available_mb = available_kb / 1024
    used_percent = 0 if total_mb <= 0 else (1 - available_mb / total_mb) * 100
    return {
        "total_mb": round(total_mb, 1),
        "available_mb": round(available_mb, 1),
        "used_percent": round(max(0.0, min(100.0, used_percent)), 1),
    }


def read_cpu_percent() -> float:
    global LAST_CPU_SAMPLE
    try:
        with open("/proc/stat", "r", encoding="utf-8") as handle:
            parts = handle.readline().split()[1:]
    except OSError:
        return 0.0

    values = [int(part) for part in parts[:8]]
    idle = values[3] + values[4]
    total = sum(values)

    with CPU_SAMPLE_LOCK:
        if LAST_CPU_SAMPLE is None:
            LAST_CPU_SAMPLE = (idle, total)
            return 0.0
        previous_idle, previous_total = LAST_CPU_SAMPLE
        LAST_CPU_SAMPLE = (idle, total)

    idle_delta = idle - previous_idle
    total_delta = total - previous_total
    if total_delta <= 0:
        return 0.0
    return round(max(0.0, min(100.0, (1 - idle_delta / total_delta) * 100)), 1)


def disk_metrics(path: Path) -> Dict[str, Any]:
    try:
        path.mkdir(parents=True, exist_ok=True)
        stat = os.statvfs(path)
        total = stat.f_blocks * stat.f_frsize
        available = stat.f_bavail * stat.f_frsize
        used_percent = 0 if total <= 0 else (1 - available / total) * 100
        return {
            "path": str(path),
            "total_mb": round(total / 1024 / 1024, 1),
            "available_mb": round(available / 1024 / 1024, 1),
            "used_percent": round(max(0.0, min(100.0, used_percent)), 1),
        }
    except OSError as exc:
        return {"path": str(path), "total_mb": 0, "available_mb": 0, "used_percent": 0, "error": str(exc)}


def clamp_int(value: Any, default: int, minimum: int, maximum: int) -> Tuple[int, bool]:
    changed = False
    try:
        number = int(value)
    except (TypeError, ValueError):
        number = default
        changed = True
    if number < minimum:
        return minimum, True
    if number > maximum:
        return maximum, True
    return number, changed


def effective_memory_cap(caps: Caps) -> int:
    mem = read_meminfo()
    available = int(mem.get("available_mb", 0))
    if available <= 0:
        return caps.max_memory_mb
    return max(32, min(caps.max_memory_mb, int(available * 0.20)))


def effective_disk_cap(config: ServerConfig) -> int:
    metrics = disk_metrics(config.runtime_dir)
    available = int(float(metrics.get("available_mb", 0) or 0))
    if available <= 0:
        return min(64, config.caps.max_disk_mb)
    return max(16, min(config.caps.max_disk_mb, int(available * 0.10)))


def normalize_params(kind: str, raw_params: Dict[str, Any], config: ServerConfig) -> Tuple[Dict[str, Any], List[str]]:
    caps = config.caps
    warnings = []
    params = {}

    duration, changed = clamp_int(raw_params.get("duration_sec"), 90, 5, caps.max_duration_sec)
    if changed:
        warnings.append(f"duration capped to {duration}s")
    params["duration_sec"] = duration

    if kind == "cpu":
        workers, changed = clamp_int(raw_params.get("workers"), 1, 1, caps.max_cpu_workers)
        if changed:
            warnings.append(f"cpu workers capped to {workers}")
        percent, changed = clamp_int(raw_params.get("percent"), 30, 5, caps.max_cpu_percent)
        if changed:
            warnings.append(f"cpu percent capped to {percent}%")
        params.update({"workers": workers, "percent": percent})
    elif kind == "memory":
        memory_cap = effective_memory_cap(caps)
        mb, changed = clamp_int(raw_params.get("mb"), 128, 32, memory_cap)
        if changed:
            warnings.append(f"memory capped to {mb}MB")
        params["mb"] = mb
    elif kind == "disk":
        disk_cap = effective_disk_cap(config)
        mb, changed = clamp_int(raw_params.get("mb"), 64, 16, disk_cap)
        if changed:
            warnings.append(f"disk write size capped to {mb}MB")
        params["mb"] = mb
    elif kind == "http":
        qps, changed = clamp_int(raw_params.get("qps"), 5, 1, caps.max_http_qps)
        if changed:
            warnings.append(f"http qps capped to {qps}")
        threads, changed = clamp_int(raw_params.get("threads"), 1, 1, caps.max_http_threads)
        if changed:
            warnings.append(f"http threads capped to {threads}")
        spin_ms, changed = clamp_int(raw_params.get("spin_ms"), 2, 0, 20)
        if changed:
            warnings.append(f"http cpu spin capped to {spin_ms}ms")
        params.update({"qps": qps, "threads": threads, "spin_ms": spin_ms})
    elif kind == "cpu_surge":
        default_workers = min(os.cpu_count() or 1, caps.max_cpu_workers)
        workers, changed = clamp_int(raw_params.get("workers"), default_workers, 1, caps.max_cpu_workers)
        if changed:
            warnings.append("cpu surge workers capped to {}".format(workers))
        percent, changed = clamp_int(raw_params.get("percent"), 90, 20, caps.max_cpu_percent)
        if changed:
            warnings.append("cpu surge percent capped to {}%".format(percent))
        params.update({"workers": workers, "percent": percent})
    elif kind == "mixed":
        memory_mb = min(128, effective_memory_cap(caps))
        disk_mb = min(64, effective_disk_cap(config))
        params.update(
            {
                "cpu_workers": 1,
                "cpu_percent": min(25, caps.max_cpu_percent),
                "memory_mb": max(32, memory_mb),
                "disk_mb": max(16, disk_mb),
                "http_qps": min(5, caps.max_http_qps),
                "http_threads": 1,
                "http_spin_ms": 2,
            }
        )
    else:
        raise ValueError(f"unsupported task kind: {kind}")

    return params, warnings


def cpu_worker(stop_event: Any, duration_sec: int, percent: int) -> None:
    deadline = time.monotonic() + duration_sec
    period = 0.20
    busy = period * (percent / 100)
    sleep_time = max(0.0, period - busy)
    value = 1.0

    while not stop_event.is_set() and time.monotonic() < deadline:
        busy_until = time.monotonic() + busy
        while not stop_event.is_set() and time.monotonic() < busy_until:
            value = (value * 1.000001 + 3.1415926) % 9973.0
        if sleep_time > 0:
            stop_event.wait(sleep_time)


def memory_worker(stop_event: Any, duration_sec: int, mb: int) -> None:
    deadline = time.monotonic() + duration_sec
    page_size = os.sysconf("SC_PAGE_SIZE")
    target = mb * 1024 * 1024
    step = 8 * 1024 * 1024
    blocks = []
    allocated = 0

    try:
        while allocated < target and not stop_event.is_set() and time.monotonic() < deadline:
            size = min(step, target - allocated)
            block = bytearray(size)
            for index in range(0, len(block), page_size):
                block[index] = 1
            blocks.append(block)
            allocated += size
            stop_event.wait(0.05)

        while not stop_event.is_set() and time.monotonic() < deadline:
            stop_event.wait(0.5)
    finally:
        blocks.clear()


def disk_worker(stop_event: Any, duration_sec: int, mb: int, runtime_dir: str, task_id: str) -> None:
    deadline = time.monotonic() + duration_sec
    directory = Path(runtime_dir)
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"load-demo-{task_id}.bin"
    chunk = b"\0" * (1024 * 1024)
    target = mb * 1024 * 1024

    try:
        while not stop_event.is_set() and time.monotonic() < deadline:
            written = 0
            with path.open("wb") as handle:
                while written < target and not stop_event.is_set() and time.monotonic() < deadline:
                    size = min(len(chunk), target - written)
                    handle.write(chunk[:size])
                    written += size
                    if written % (16 * 1024 * 1024) == 0:
                        handle.flush()
                        os.fsync(handle.fileno())
                        stop_event.wait(0.02)
                handle.flush()
                os.fsync(handle.fileno())

            if stop_event.is_set() or time.monotonic() >= deadline:
                break

            with path.open("rb") as handle:
                while handle.read(len(chunk)) and not stop_event.is_set() and time.monotonic() < deadline:
                    stop_event.wait(0.01)
            stop_event.wait(1.0)
    finally:
        try:
            path.unlink()
        except FileNotFoundError:
            pass


def http_worker(stop_event: Any, duration_sec: int, qps: int, spin_ms: int, port: int) -> None:
    deadline = time.monotonic() + duration_sec
    interval = 1 / max(1, qps)
    url = f"http://127.0.0.1:{port}/api/ping?spin_ms={spin_ms}"
    while not stop_event.is_set() and time.monotonic() < deadline:
        started = time.monotonic()
        try:
            with urlrequest.urlopen(url, timeout=2) as response:
                response.read(128)
        except Exception:
            stop_event.wait(min(1.0, interval))
        elapsed = time.monotonic() - started
        stop_event.wait(max(0.0, interval - elapsed))


def active_task_count() -> int:
    with TASK_LOCK:
        return sum(1 for task in TASKS.values() if task.status == "running")


def start_local_task(kind: str, raw_params: Dict[str, Any]) -> Dict[str, Any]:
    config = require_config()
    kind = str(kind or "").strip().lower()
    params, warnings = normalize_params(kind, raw_params or {}, config)

    with TASK_LOCK:
        if active_task_count() >= config.caps.max_active_tasks:
            raise RuntimeError(f"active task limit reached ({config.caps.max_active_tasks})")

    task_id = uuid.uuid4().hex[:12]
    stop_event = mp.Event()
    duration = int(params["duration_sec"])
    label = {
        "cpu": "CPU pulse",
        "cpu_surge": "CPU surge",
        "memory": "Memory hold",
        "disk": "Disk I/O",
        "http": "HTTP activity",
        "mixed": "Mixed demo",
    }[kind]
    task = LoadTask(
        task_id=task_id,
        kind=kind,
        label=label,
        started_at=time.time(),
        duration_sec=duration,
        params=params,
        stop_event=stop_event,
        message="; ".join(warnings),
    )

    if kind in ("cpu", "cpu_surge"):
        for index in range(int(params["workers"])):
            task.processes.append(
                mp.Process(target=cpu_worker, args=(stop_event, duration, int(params["percent"])), name=f"load-demo-cpu-{index}")
            )
    elif kind == "memory":
        task.processes.append(mp.Process(target=memory_worker, args=(stop_event, duration, int(params["mb"])), name="load-demo-memory"))
    elif kind == "disk":
        task.processes.append(
            mp.Process(target=disk_worker, args=(stop_event, duration, int(params["mb"]), str(config.runtime_dir), task_id), name="load-demo-disk")
        )
    elif kind == "http":
        qps_per_thread = max(1, int(params["qps"]) // int(params["threads"]))
        for index in range(int(params["threads"])):
            task.processes.append(
                mp.Process(target=http_worker, args=(stop_event, duration, qps_per_thread, int(params["spin_ms"]), config.port), name=f"load-demo-http-{index}")
            )
    elif kind == "mixed":
        task.processes.append(
            mp.Process(target=cpu_worker, args=(stop_event, duration, int(params["cpu_percent"])), name="load-demo-mixed-cpu")
        )
        task.processes.append(
            mp.Process(target=memory_worker, args=(stop_event, duration, int(params["memory_mb"])), name="load-demo-mixed-memory")
        )
        task.processes.append(
            mp.Process(
                target=disk_worker,
                args=(stop_event, duration, int(params["disk_mb"]), str(config.runtime_dir), task_id),
                name="load-demo-mixed-disk",
            )
        )
        task.processes.append(
            mp.Process(
                target=http_worker,
                args=(stop_event, duration, int(params["http_qps"]), int(params["http_spin_ms"]), config.port),
                name="load-demo-mixed-http",
            )
        )

    with TASK_LOCK:
        TASKS[task_id] = task

    for process in task.processes:
        process.daemon = True
        process.start()

    threading.Thread(target=monitor_task, args=(task_id,), daemon=True).start()
    add_event("info", f"started {label}", task_id=task_id, kind=kind, params=params, warnings=warnings)
    return task.as_dict()


def monitor_task(task_id: str) -> None:
    while True:
        with TASK_LOCK:
            task = TASKS.get(task_id)
        if task is None:
            return

        alive = [process for process in task.processes if process.is_alive()]
        timed_out = time.time() > task.started_at + task.duration_sec + 3
        if not alive:
            break
        if timed_out:
            task.stop_event.set()
            for process in alive:
                process.terminate()
            break
        time.sleep(0.5)

    with TASK_LOCK:
        task = TASKS.get(task_id)
        if task is None:
            return
        task.stop_event.set()
        for process in task.processes:
            process.join(timeout=0.5)
        for process in task.processes:
            if process.is_alive():
                process.terminate()
                process.join(timeout=0.5)
        task.ended_at = time.time()
        task.status = "stopped" if task.message == "stop requested" else "finished"
    add_event("info", f"{task.label} {task.status}", task_id=task_id, kind=task.kind)


def stop_local_tasks(task_id: Optional[str] = None) -> Dict[str, Any]:
    stopped = []
    with TASK_LOCK:
        tasks = list(TASKS.values())
    for task in tasks:
        if task_id and task.task_id != task_id:
            continue
        if task.status != "running":
            continue
        task.message = "stop requested"
        task.stop_event.set()
        stopped.append(task.task_id)
    add_event("warn", "stop requested", task_id=task_id or "all", stopped=stopped)
    return {"stopped": stopped}


def tasks_snapshot() -> List[Dict[str, Any]]:
    with TASK_LOCK:
        tasks = list(TASKS.values())
    tasks.sort(key=lambda item: item.started_at, reverse=True)
    return [task.as_dict() for task in tasks[:40]]


def events_snapshot() -> List[Dict[str, Any]]:
    with TASK_LOCK:
        return list(reversed(EVENTS[-50:]))


def local_status() -> Dict[str, Any]:
    config = require_config()
    return {
        "ok": True,
        "node": {
            "id": "local",
            "name": config.hostname,
            "host": config.host,
            "port": config.port,
            "pid": os.getpid(),
            "cpu_count": os.cpu_count() or 1,
        },
        "caps": {
            **config.caps.__dict__,
            "effective_memory_mb": effective_memory_cap(config.caps),
            "effective_disk_mb": effective_disk_cap(config),
        },
        "metrics": {
            "cpu_percent": read_cpu_percent(),
            "memory": read_meminfo(),
            "disk": disk_metrics(config.runtime_dir),
            "loadavg": list(os.getloadavg()) if hasattr(os, "getloadavg") else [0, 0, 0],
        },
        "tasks": tasks_snapshot(),
        "events": events_snapshot(),
    }


def require_config() -> ServerConfig:
    if SERVER_CONFIG is None:
        raise RuntimeError("server is not configured")
    return SERVER_CONFIG


def is_loopback_host(host: str) -> bool:
    return host in {"127.0.0.1", "localhost", "::1"}


def load_targets(config: ServerConfig) -> List[Dict[str, Any]]:
    targets = [{"id": "local", "name": f"{config.hostname} (local)", "url": "local"}]
    if not config.targets_file.exists():
        return targets

    with config.targets_file.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    raw_targets = data.get("targets", data) if isinstance(data, dict) else data
    include_local = True
    if isinstance(data, dict):
        include_local = bool(data.get("include_local", True))
    if not isinstance(raw_targets, list):
        raise ValueError(f"{config.targets_file} must contain a target list")

    parsed = []
    seen = set()
    for item in raw_targets:
        if not isinstance(item, dict):
            continue
        target_id = str(item.get("id") or "").strip()
        url = str(item.get("url") or "").strip()
        if not target_id or not url or target_id in seen:
            continue
        seen.add(target_id)
        token = str(item.get("token") or "")
        token_env = str(item.get("token_env") or "")
        if token_env:
            token = os.environ.get(token_env, token)
        parsed.append(
            {
                "id": target_id,
                "name": str(item.get("name") or target_id),
                "url": url,
                "token": token,
            }
        )

    if include_local and not any(target["url"] == "local" for target in parsed):
        parsed.insert(0, targets[0])
    return parsed or targets


def public_targets() -> List[Dict[str, Any]]:
    return [{"id": target["id"], "name": target["name"], "url": target["url"]} for target in TARGETS]


def target_by_id(target_id: str) -> Optional[Dict[str, Any]]:
    for target in TARGETS:
        if target["id"] == target_id:
            return target
    return None


def is_local_target(target: Dict[str, Any]) -> bool:
    return target.get("url") in {"local", "self"}


def remote_json(
    target: Dict[str, Any],
    method: str,
    path: str,
    payload: Optional[Dict[str, Any]] = None,
    timeout: float = 3.0,
) -> Dict[str, Any]:
    url = str(target["url"]).rstrip("/") + path
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if target.get("token"):
        headers["Authorization"] = f"Bearer {target['token']}"
    req = urlrequest.Request(url, data=body, headers=headers, method=method)
    with urlrequest.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def fleet_status() -> Dict[str, Any]:
    results = []
    for target in TARGETS:
        public = {"id": target["id"], "name": target["name"], "url": target["url"]}
        if is_local_target(target):
            results.append({**public, "status": local_status()})
            continue
        try:
            results.append({**public, "status": remote_json(target, "GET", "/api/status", timeout=1.5)})
        except Exception as exc:
            results.append({**public, "status": {"ok": False, "error": str(exc)}})
    return {"targets": results}


def fleet_start(target_ids: List[str], kind: str, params: Dict[str, Any]) -> Dict[str, Any]:
    results = []
    selected = target_ids or ["local"]
    for target_id in selected:
        target = target_by_id(target_id)
        if target is None:
            results.append({"id": target_id, "ok": False, "error": "unknown target"})
            continue
        try:
            if is_local_target(target):
                task = start_local_task(kind, params)
            else:
                task = remote_json(target, "POST", "/api/load/start", {"kind": kind, "params": params})
            results.append({"id": target_id, "ok": True, "task": task})
        except Exception as exc:
            results.append({"id": target_id, "ok": False, "error": str(exc)})
    return {"results": results}


def fleet_stop(target_ids: List[str], task_id: Optional[str] = None) -> Dict[str, Any]:
    results = []
    selected = target_ids or ["local"]
    for target_id in selected:
        target = target_by_id(target_id)
        if target is None:
            results.append({"id": target_id, "ok": False, "error": "unknown target"})
            continue
        try:
            payload = {"task_id": task_id} if task_id else {}
            if is_local_target(target):
                result = stop_local_tasks(task_id)
            else:
                result = remote_json(target, "POST", "/api/load/stop", payload)
            results.append({"id": target_id, "ok": True, "result": result})
        except Exception as exc:
            results.append({"id": target_id, "ok": False, "error": str(exc)})
    return {"results": results}


class LoadDemoHandler(BaseHTTPRequestHandler):
    server_version = "FleetLoadDemo/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        return

    def _send_json(self, data: Dict[str, Any], status: int = 200) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, path: Path, content_type: str) -> None:
        try:
            body = path.read_bytes()
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _authorized(self) -> bool:
        config = require_config()
        if not config.token:
            return True
        supplied = self.headers.get("X-Load-Demo-Token", "")
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            supplied = auth[len("Bearer ") :].strip()
        return supplied == config.token

    def _require_auth(self) -> bool:
        if self._authorized():
            return True
        self._send_json({"ok": False, "error": "unauthorized"}, status=HTTPStatus.UNAUTHORIZED)
        return False

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/":
            self._send_file(STATIC_DIR / "index.html", "text/html; charset=utf-8")
        elif path == "/static/styles.css":
            self._send_file(STATIC_DIR / "styles.css", "text/css; charset=utf-8")
        elif path == "/static/app.js":
            self._send_file(STATIC_DIR / "app.js", "application/javascript; charset=utf-8")
        elif path == "/api/status":
            self._send_json(local_status())
        elif path == "/api/targets":
            self._send_json({"targets": public_targets()})
        elif path == "/api/fleet/status":
            self._send_json(fleet_status())
        elif path == "/api/ping":
            self._handle_ping()
        else:
            self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        if not self._require_auth():
            return
        path = self.path.split("?", 1)[0]
        try:
            payload = self._read_json()
            if path == "/api/load/start":
                task = start_local_task(str(payload.get("kind", "")), payload.get("params") or {})
                self._send_json(task)
            elif path == "/api/load/stop":
                task_id = payload.get("task_id")
                self._send_json(stop_local_tasks(str(task_id) if task_id else None))
            elif path == "/api/fleet/start":
                target_ids = payload.get("target_ids") or ["local"]
                if not isinstance(target_ids, list):
                    raise ValueError("target_ids must be a list")
                self._send_json(fleet_start([str(item) for item in target_ids], str(payload.get("kind", "")), payload.get("params") or {}))
            elif path == "/api/fleet/stop":
                target_ids = payload.get("target_ids") or ["local"]
                if not isinstance(target_ids, list):
                    raise ValueError("target_ids must be a list")
                task_id = payload.get("task_id")
                self._send_json(fleet_stop([str(item) for item in target_ids], str(task_id) if task_id else None))
            else:
                self.send_error(HTTPStatus.NOT_FOUND)
        except ValueError as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
        except RuntimeError as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.TOO_MANY_REQUESTS)
        except Exception as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)

    def _handle_ping(self) -> None:
        spin_ms = 0
        if "?" in self.path:
            query = self.path.split("?", 1)[1]
            for pair in query.split("&"):
                key, _, value = pair.partition("=")
                if key == "spin_ms":
                    try:
                        spin_ms = max(0, min(20, int(value)))
                    except ValueError:
                        spin_ms = 0
        deadline = time.monotonic() + spin_ms / 1000
        value = 1.0
        while time.monotonic() < deadline:
            value = (value * 1.000001 + 1.0) % 1237.0
        self._send_json({"ok": True, "value": round(value, 3)})


class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True


def parse_args(argv: List[str]) -> argparse.Namespace:
    safe_cpu_workers = max(1, min(2, (os.cpu_count() or 1)))
    parser = argparse.ArgumentParser(description="Safe fleet load demo with a small web UI")
    parser.add_argument("--host", default="127.0.0.1", help="bind host, default 127.0.0.1")
    parser.add_argument("--port", type=int, default=18088, help="bind port, default 18088")
    parser.add_argument("--token", default=os.environ.get("LOAD_DEMO_TOKEN", ""), help="API token for write actions")
    parser.add_argument("--targets-file", type=Path, default=DEFAULT_TARGETS_FILE, help="optional fleet targets JSON")
    parser.add_argument("--runtime-dir", type=Path, default=DEFAULT_RUNTIME_DIR, help="temporary disk workload directory")
    parser.add_argument("--max-duration-sec", type=int, default=300)
    parser.add_argument("--max-active-tasks", type=int, default=3)
    parser.add_argument("--max-cpu-workers", type=int, default=safe_cpu_workers)
    parser.add_argument("--max-cpu-percent", type=int, default=45)
    parser.add_argument("--max-memory-mb", type=int, default=512)
    parser.add_argument("--max-disk-mb", type=int, default=256)
    parser.add_argument("--max-http-qps", type=int, default=20)
    return parser.parse_args(argv)


def stop_everything() -> None:
    stop_local_tasks()
    deadline = time.time() + 2
    while time.time() < deadline:
        with TASK_LOCK:
            running = [task for task in TASKS.values() if task.status == "running"]
        if not running:
            return
        time.sleep(0.1)
    with TASK_LOCK:
        tasks = list(TASKS.values())
    for task in tasks:
        for process in task.processes:
            if process.is_alive():
                process.terminate()


def main(argv: List[str]) -> int:
    global SERVER_CONFIG, TARGETS
    args = parse_args(argv)
    if not is_loopback_host(args.host) and not args.token:
        print("Refusing to bind outside loopback without --token or LOAD_DEMO_TOKEN.", file=sys.stderr)
        return 2

    hard_cpu_workers = min(4, os.cpu_count() or 1)
    caps = Caps(
        max_duration_sec=max(5, args.max_duration_sec),
        max_active_tasks=max(1, args.max_active_tasks),
        max_cpu_workers=max(1, min(args.max_cpu_workers, hard_cpu_workers)),
        max_cpu_percent=max(5, min(args.max_cpu_percent, 95)),
        max_memory_mb=max(32, min(args.max_memory_mb, 2048)),
        max_disk_mb=max(16, min(args.max_disk_mb, 1024)),
        max_http_qps=max(1, min(args.max_http_qps, 100)),
    )
    SERVER_CONFIG = ServerConfig(
        host=args.host,
        port=args.port,
        token=args.token,
        caps=caps,
        runtime_dir=args.runtime_dir.resolve(),
        targets_file=args.targets_file.resolve(),
    )
    SERVER_CONFIG.runtime_dir.mkdir(parents=True, exist_ok=True)
    TARGETS = load_targets(SERVER_CONFIG)

    server = ThreadingHTTPServer((args.host, args.port), LoadDemoHandler)

    def handle_signal(signum: int, _frame: Any) -> None:
        add_event("warn", f"received signal {signum}, stopping")
        stop_everything()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    print(f"[{now_iso()}] fleet load demo listening on http://{args.host}:{args.port}/", flush=True)
    print(f"[{now_iso()}] caps: {caps}", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    finally:
        stop_everything()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
