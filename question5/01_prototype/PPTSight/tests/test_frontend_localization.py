from pathlib import Path


def test_question_type_and_trace_labels_are_localized():
    source = Path("frontend/src/App.jsx").read_text(encoding="utf-8")

    assert "questionTypes" in source
    assert "sourceTypes" in source
    assert "llmStatuses" in source
    assert "置信度" in source
    assert "条证据" in source
    assert "无证据未调用" in source
    assert "研读包" in source
    assert "规则评测模式" in source
    assert "智能混合模式" in source
    assert "模型候选题" in source
    assert "timeoutSeconds: 8" in source
    assert "maxRetries: 0" in source
    assert "smartRouting: true" in source
    assert "高置信跳过" in source
    assert "快速本地" not in source
    assert "全量冲分" not in source
    assert "benchmarkModeOptions" not in source
    assert '<option value="single_choice">single_choice</option>' not in source
    assert '<option value="short_answer">short_answer</option>' not in source
