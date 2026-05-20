from backend.app.services.rag_index import build_chunks, extract_numeric_facts, table_contexts, table_numeric_facts


def test_build_chunks_splits_text_with_overlap_and_metadata():
    text = "第一段介绍FusionDirector智能维护能力。第二段说明故障诊断准确率高达96%。第三段说明部署效率提升10倍。"

    chunks = build_chunks(text, max_chars=34, overlap_chars=8)

    assert len(chunks) >= 2
    assert chunks[0]["chunkText"].startswith("第一段")
    assert chunks[0]["tokenCount"] > 0
    assert any("故障诊断准确率" in chunk["chunkText"] for chunk in chunks)
    assert any("部署效率提升10倍" in chunk["chunkText"] for chunk in chunks)


def test_extract_numeric_facts_preserves_values_units_and_context():
    text = "FusionDirector智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%，智能部署效率提升10倍。"

    facts = extract_numeric_facts(text)

    values = {fact["value"] for fact in facts}
    assert "96%" in values
    assert "10倍" in values
    accuracy = next(fact for fact in facts if fact["value"] == "96%")
    assert accuracy["unit"] == "%"
    assert "故障诊断准确率" in accuracy["subject"]
    assert "FusionDirector" in accuracy["context"]


def test_table_contexts_convert_rows_to_header_value_text():
    tables = [
        {
            "rows": [
                ["型号", "一次侧循环流量", "换热能力"],
                ["FusionCool 300-470-D", "470 LPM", "300 kW"],
            ]
        }
    ]

    contexts = table_contexts(tables)

    assert contexts == [
        "表格1 行1 型号=FusionCool 300-470-D；一次侧循环流量=470 LPM；换热能力=300 kW"
    ]


def test_table_numeric_facts_preserve_row_column_and_value():
    tables = [
        {
            "rows": [
                ["型号", "一次侧循环流量", "换热能力"],
                ["FusionCool 300-470-D", "470 LPM", "300 kW"],
            ]
        }
    ]

    facts = table_numeric_facts(tables)

    flow = next(fact for fact in facts if fact["value"] == "470LPM")
    assert flow["subject"] == "FusionCool 300-470-D"
    assert flow["predicate"] == "一次侧循环流量"
    assert "一次侧循环流量=470 LPM" in flow["context"]
