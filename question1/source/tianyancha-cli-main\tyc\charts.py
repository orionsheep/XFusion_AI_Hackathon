"""Chart rendering: plotext (terminal) + matplotlib (PNG) helpers.

Terminal charts are written to stderr so that stdout stays pure JSON in
Agent-facing mode.
"""
from __future__ import annotations

import contextlib
import io
import os
import sys
from typing import Optional

from .logger import log


@contextlib.contextmanager
def _stdout_to_stderr():
    """Redirect anything printed to stdout into stderr for the duration."""
    real = sys.stdout
    sys.stdout = sys.stderr
    try:
        yield
    finally:
        sys.stdout = real


def render_bar(
    labels: list[str],
    values: list[float],
    *,
    title: str = "",
    png: Optional[str] = None,
    ascii: bool = False,
    width: int = 80,
    height: int = 20,
) -> None:
    if png:
        _png_bar(labels, values, title, png)
        return
    if ascii or _want_ascii():
        _ascii_bar(labels, values, title, width, height)
        return
    # Default: plotext terminal
    if not _plotext_bar(labels, values, title, width, height):
        _ascii_bar(labels, values, title, width, height)


def render_line(
    x: list,
    y: list[float],
    *,
    title: str = "",
    png: Optional[str] = None,
    ascii: bool = False,
    width: int = 80,
    height: int = 20,
    label: str = "",
) -> None:
    if png:
        _png_line(x, y, title, png, label)
        return
    if ascii or _want_ascii():
        _ascii_line(x, y, title, width, height)
        return
    if not _plotext_line(x, y, title, width, height, label):
        _ascii_line(x, y, title, width, height)


def render_pie(
    labels: list[str],
    values: list[float],
    *,
    title: str = "",
    png: Optional[str] = None,
) -> None:
    if png:
        _png_pie(labels, values, title, png)
        return
    # plotext doesn't have a great pie; use pseudo-table
    total = sum(values) or 1.0
    try:
        from rich.console import Console
        from rich.table import Table
        console = Console(file=sys.stderr)
        table = Table(title=title or "Distribution", header_style="bold cyan")
        table.add_column("label")
        table.add_column("value", justify="right")
        table.add_column("pct", justify="right")
        table.add_column("bar")
        max_val = max(values) if values else 1.0
        for lbl, v in sorted(zip(labels, values), key=lambda kv: -kv[1]):
            pct = v / total * 100
            bar_len = int(v / max_val * 30)
            table.add_row(str(lbl), f"{v}", f"{pct:.1f}%", "█" * bar_len)
        console.print(table)
    except Exception:
        _ascii_bar(labels, values, title, 80, 20)


# ---- internals ------------------------------------------------------------

def _want_ascii() -> bool:
    return os.environ.get("TYC_CHART", "").lower() == "ascii"


def _plotext_bar(labels, values, title, width, height) -> bool:
    try:
        import plotext as plt  # type: ignore
        with _stdout_to_stderr():
            plt.clear_data()
            plt.plotsize(width, height)
            plt.title(title)
            plt.bar(labels, values)
            plt.show()
        return True
    except Exception as e:
        log.debug(f"plotext bar unavailable: {e}")
        return False


def _plotext_line(x, y, title, width, height, label) -> bool:
    try:
        import plotext as plt  # type: ignore
        with _stdout_to_stderr():
            plt.clear_data()
            plt.plotsize(width, height)
            plt.title(title)
            plt.plot(x, y, label=label or None)
            plt.show()
        return True
    except Exception as e:
        log.debug(f"plotext line unavailable: {e}")
        return False


def _ascii_bar(labels, values, title, width, height):
    if not values:
        sys.stderr.write("(no data)\n")
        return
    if title:
        sys.stderr.write(title + "\n")
    max_val = max(values) if values else 1.0
    max_label = max(len(str(l)) for l in labels) if labels else 0
    bar_width = max(10, width - max_label - 10)
    for lbl, v in zip(labels, values):
        ratio = v / max_val if max_val else 0
        filled = int(ratio * bar_width)
        sys.stderr.write(
            f"{str(lbl).ljust(max_label)}  {'█' * filled}{' ' * (bar_width - filled)}  {v}\n"
        )


def _ascii_line(x, y, title, width, height):
    # Crude ASCII line chart.
    if not y:
        sys.stderr.write("(no data)\n")
        return
    if title:
        sys.stderr.write(title + "\n")
    min_y = min(y)
    max_y = max(y)
    rng = max_y - min_y or 1
    h = max(5, height - 2)
    for row in range(h, -1, -1):
        line = []
        for val in y:
            ratio = (val - min_y) / rng
            marker = "█" if int(ratio * h) >= row else " "
            line.append(marker)
        sys.stderr.write(" " + "".join(line) + "\n")
    sys.stderr.write("-" * max(10, len(y) + 2) + "\n")


def _configure_cjk():
    try:
        import matplotlib
        import matplotlib.font_manager as fm

        candidates = [
            "PingFang SC", "Heiti SC", "Hiragino Sans GB",  # macOS
            "Noto Sans CJK SC", "Source Han Sans SC",       # Linux / bundled
            "Microsoft YaHei", "SimHei", "SimSun",          # Windows
            "Arial Unicode MS",
        ]
        available = {f.name for f in fm.fontManager.ttflist}
        for name in candidates:
            if name in available:
                matplotlib.rcParams["font.sans-serif"] = [name]
                matplotlib.rcParams["axes.unicode_minus"] = False
                return
    except Exception:
        pass


def _png_bar(labels, values, title, png_path):
    try:
        import matplotlib

        matplotlib.use("Agg")
        _configure_cjk()
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(10, 5))
        ax.bar(range(len(labels)), values)
        ax.set_xticks(range(len(labels)))
        ax.set_xticklabels([str(l) for l in labels], rotation=45, ha="right")
        ax.set_title(title)
        plt.tight_layout()
        plt.savefig(png_path)
        plt.close(fig)
        print(f"chart saved: {png_path}")
    except Exception as e:
        log.error(f"matplotlib not available: {e}")
        _ascii_bar(labels, values, title, 80, 20)


def _png_line(x, y, title, png_path, label):
    try:
        import matplotlib

        matplotlib.use("Agg")
        _configure_cjk()
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(10, 5))
        ax.plot(x, y, label=label)
        ax.set_title(title)
        if label:
            ax.legend()
        plt.tight_layout()
        plt.savefig(png_path)
        plt.close(fig)
        print(f"chart saved: {png_path}")
    except Exception as e:
        log.error(f"matplotlib not available: {e}")
        _ascii_line(x, y, title, 80, 20)


def _png_pie(labels, values, title, png_path):
    try:
        import matplotlib

        matplotlib.use("Agg")
        _configure_cjk()
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(8, 8))
        ax.pie(values, labels=labels, autopct="%1.1f%%")
        ax.set_title(title)
        plt.tight_layout()
        plt.savefig(png_path)
        plt.close(fig)
        print(f"chart saved: {png_path}")
    except Exception as e:
        log.error(f"matplotlib not available: {e}")
        render_pie(labels, values, title=title)
