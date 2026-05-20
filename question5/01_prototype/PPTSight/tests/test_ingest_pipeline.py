from pathlib import Path
import zipfile

from backend.app.ingest.legacy_ppt import inspect_legacy_ppt
from backend.app.ingest.pipeline import parse_document
from backend.app.ingest.pdf_parser import parse_pdf
from backend.app.ingest.ppt_binary_parser import parse_legacy_ppt_binary
from backend.app.ingest.pptx_parser import parse_pptx


def _documents_dir() -> Path:
    root = Path(__file__).resolve().parents[1]
    return next(root.glob("*/dataset/documents"))


def test_pdf_parser_returns_pages_with_text():
    pdf_path = next(_documents_dir().glob("*.pdf"))

    pages = parse_pdf(pdf_path)

    assert len(pages) > 0
    assert pages[0].page == 1
    assert pages[0].text.strip()


def test_pptx_parser_returns_slide_records():
    pptx_path = next(_documents_dir().glob("*.pptx"))

    slides = parse_pptx(pptx_path)

    assert len(slides) == 30
    assert slides[0].page == 1
    assert slides[0].text.strip()


def test_pptx_parser_extracts_tables_and_visual_captions(tmp_path):
    pptx_path = tmp_path / "multimodal.pptx"
    slide_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
           xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <p:cSld>
        <p:spTree>
          <p:sp>
            <p:txBody><a:p><a:r><a:t>FusionDirector 能力表</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:graphicFrame>
            <a:graphic><a:graphicData><a:tbl>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>指标</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>数值</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>故障诊断准确率</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>96%</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
            </a:tbl></a:graphicData></a:graphic>
          </p:graphicFrame>
          <p:pic>
            <p:nvPicPr><p:cNvPr id="7" name="架构图" descr="FusionDirector智能维护架构图"/></p:nvPicPr>
            <p:blipFill><a:blip r:embed="rId2"/></p:blipFill>
          </p:pic>
        </p:spTree>
      </p:cSld>
    </p:sld>
    """
    with zipfile.ZipFile(pptx_path, "w") as archive:
        archive.writestr("ppt/slides/slide1.xml", slide_xml)

    slides = parse_pptx(pptx_path)

    assert slides[0].tables == [{"rows": [["指标", "数值"], ["故障诊断准确率", "96%"]]}]
    assert "FusionDirector智能维护架构图" in slides[0].visual_caption
    assert "故障诊断准确率 96%" in slides[0].text


def test_legacy_ppt_inspection_is_structured():
    ppt_path = next(_documents_dir().glob("*.ppt"))

    result = inspect_legacy_ppt(ppt_path)

    assert result.source_path == ppt_path
    assert result.kind == "ppt"
    assert result.status in {"conversion_available", "conversion_unavailable"}
    assert result.message


def test_parse_document_falls_back_to_binary_ppt_text_when_converter_unavailable(tmp_path, monkeypatch):
    ppt_path = tmp_path / "uam.ppt"
    readable_text = (
        "___PPT1 Text 1 全球UAM市场规模预测 "
        "全球UAM市场规模将从2026年的$28.5B增长至2035年的$247.8B"
    )
    ppt_path.write_bytes(b"\x00\x01garbage" + readable_text.encode("utf-16le") + b"\xff\xfe")

    def unavailable(*_args, **_kwargs):
        raise RuntimeError("Install LibreOffice to convert legacy .ppt files before parsing.")

    monkeypatch.setattr("backend.app.ingest.pipeline.convert_legacy_ppt_to_pdf", unavailable)

    pages = parse_document(ppt_path, tmp_path)

    assert pages
    assert pages[0].kind == "ppt"
    assert "UAM" in pages[0].text
    assert "$247.8B" in pages[0].text


def test_binary_ppt_parser_filters_printable_ascii_noise(tmp_path):
    ppt_path = tmp_path / "noisy.ppt"
    noise = ("RANDOMTOKEN123 $ ABC xyz " * 5000).encode("ascii")
    useful = "___PPT1 Text 1 UAM法规与空域管理 2035年市场规模$247.8B".encode("utf-16le")
    ppt_path.write_bytes(noise + useful + noise)

    pages = parse_legacy_ppt_binary(ppt_path)

    assert pages
    assert "$247.8B" in pages[0].text
    assert "RANDOMTOKEN" not in pages[0].text
    assert len(pages[0].text) < 300


def test_binary_ppt_parser_rejects_accidental_keyword_and_code_table_noise(tmp_path):
    ppt_path = tmp_path / "accidental-keywords.ppt"
    accidental_keywords = (
        "abcUAMxyz qTMDyv notAFMword cSHGtail cvdNoise "
        "0一0伀0倀0儀0刀0匀0吀0唀0嘀0圀0堀0夀0娀 "
    )
    useful = "UAM 市场规模预测 2035年达到$247.8B"
    ppt_path.write_bytes(("___PPT2 Text 1 " + accidental_keywords * 100 + useful).encode("utf-16le"))

    pages = parse_legacy_ppt_binary(ppt_path)

    assert pages
    assert "$247.8B" in pages[0].text
    assert "abcUAMxyz" not in pages[0].text
    assert "0一0伀" not in pages[0].text


def test_binary_ppt_parser_keeps_multiple_text_blocks_with_same_slide_marker(tmp_path):
    ppt_path = tmp_path / "same-marker.ppt"
    first = "___PPT9 Text 1 全球UAM市场规模将从2026年的$28.5B增长至2035年的$247.8B"
    second = "___PPT9 Text 2 运营成本年度OPEX合计为$263.0M"
    ppt_path.write_bytes((first + second).encode("utf-16le"))

    pages = parse_legacy_ppt_binary(ppt_path)
    text = " ".join(page.text for page in pages)

    assert "$247.8B" in text
    assert "$263.0M" in text
