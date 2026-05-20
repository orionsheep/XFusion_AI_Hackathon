from backend.app.services.semantic import _semantic_terms, semantic_score


def test_semantic_score_matches_enterprise_synonyms():
    score = semantic_score("运维诊断精度是多少", "智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。")

    assert score >= 6.0


def test_semantic_score_ignores_unrelated_text():
    score = semantic_score("运维诊断精度是多少", "城市空中交通基础设施运营蓝图。")

    assert score == 0.0


def test_semantic_terms_cache_reuses_repeated_document_text():
    _semantic_terms.cache_clear()
    document_text = "FusionDirector 智能维护功能可实现预诊愈一体化，故障诊断准确率高达96%。" * 80

    semantic_score("运维诊断精度是多少", document_text)
    first = _semantic_terms.cache_info()
    semantic_score("运维诊断精度是多少", document_text)
    second = _semantic_terms.cache_info()

    assert second.hits > first.hits


def test_semantic_score_does_not_reward_generic_chinese_ngram_overlap():
    score = semantic_score("这份白皮书的文档版本是什么", "这份白皮书系统梳理了产品安全方面的核心能力。")

    assert score == 0.0
