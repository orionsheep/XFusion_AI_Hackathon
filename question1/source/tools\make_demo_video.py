from __future__ import annotations

import argparse
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a short MP4 demo video from run evidence.")
    parser.add_argument("--query", required=True)
    parser.add_argument("--records", required=True)
    parser.add_argument("--docx", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    slides = [
        ("输入自然语言问题", args.query, "Web UI / CLI 均可触发同一套解析与抓取流程"),
        ("页面内执行进度", "生成 Word 时不跳转 JSON，当前页展示解析、来源状态和结果预览", "结果完成后出现下载 Word 按钮，右侧历史文件也可直接下载"),
        ("系统解析并多源抓取", f"本次命中 {args.records} 条去重后公告", "来源包含中国招标投标公共服务平台、中国采购与招标网、中国政府采购网、剑鱼标讯登录态"),
        ("下载 Word 汇总", args.docx, "报告包含来源统计、查询摘要、风险预警、公告明细、附件链接和证据链接"),
        ("定时增量能力", "同一任务连续增量运行：首次输出新增，第二次不重复推送", "SQLite 记录已推送公告哈希，适配每日/每周/每月/每分钟演示"),
    ]

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        frame_paths = []
        for index, slide in enumerate(slides, start=1):
            frame = tmp_path / f"frame_{index:03d}.png"
            render_slide(frame, *slide)
            frame_paths.append(frame)
        list_file = tmp_path / "frames.txt"
        list_file.write_text(
            "".join(f"file '{path.as_posix()}'\nduration 2.5\n" for path in frame_paths)
            + f"file '{frame_paths[-1].as_posix()}'\nduration 2.5\n",
            encoding="utf-8",
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_file),
                "-vf",
                "fps=25,format=yuv420p",
                str(output),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def render_slide(path: Path, title: str, body: str, footer: str) -> None:
    image = Image.new("RGB", (1280, 720), "#f6f8fb")
    draw = ImageDraw.Draw(image)
    title_font = font(48)
    body_font = font(34)
    footer_font = font(24)

    draw.rectangle((0, 0, 1280, 90), fill="#155e75")
    draw.text((56, 22), "招投标信息聚合工具 Demo", font=font(30), fill="white")
    draw.text((72, 150), title, font=title_font, fill="#111827")
    draw.multiline_text((72, 250), wrap(body, 31), font=body_font, fill="#1f2937", spacing=12)
    draw.rectangle((72, 590, 1208, 650), fill="#e8f1f5", outline="#bfd1dc")
    draw.multiline_text((96, 604), wrap(footer, 45), font=footer_font, fill="#24495a", spacing=8)
    image.save(path)


def font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in [
        "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/simhei.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ]:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def wrap(text: str, width: int) -> str:
    lines: list[str] = []
    current = ""
    for char in text:
        current += char
        if len(current) >= width:
            lines.append(current)
            current = ""
    if current:
        lines.append(current)
    return "\n".join(lines)


if __name__ == "__main__":
    main()
