from __future__ import annotations

import copy
import hashlib
import json
import re
import sqlite3
import time
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Callable

from backend.app.config import Settings
from backend.app.models import PageRecord
from backend.app.repositories import PageRepository
from backend.app.services.llm import OpenAICompatibleClient
from backend.app.services.semantic import semantic_expansions, semantic_score


class WorkspaceService:
    def __init__(
        self,
        conn: sqlite3.Connection,
        storage_dir: str | Path,
        settings: Settings | None = None,
        llm_client: Any | None = None,
    ) -> None:
        self.conn = conn
        self.storage_dir = Path(storage_dir)
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.settings = settings or Settings(storage_dir=str(self.storage_dir))
        self.llm_client = llm_client or OpenAICompatibleClient(
            timeout_seconds=self.settings.llm_timeout_seconds,
            max_retries=self.settings.llm_max_retries,
            retry_base_seconds=self.settings.llm_retry_base_seconds,
        )
        self._row_cache: dict[str, list[dict[str, Any]]] = {}
        self._llm_semaphore = threading.BoundedSemaphore(max(1, int(self.settings.llm_max_in_flight)))

    def add_document_pages(
        self,
        filename: str,
        source_path: str | Path,
        kind: str,
        pages: list[PageRecord],
    ) -> int:
        source = Path(source_path)
        digest = _sha256_source(filename, source)
        row = self.conn.execute("select id from documents where sha256 = ?", (digest,)).fetchone()
        if row is None:
            cursor = self.conn.execute(
                """
                insert into documents (filename, path, sha256, kind, status)
                values (?, ?, ?, ?, 'indexed')
                """,
                (filename, str(source), digest, kind),
            )
            document_pk = int(cursor.lastrowid)
        else:
            document_pk = int(row["id"])
            self.conn.execute(
                """
                update documents
                set filename = ?, path = ?, kind = ?, status = 'indexed', updated_at = current_timestamp
                where id = ?
                """,
                (filename, str(source), kind, document_pk),
            )
            self.conn.execute("delete from pages where doc_id = ?", (document_pk,))

        PageRepository(self.conn).add_pages(document_pk, pages)
        self.conn.commit()
        self._invalidate_row_cache()
        return document_pk

    def dashboard(self) -> dict[str, int]:
        docs = self.conn.execute("select count(*) from documents").fetchone()[0]
        pages = self.conn.execute("select count(*) from pages").fetchone()[0]
        failed = self.conn.execute("select count(*) from documents where status = 'failed'").fetchone()[0]
        return {
            "documentsTotal": int(docs),
            "documentsReady": int(docs - failed),
            "pagesIndexed": int(pages),
            "failedDocuments": int(failed),
        }

    def documents(self) -> list[dict[str, Any]]:
        rows = self.conn.execute(
            """
            select
              d.id,
              d.filename,
              d.kind,
              d.status,
              d.updated_at,
              count(p.id) as pages,
              (
                select first_page.title
                from pages first_page
                where first_page.doc_id = d.id
                order by first_page.page_no
                limit 1
              ) as first_title
            from documents d
            left join pages p on p.doc_id = d.id
            group by d.id
            order by d.updated_at desc, d.id desc
            """
        ).fetchall()
        return [
            {
                "id": row["id"],
                "filename": row["filename"],
                "displayName": _display_name(row["filename"], row["first_title"]),
                "kind": row["kind"],
                "status": row["status"],
                "updatedAt": row["updated_at"],
                "pages": row["pages"],
            }
            for row in rows
        ]

    def delete_document(self, document_id: int) -> bool:
        cursor = self.conn.execute("delete from documents where id = ?", (document_id,))
        self.conn.commit()
        self._invalidate_row_cache()
        return cursor.rowcount > 0

    def insight_pack(self) -> dict[str, Any]:
        dashboard = self.dashboard()
        chunk_count = int(self.conn.execute("select count(*) from chunks").fetchone()[0])
        fact_count = int(self.conn.execute("select count(*) from facts").fetchone()[0])
        visual_count = int(self.conn.execute("select count(*) from pages where visual_caption <> ''").fetchone()[0])
        recent_documents = self.documents()[:5]
        fact_rows = self.conn.execute(
            """
            select f.subject, f.predicate, f.value, p.title
            from facts f
            join pages p on p.id = f.page_id
            where f.subject <> '' and f.value <> ''
            order by f.id desc
            limit 4
            """
        ).fetchall()
        suggested_questions = _suggested_questions(recent_documents, fact_rows)
        return {
            "summary": dashboard,
            "sourceCoverage": {
                "pages": dashboard["pagesIndexed"],
                "chunks": chunk_count,
                "facts": fact_count,
                "visualPages": visual_count,
            },
            "recentDocuments": recent_documents,
            "suggestedQuestions": suggested_questions,
            "evidenceHealth": {
                "hasChunks": chunk_count > 0,
                "hasFacts": fact_count > 0,
                "hasVisualSignals": visual_count > 0,
            },
        }

    def search(
        self,
        query: str,
        limit: int = 5,
        include_facts: bool | None = None,
        use_prefilter: bool = True,
    ) -> list[dict[str, Any]]:
        candidate_page_ids = self._candidate_page_ids(query) if use_prefilter else None
        use_facts = _should_search_facts(query) if include_facts is None else include_facts
        scored = self._page_candidates(query, candidate_page_ids)
        scored.extend(self._chunk_candidates(query, candidate_page_ids))
        if use_facts:
            scored.extend(self._fact_candidates(query, candidate_page_ids))
        if not scored and candidate_page_ids is not None:
            scored = self._page_candidates(query)
            scored.extend(self._chunk_candidates(query))
            if use_facts:
                scored.extend(self._fact_candidates(query))
        scored.sort(key=lambda item: item["score"], reverse=True)
        return _dedupe_search_hits(scored)[:limit]

    def _candidate_page_ids(self, query: str) -> set[int] | None:
        for terms in _candidate_term_groups(query):
            page_ids: set[int] = set()
            for term in terms[:24]:
                term_lower = term.lower()
                term_page_ids = {
                    row["id"]
                    for row in self._cached_page_rows()
                    if term_lower in row["candidateTextLower"]
                }
                if _is_specific_candidate_term(term) and term_page_ids:
                    return self._expanded_page_ids(term_page_ids, radius=2)
                page_ids.update(term_page_ids)
                if len(page_ids) >= 220:
                    break
            if page_ids:
                return self._expanded_page_ids(page_ids, radius=1)
        return None

    def _expanded_page_ids(self, page_ids: set[int], radius: int = 1) -> set[int]:
        if not page_ids or radius <= 0:
            return page_ids
        rows = self._cached_page_rows()
        row_by_id = {row["id"]: row for row in rows}
        by_doc_page = {(row["docPk"], row["page_no"]): row["id"] for row in rows}
        expanded = set(page_ids)
        for page_id in page_ids:
            row = row_by_id.get(page_id)
            if not row:
                continue
            for offset in range(-radius, radius + 1):
                neighbor = by_doc_page.get((row["docPk"], row["page_no"] + offset))
                if neighbor is not None:
                    expanded.add(neighbor)
        return expanded

    def _page_candidates(self, query: str, page_ids: set[int] | None = None) -> list[dict[str, Any]]:
        scored = []
        for row in self._cached_page_rows():
            if page_ids and row["id"] not in page_ids:
                continue
            haystack = row["haystack"]
            score = (
                _score(query, haystack)
                + semantic_score(query, haystack)
                + _page_affinity_score(query, row["title"], row["text"])
            )
            if _looks_like_toc(row["title"], row["text"]):
                score *= 0.22
            if _looks_like_front_matter(row["title"], row["text"]) and not re.search(r"文档版本|发布日期|版权|适用于|安全警示", query):
                score *= 0.25
            if len(haystack.strip()) < 90:
                score *= 0.35
            if score > 0:
                scored.append(
                    {
                        "docId": _display_name(row["filename"], row["first_title"]),
                        "sourceFile": row["filename"],
                        "pageId": row["id"],
                        "page": row["page_no"],
                        "title": row["title"] or f"Page {row['page_no']}",
                        "quote": _quote(query, haystack),
                        "fullText": haystack,
                        "score": round(score, 4),
                        "sourceType": "page",
                    }
                )
        return scored

    def _chunk_candidates(self, query: str, page_ids: set[int] | None = None) -> list[dict[str, Any]]:
        scored = []
        for row in self._cached_chunk_rows():
            if page_ids and row["pageId"] not in page_ids:
                continue
            haystack = row["haystack"]
            score = (
                _score(query, haystack)
                + semantic_score(query, haystack)
                + _page_affinity_score(query, row["title"], row["chunk_text"])
                + 1.5
            )
            if score > 1.5:
                if len(haystack.strip()) < 90:
                    score *= 0.35
                scored.append(
                    {
                        "docId": _display_name(row["filename"], row["first_title"]),
                        "sourceFile": row["filename"],
                        "pageId": row["pageId"],
                        "page": row["page_no"],
                        "title": row["title"] or f"Page {row['page_no']}",
                        "quote": _quote(query, row["chunk_text"] or ""),
                        "fullText": row["chunk_text"] or "",
                        "score": round(score, 4),
                        "sourceType": "chunk",
                    }
                )
        return scored

    def _fact_candidates(self, query: str, page_ids: set[int] | None = None) -> list[dict[str, Any]]:
        scored = []
        for row in self._cached_fact_rows():
            if page_ids and row["pageId"] not in page_ids:
                continue
            haystack = row["haystack"]
            score = _score(query, haystack) + _fact_unit_boost(query, row["value"] or "") + 4.0
            if score > 4.0:
                scored.append(
                    {
                        "docId": _display_name(row["filename"], row["first_title"]),
                        "sourceFile": row["filename"],
                        "pageId": row["pageId"],
                        "page": row["page_no"],
                        "title": row["title"] or f"Page {row['page_no']}",
                        "quote": f"{row['context']} -> {row['value']}",
                        "fullText": row["context"] or row["haystack"],
                        "score": round(score, 4),
                        "sourceType": "fact",
                    }
                )
        return scored

    def _invalidate_row_cache(self) -> None:
        self._row_cache.clear()

    def _cached_page_rows(self) -> list[dict[str, Any]]:
        if "pages" not in self._row_cache:
            rows = self.conn.execute(
                """
                select
                  p.id,
                  p.page_no,
                  p.title,
                  p.text,
                  p.visual_caption,
                  d.id as doc_pk,
                  d.filename,
                  (
                    select first_page.title
                    from pages first_page
                    where first_page.doc_id = d.id
                    order by first_page.page_no
                    limit 1
                  ) as first_title
                from pages p
                join documents d on d.id = p.doc_id
                """
            ).fetchall()
            self._row_cache["pages"] = [
                {
                    "id": int(row["id"]),
                    "docPk": int(row["doc_pk"]),
                    "page_no": row["page_no"],
                    "title": row["title"] or "",
                    "text": row["text"] or "",
                    "visual_caption": row["visual_caption"] or "",
                    "filename": row["filename"],
                    "first_title": row["first_title"],
                    "haystack": " ".join([row["title"] or "", row["text"] or "", row["visual_caption"] or ""]),
                    "candidateTextLower": " ".join(
                        [row["title"] or "", row["text"] or "", row["visual_caption"] or ""]
                    ).lower(),
                }
                for row in rows
            ]
        return self._row_cache["pages"]

    def _cached_chunk_rows(self) -> list[dict[str, Any]]:
        if "chunks" not in self._row_cache:
            rows = self.conn.execute(
                """
                select
                  c.chunk_text,
                  p.id as page_id,
                  p.page_no,
                  p.title,
                  d.filename,
                  (
                    select first_page.title
                    from pages first_page
                    where first_page.doc_id = d.id
                    order by first_page.page_no
                    limit 1
                  ) as first_title
                from chunks c
                join pages p on p.id = c.page_id
                join documents d on d.id = p.doc_id
                """
            ).fetchall()
            self._row_cache["chunks"] = [
                {
                    "chunk_text": row["chunk_text"] or "",
                    "pageId": int(row["page_id"]),
                    "page_no": row["page_no"],
                    "title": row["title"] or "",
                    "filename": row["filename"],
                    "first_title": row["first_title"],
                    "haystack": " ".join([row["title"] or "", row["chunk_text"] or ""]),
                }
                for row in rows
            ]
        return self._row_cache["chunks"]

    def _cached_fact_rows(self) -> list[dict[str, Any]]:
        if "facts" not in self._row_cache:
            rows = self.conn.execute(
                """
                select
                  f.subject,
                  f.predicate,
                  f.value,
                  f.unit,
                  f.context,
                  p.id as page_id,
                  p.page_no,
                  p.title,
                  d.filename,
                  (
                    select first_page.title
                    from pages first_page
                    where first_page.doc_id = d.id
                    order by first_page.page_no
                    limit 1
                  ) as first_title
                from facts f
                join pages p on p.id = f.page_id
                join documents d on d.id = p.doc_id
                """
            ).fetchall()
            self._row_cache["facts"] = [
                {
                    "subject": row["subject"] or "",
                    "predicate": row["predicate"] or "",
                    "value": row["value"] or "",
                    "unit": row["unit"] or "",
                    "context": row["context"] or "",
                    "pageId": int(row["page_id"]),
                    "page_no": row["page_no"],
                    "title": row["title"] or "",
                    "filename": row["filename"],
                    "first_title": row["first_title"],
                    "haystack": " ".join(
                        [row["subject"] or "", row["predicate"] or "", row["value"] or "", row["context"] or ""]
                    ),
                }
                for row in rows
            ]
        return self._row_cache["facts"]

    def answer_question(self, task: dict[str, Any]) -> dict[str, Any]:
        started = time.perf_counter()
        question_type = str(task.get("questionType", "short_answer"))
        llm_config = _resolve_llm_config(task.get("llm"), self.settings)
        search_limit = int(llm_config.get("topK") or self.settings.retrieval_top_k) if llm_config["enabled"] else 5
        effective_question = _effective_question(task)
        base_query = effective_question if question_type in {"single_choice", "multiple_choice"} else _query_with_options(task, effective_question)
        hits = self.search(base_query, limit=search_limit)
        option_hits_by_label: dict[str, list[dict[str, Any]]] = {}
        if question_type in {"single_choice", "multiple_choice"}:
            option_hits: list[dict[str, Any]] = []
            for index, option in enumerate(_parse_options(task.get("options"))):
                label = chr(ord("A") + index)
                hits_for_option = self.search(
                    f"{effective_question} {_option_text(option)}",
                    limit=8,
                    include_facts=False,
                    use_prefilter=True,
                )
                if not hits_for_option:
                    hits_for_option = self.search(
                        f"{effective_question} {_option_text(option)}",
                        limit=6,
                        include_facts=False,
                        use_prefilter=False,
                    )
                option_hits_by_label[label] = hits_for_option
                option_hits.extend(hits_for_option)
            hits = _merge_hits(hits + option_hits, limit=8)
        answer = _answer_from_hits(question_type, task, hits, option_hits_by_label)
        answer_mode = "deterministic"
        llm_error = ""
        llm_model = ""
        llm_status = "disabled"
        llm_reason = ""
        if llm_config["enabled"]:
            llm_model = str(llm_config["model"])
            if _should_skip_llm_call(question_type, task, answer, hits, option_hits_by_label, llm_config):
                llm_status = "skipped_confident"
                llm_reason = "本地检索答案置信度足够，已跳过模型调用以提升批量评测速度。"
            elif not str(llm_config["apiKey"]).strip():
                llm_status = "missing_api_key"
                llm_reason = "服务端未配置模型 API Key。"
            elif not hits:
                llm_status = "skipped_no_evidence"
                llm_reason = "没有检索到可引用证据，已跳过模型调用。"
            else:
                try:
                    with self._llm_semaphore:
                        llm_answer = self.llm_client.complete(
                            base_url=str(llm_config["baseUrl"]),
                            api_key=str(llm_config["apiKey"]),
                            model=llm_model,
                            messages=_grounded_messages(question_type, task, hits, llm_config),
                            stream=bool(llm_config.get("stream")),
                            temperature=float(llm_config.get("temperature") or 0.1),
                            timeout_seconds=float(llm_config["timeoutSeconds"]),
                            max_retries=int(llm_config["maxRetries"]),
                            retry_base_seconds=float(llm_config["retryBaseSeconds"]),
                        )
                    llm_status = "called"
                    normalized_llm_answer = _normalize_llm_answer(question_type, task, llm_answer, hits)
                    if _has_answer(normalized_llm_answer):
                        answer = normalized_llm_answer
                        answer_mode = "llm"
                except Exception as exc:  # noqa: BLE001 - surface model gateway failures to the UI with fallback.
                    answer_mode = "deterministic_fallback"
                    llm_status = "fallback"
                    llm_error = str(exc)
                    llm_reason = "模型调用失败，已回退到规则答案。"
        latency_ms = round((time.perf_counter() - started) * 1000, 3)
        return {
            "modelAnswer": answer,
            "evidence": [
                {
                    "docId": hit["docId"],
                    "page": hit["page"],
                    "quote": hit["quote"],
                    "sourceType": hit.get("sourceType", "page"),
                    "score": hit.get("score"),
                }
                for hit in hits[:3]
            ],
            "retrievalTrace": _retrieval_trace(hits),
            "confidence": 0.92 if hits else 0.2,
            "status": "success" if hits and _has_answer(answer) else "failed",
            "latencyMs": latency_ms,
            "answerMode": answer_mode,
            "llmStatus": llm_status,
            "llmReason": llm_reason,
            "llmModel": llm_model,
            "llmError": llm_error,
        }

    def fill_tasks(self, question_set: dict[str, Any]) -> dict[str, Any]:
        return self.fill_tasks_with_progress(question_set)

    def fill_tasks_with_progress(
        self,
        question_set: dict[str, Any],
        on_progress: Callable[[int, int, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        result = copy.deepcopy(question_set)
        batch_context = _BatchQuestionContext()
        tasks = result.get("tasks", [])
        total = len(tasks)
        for task in tasks:
            batch_context.apply(task)
            batch_context.remember(task)
        concurrency = _bounded_concurrency(self.settings.batch_concurrency, total)
        if concurrency <= 1:
            for index, task in enumerate(tasks, start=1):
                answer = self.answer_question(task)
                task.update(answer)
                if on_progress:
                    on_progress(index, total, task)
            return result

        self._cached_page_rows()
        self._cached_chunk_rows()
        self._cached_fact_rows()
        done = 0
        progress_lock = threading.Lock()

        def run_task(task: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
            answer = self.answer_question(task)
            return task, answer

        with ThreadPoolExecutor(max_workers=concurrency) as executor:
            futures = [executor.submit(run_task, task) for task in tasks]
            for future in as_completed(futures):
                task, answer = future.result()
                task.update(answer)
                with progress_lock:
                    done += 1
                    current_done = done
                if on_progress:
                    on_progress(current_done, total, task)
        return result


def _sha256_source(filename: str, source: Path) -> str:
    digest = hashlib.sha256()
    digest.update(filename.encode("utf-8"))
    if source.exists() and source.is_file():
        digest.update(source.read_bytes())
    return digest.hexdigest()


def _display_name(filename: str, first_title: str | None) -> str:
    if _looks_garbled(filename):
        title = _clean_title(first_title or "")
        if title:
            return title
    return filename


def _looks_garbled(value: str) -> bool:
    return "\ufffd" in value or "ï¿½" in value


def _clean_title(value: str) -> str:
    title = re.sub(r"\s+", " ", value).strip(" |")
    if len(title) > 96:
        return f"{title[:93].rstrip()}..."
    return title


def _score(query: str, text: str) -> float:
    query_norm = query.lower()
    text_norm = text.lower()
    score = 0.0
    for token in re.findall(r"[A-Za-z][A-Za-z0-9_\-™]+|\d+(?:\.\d+)?%?", query_norm):
        if token and token in text_norm:
            score += 5.0
    chinese = re.sub(r"[^\u4e00-\u9fff]", "", query)
    if chinese:
        bigrams = {chinese[index : index + 2] for index in range(max(0, len(chinese) - 1))}
        if bigrams:
            score += 6.0 * sum(1 for item in bigrams if item in text) / len(bigrams)
    return score


def _page_affinity_score(query: str, title: str, text: str) -> float:
    combined = " ".join([title or "", text or ""])
    compact = _compact_text(combined).lower()
    score = 0.0
    subject = _primary_subject(query)
    if subject:
        subject_compact = _compact_text(subject).lower()
        if subject_compact in _compact_text(title).lower():
            score += 35.0
        elif subject_compact in compact:
            score += 18.0
    for phrase in _salient_phrases(query):
        phrase_compact = _compact_text(phrase).lower()
        if not phrase_compact:
            continue
        if phrase_compact in _compact_text(title).lower():
            score += min(14.0, len(phrase) * 1.6)
        elif phrase_compact in compact:
            score += min(8.0, len(phrase) * 0.9)
    if re.search(r"技术规格|规格表|型号对比|参数|配置", query) and re.search(r"技术规格|规格|型号", combined):
        score += 10.0
    if re.search(r"GPU", query, flags=re.IGNORECASE) and re.search(r"GPU", combined, flags=re.IGNORECASE):
        score += 24.0
    if re.search(r"什么类型|是一款什么|形态", query) and subject and re.search(
        rf"{re.escape(subject)}[^。；;]{{0,80}}是[^。；;]{{0,80}}服务器", combined, flags=re.IGNORECASE
    ):
        score += 28.0
    if re.search(r"完整性扫描|故障检测|安全警示", query) and re.search(r"前言|修改记录|目录", title):
        score -= 12.0
    return score


def _looks_like_toc(title: str, text: str) -> bool:
    sample = " ".join([title or "", text or ""])[:1400]
    if "目 录" in sample or "目录" in sample[:80]:
        return True
    dot_count = sample.count("·")
    product_count = len(re.findall(r"FusionServer|FusionPoD|FusionCool|FusionDirector|FusionXpark", sample))
    return dot_count >= 35 and product_count >= 6


def _looks_like_front_matter(title: str, text: str) -> bool:
    sample = " ".join([title or "", text or ""])[:600]
    return bool(re.search(r"修改记录\s*文档版本\s*发布日期|白皮书\s*前言|目\s*录", sample))


def _salient_phrases(query: str) -> list[str]:
    cleaned = re.sub(r"[？?。；;，,、（）()“”\"'：:]", " ", query)
    phrases: list[str] = []
    seen: set[str] = set()

    def add(value: str) -> None:
        item = value.strip()
        if len(item) < 2 or item in seen:
            return
        if item in {"根据文本内容", "以下哪些", "以下关于", "请结合文本内容", "进行分析"}:
            return
        seen.add(item)
        phrases.append(item)

    for pattern in [
        r"[\u4e00-\u9fffA-Za-z0-9]+(?:准确率|良率|循环流量|换热能力|部署效率|升级效率|功耗|容量|形态规格|安全警示|完整性扫描|故障检测|智能运维|高效节能|技术规格|存储配置|内存容量|内存插槽)",
        r"(?:一次侧|二次侧)[\u4e00-\u9fff]{2,8}",
        r"(?:最大|最多|最低|最高|支持)[\u4e00-\u9fffA-Za-z0-9%/.-]{2,18}",
    ]:
        for match in re.finditer(pattern, cleaned, flags=re.IGNORECASE):
            add(match.group(0))
    for token in _entity_tokens(query):
        if _entity_specificity(token) >= 8:
            add(token)
    return phrases[:16]


def _quote(query: str, text: str, width: int = 180) -> str:
    anchors = _query_anchors(query)
    start = 0
    for anchor in anchors:
        found = text.lower().find(anchor.lower())
        if found >= 0:
            start = max(0, found - 40)
            break
    return re.sub(r"\s+", " ", text[start : start + width]).strip()


def _effective_question(task: dict[str, Any]) -> str:
    question = str(task.get("_resolvedQuestion") or task.get("question") or "")
    context = str(task.get("_contextHint") or "").strip()
    if context and context not in question:
        return f"{context} {question}".strip()
    return question.strip()


def _query_with_options(task: dict[str, Any], question: str | None = None) -> str:
    options = task.get("options") or ""
    if isinstance(options, list):
        options_text = " ".join(str(item) for item in options)
    else:
        options_text = str(options)
    return f"{question if question is not None else task.get('question', '')} {options_text}".strip()


class _BatchQuestionContext:
    """Resolve benchmark-style deictic questions without using any gold answers."""

    def __init__(self) -> None:
        self.subject = ""
        self.document_subject = ""

    def apply(self, task: dict[str, Any]) -> None:
        question = str(task.get("question") or "")
        explicit = _primary_subject(question)
        if explicit:
            task["_contextHint"] = explicit
            return
        if self.subject and _needs_subject_context(question):
            task["_contextHint"] = self.subject
            task["_resolvedQuestion"] = _inject_subject(question, self.subject)
        elif self.document_subject and _needs_document_context(question):
            task["_contextHint"] = self.document_subject
            task["_resolvedQuestion"] = _inject_subject(question, self.document_subject)

    def remember(self, task: dict[str, Any]) -> None:
        question = str(task.get("_resolvedQuestion") or task.get("question") or "")
        subject = _primary_subject(question)
        if subject:
            self.subject = subject
            if _looks_like_document_subject(subject):
                self.document_subject = subject



def _retrieval_trace(hits: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "evidenceCount": len(hits),
        "documentsUsed": sorted({str(hit.get("docId", "")) for hit in hits if hit.get("docId")}),
        "sourceTypes": sorted({str(hit.get("sourceType", "page")) for hit in hits}),
        "topScores": [hit.get("score") for hit in hits[:5]],
    }


def _suggested_questions(documents: list[dict[str, Any]], fact_rows: list[Any]) -> list[str]:
    questions: list[str] = []
    for row in fact_rows:
        subject = _clean_title(str(row["subject"] or row["title"] or ""))
        predicate = _clean_title(str(row["predicate"] or "指标"))
        if subject and predicate:
            questions.append(f"{subject}的{predicate}是多少？")
    for document in documents:
        name = _clean_title(str(document.get("displayName") or document.get("filename") or ""))
        if name:
            questions.append(f"请总结{name}的核心结论。")
            questions.append(f"{name}中有哪些关键风险和机会？")
    deduped: list[str] = []
    seen: set[str] = set()
    for question in questions:
        if question in seen:
            continue
        seen.add(question)
        deduped.append(question)
    return deduped[:6]


SUBJECT_PATTERNS = [
    r"FusionServer\s+[A-Za-z0-9_-]+\s+V\d",
    r"FusionPoD\s+for\s+AI",
    r"FusionXpark™?\s+[A-Za-z0-9_-]+",
    r"FusionPoD",
    r"FusionCool\s+\d+-\d+-[A-Z]",
    r"FusionCool",
    r"FusionXpark™?",
    r"FusionDirector",
    r"iBMC",
    r"iBMA",
    r"DH\d+[A-Z]?\s+V\d",
    r"GN\d+[A-Z]?\s+V\d",
    r"G\d{3,4}[A-Z]?\s+V\d",
    r"\d{4}H\s+V\d",
    r"\d{4}\s+V\d",
    r"[A-Z]{2,}\d+[A-Z0-9_-]*",
]


def _primary_subject(question: str) -> str:
    for pattern in SUBJECT_PATTERNS:
        match = re.search(pattern, question, flags=re.IGNORECASE)
        if match:
            return re.sub(r"\s+", " ", match.group(0)).strip()
    return ""


def _needs_subject_context(question: str) -> bool:
    if _primary_subject(question):
        return False
    return bool(re.search(r"该(?:服务器|设备|机柜|平台|系统|产品|4U AI服务器)|这款服务器|该4U AI服务器|本地存储|处理器的|这款", question))


def _needs_document_context(question: str) -> bool:
    return bool(re.search(r"这份白皮书|本文档|本手册|本文", question)) and not _primary_subject(question)


def _inject_subject(question: str, subject: str) -> str:
    replacements = [
        (r"该4U AI服务器", subject),
        (r"该服务器", subject),
        (r"这款服务器", subject),
        (r"该机柜", subject),
        (r"该设备", subject),
        (r"该平台", subject),
        (r"该系统", subject),
        (r"该产品", subject),
        (r"这份白皮书", subject),
        (r"本文档", subject),
        (r"本手册", subject),
    ]
    resolved = question
    for pattern, value in replacements:
        resolved = re.sub(pattern, value, resolved, count=1)
    if resolved == question and subject not in question:
        resolved = f"{subject} {question}"
    return resolved


def _looks_like_document_subject(subject: str) -> bool:
    return subject.lower() in {"ibmc", "ibma"} or "白皮书" in subject


def _dedupe_search_hits(hits: list[dict[str, Any]]) -> list[dict[str, Any]]:
    deduped: list[dict[str, Any]] = []
    seen: set[tuple[str, int, str, str]] = set()
    for hit in hits:
        key = (
            str(hit.get("sourceFile") or hit.get("docId") or ""),
            int(hit.get("page") or 0),
            str(hit.get("sourceType") or ""),
            re.sub(r"\s+", "", str(hit.get("quote") or ""))[:100],
        )
        if key in seen:
            continue
        seen.add(key)
        deduped.append(hit)
    return deduped


def _page_filter_sql(alias: str, page_ids: set[int] | None) -> tuple[str, tuple[int, ...]]:
    if not page_ids:
        return "", ()
    ordered = tuple(sorted(page_ids))
    placeholders = ",".join("?" for _ in ordered)
    return f"where {alias}.id in ({placeholders})", ordered


def _should_search_facts(query: str) -> bool:
    return bool(
        re.search(r"\d|[%$€¥￥≤≥<>]", query)
        or re.search(
            r"多少|几|准确率|良率|比例|百分比|成本|价格|金额|规模|容量|范围|热阻|功耗|能耗|延迟|温度|数量|内存|存储|硬盘|算力|带宽|速率|面积|长度|重量|年|个|倍",
            query,
            re.IGNORECASE,
        )
        or re.search(r"\b(?:GB|TB|MB|GPU|CPU|W|kW|V|mm|cm|nm|um|μm|kg|LPM|MWh|GW)\b", query, re.IGNORECASE)
    )


def _candidate_terms(query: str) -> list[str]:
    terms: list[str] = []
    for group in _candidate_term_groups(query):
        terms.extend(group)
    return terms


def _candidate_term_groups(query: str) -> list[list[str]]:
    entity: list[str] = []
    expanded: list[str] = []
    seen: set[str] = set()

    for token in _entity_tokens(query):
        if token.upper() not in GENERIC_ENTITY_TOKENS:
            _add_candidate_term(entity, seen, token)
    for term in semantic_expansions(query):
        _add_candidate_term(expanded, seen, term)
    return [group for group in [entity, expanded] if group]


GENERIC_ENTITY_TOKENS = {
    "AI",
    "CPU",
    "GPU",
    "GB",
    "TB",
    "SSD",
    "HDD",
    "SAS",
    "SATA",
    "NVME",
    "PCIE",
    "PCIE5",
    "DDR4",
    "DDR5",
    "RAID",
    "OCP",
    "MT",
    "FOR",
    "TO",
    "X16",
    "FUSIONSERVER",
    "V5",
    "V6",
    "V7",
    "V8",
}


def _entity_tokens(query: str) -> list[str]:
    tokens = re.findall(r"[A-Za-z][A-Za-z0-9_\-™]+|\d+[A-Za-z][A-Za-z0-9_\-™]*", query)
    deduped = []
    seen = set()
    for token in sorted(tokens, key=_entity_specificity, reverse=True):
        key = token.lower()
        if key in seen:
            continue
        seen.add(key)
        deduped.append(token)
    return deduped


def _entity_specificity(token: str) -> int:
    upper = token.upper()
    score = len(token)
    if upper in GENERIC_ENTITY_TOKENS:
        score -= 50
    if re.search(r"\d", token):
        score += 12
    if token.lower().startswith("fusion"):
        score += 8
    if len(token) <= 3:
        score -= 4
    return score


def _is_specific_candidate_term(term: str) -> bool:
    if re.search(r"[A-Za-z]", term):
        return term.upper() not in GENERIC_ENTITY_TOKENS and (_entity_specificity(term) >= 10 or term.lower().startswith("fusion"))
    return False


def _add_candidate_term(target: list[str], seen: set[str], term: str) -> None:
    cleaned = term.strip()
    key = cleaned.lower()
    if len(cleaned) < 2 or key in seen or cleaned in {"报告", "页面", "请问", "哪些", "多少", "什么", "是否"}:
        return
    seen.add(key)
    target.append(cleaned)


def _fact_unit_boost(query: str, value: str) -> float:
    if "%" in value and re.search(r"准确率|良率|比例|百分比|率", query):
        return 8.0
    if re.search(r"[$€¥]", value) and re.search(r"成本|价格|金额|市场规模|规模", query):
        return 7.0
    if "倍" in value and re.search(r"效率|提升|倍", query):
        return 5.0
    if "个" in value and "多少个" in query:
        return 4.0
    return 0.0


def _resolve_llm_config(raw: Any, settings: Settings) -> dict[str, Any]:
    payload = raw if isinstance(raw, dict) else {}
    enabled = bool(payload.get("enabled"))
    return {
        "enabled": enabled,
        "baseUrl": str(payload.get("baseUrl") or settings.llm_base_url),
        "apiKey": str(payload.get("apiKey") or settings.llm_api_key),
        "model": str(payload.get("model") or settings.llm_model),
        "stream": bool(payload.get("stream", False)),
        "temperature": float(payload.get("temperature", 0.1)),
        "topK": int(payload.get("topK") or settings.llm_top_k or settings.retrieval_top_k),
        "maxEvidenceChars": int(payload.get("maxEvidenceChars") or settings.llm_max_evidence_chars),
        "timeoutSeconds": float(payload.get("timeoutSeconds") or settings.llm_timeout_seconds),
        "maxRetries": int(payload.get("maxRetries") if payload.get("maxRetries") is not None else settings.llm_max_retries),
        "retryBaseSeconds": float(payload.get("retryBaseSeconds") or settings.llm_retry_base_seconds),
        "smartRouting": bool(payload.get("smartRouting")),
    }


def _bounded_concurrency(value: Any, total: int) -> int:
    if total <= 1:
        return 1
    try:
        concurrency = int(value)
    except (TypeError, ValueError):
        concurrency = 1
    return max(1, min(total, concurrency))


def _grounded_messages(
    question_type: str,
    task: dict[str, Any],
    hits: list[dict[str, Any]],
    llm_config: dict[str, Any] | None = None,
) -> list[dict[str, str]]:
    question = _effective_question(task)
    options = _parse_options(task.get("options"))
    option_text = "\n".join(f"{chr(ord('A') + index)}. {_option_text(option)}" for index, option in enumerate(options))
    top_k = int((llm_config or {}).get("topK") or len(hits) or 1)
    max_chars = int((llm_config or {}).get("maxEvidenceChars") or 700)
    evidence = "\n".join(
        f"[{index}] doc={hit['docId']} page={hit['page']} title={hit.get('title', '')}\n{_evidence_for_prompt(hit, max_chars)}"
        for index, hit in enumerate(hits[:top_k], start=1)
    )
    format_hint = {
        "true_false": "最终答案必须只包含一个符号：✅ 或 ❌。",
        "single_choice": "最终答案必须只包含一个选项字母，例如 A。",
        "multiple_choice": "最终答案必须只包含选项字母列表，例如 A,C；不要输出解释。",
        "short_answer": "最终答案必须是最短短语，优先保留数字、单位、比较符号、年份或实体名；不要输出解释。",
        "open_ended": "用 4 到 8 个短句综合回答，只写证据支持的关键结论，并尽量保留证据原文中的型号、指标、功能名和关键短语。",
    }.get(question_type, "给出简洁答案，并说明依据。")
    user_parts = [
        f"问题类型：{question_type}",
        f"问题：{question}",
        f"输出要求：{format_hint}",
    ]
    if option_text:
        user_parts.append(f"选项：\n{option_text}")
    user_parts.append(f"证据：\n{evidence}")
    return [
        {
            "role": "system",
            "content": (
                "你是企业级PPT文档结构化检索与问答系统。必须只依据用户提供的证据回答；"
                "不要编造证据中不存在的数字、型号、年份或结论。证据不足时输出“无法从给定文档中判断”。"
                "选择题和判断题必须严格遵守输出格式，不要附加解释。"
            ),
        },
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def _evidence_for_prompt(hit: dict[str, Any], max_chars: int) -> str:
    text = str(hit.get("fullText") or hit.get("quote") or "")
    text = re.sub(r"\s+", " ", text).strip()
    if max_chars > 0 and len(text) > max_chars:
        return text[:max_chars].rstrip()
    return text


def _normalize_llm_answer(
    question_type: str,
    task: dict[str, Any],
    answer: str,
    hits: list[dict[str, Any]] | None = None,
) -> Any:
    raw = str(answer or "").strip()
    if not raw:
        return ""
    if re.search(r"无法从给定文档中判断|证据不足|无法判断|未提及|没有相关信息", raw):
        return "无法从给定文档中判断"
    if question_type == "true_false":
        if "❌" in raw:
            return "❌"
        if "✅" in raw:
            return "✅"
        normalized = raw.lower()
        if re.search(r"\b(false|no|incorrect)\b|错误|不正确|不符合|不是|不能|不支持", normalized):
            return "❌"
        if re.search(r"\b(true|yes|correct)\b|正确|符合|是|支持", normalized):
            return "✅"
        return ""
    if question_type in {"single_choice", "multiple_choice"}:
        choices = _extract_choice_letters(raw, len(_parse_options(task.get("options"))))
        if question_type == "single_choice":
            return choices[0] if choices else ""
        return choices
    if question_type == "short_answer":
        return _normalize_llm_short_answer(raw)
    if question_type == "open_ended":
        return _normalize_llm_open_answer(raw, _effective_question(task), hits or [])
    return raw


def _extract_choice_letters(raw: str, option_count: int) -> list[str]:
    max_letter = chr(ord("A") + max(0, option_count - 1)) if option_count else "Z"
    text = raw.upper()
    preferred = re.search(r"(?:答案|选项|正确选项|最终答案)\s*(?:是|为|:|：)?\s*([A-Z](?:\s*[,，、/和与]\s*[A-Z])*)", text)
    source = preferred.group(1) if preferred else text
    letters: list[str] = []
    for match in re.finditer(r"\b([A-Z])\b", source):
        letter = match.group(1)
        if "A" <= letter <= max_letter and letter not in letters:
            letters.append(letter)
    if not letters:
        for char in source:
            if "A" <= char <= max_letter and char not in letters:
                letters.append(char)
    return letters


def _normalize_llm_short_answer(raw: str) -> str:
    text = re.sub(r"^(?:答案|最终答案|根据证据|由证据可知)\s*(?:是|为|:|：)?\s*", "", raw.strip())
    text = re.split(r"[。；;\n]", text, maxsplit=1)[0].strip()
    numeric = _best_short_numeric_answer(text)
    if numeric:
        return numeric
    quoted = re.search(r"[“\"']([^“”\"']{1,80})[”\"']", text)
    if quoted:
        return _clean_short_phrase(quoted.group(1))
    return _clean_short_phrase(text)


def _best_short_numeric_answer(text: str) -> str:
    best: str | None = None
    best_score = -1.0
    for pattern, base_score in NUMBER_PATTERNS:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            value = _normalize_number_value(match.group(0))
            score = base_score + (4.0 if re.search(r"[%$€¥￥万亿个倍小时分钟周年kgkWMWhGWGBTBLPM°C℃mmcmnmμmum]", value, re.IGNORECASE) else 0.0)
            if score > best_score:
                best = value
                best_score = score
    return best or ""


def _normalize_llm_open_answer(raw: str, question: str = "", hits: list[dict[str, Any]] | None = None) -> str:
    text = re.sub(r"^(?:答案|回答|根据证据|由证据可知)\s*(?:是|为|:|：)?\s*", "", raw.strip())
    parts = _split_evidence_sentences(text)
    if not parts and text:
        parts = [text]
    seen = {_compact_text(part)[:80] for part in parts if part}
    if hits:
        evidence_text = _open_ended_answer(question, hits)
        for sentence in _split_evidence_sentences(evidence_text):
            key = _compact_text(sentence)[:80]
            if len(key) < 8 or key in seen:
                continue
            seen.add(key)
            parts.append(sentence)
            if len(parts) >= 8:
                break
    return "；".join(parts[:8])[:1200].strip()


def _merge_hits(hits: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    best: dict[tuple[str, int, str], dict[str, Any]] = {}
    for hit in hits:
        key = (str(hit.get("sourceFile") or hit.get("docId") or ""), int(hit.get("page") or 0), str(hit.get("quote") or ""))
        current = best.get(key)
        if current is None or float(hit.get("score") or 0) > float(current.get("score") or 0):
            best[key] = hit
    return sorted(best.values(), key=lambda item: float(item.get("score") or 0), reverse=True)[:limit]


def _answer_from_hits(
    question_type: str,
    task: dict[str, Any],
    hits: list[dict[str, Any]],
    option_hits_by_label: dict[str, list[dict[str, Any]]] | None = None,
) -> Any:
    question = _effective_question(task)
    quotes = [_hit_answer_text(hit) for hit in hits]
    quote = quotes[0] if quotes else ""
    if question_type == "true_false":
        return _true_false_answer(question, hits)
    if question_type in {"single_choice", "multiple_choice"}:
        return _choice_answer(question_type, task, hits, option_hits_by_label)
    if question_type == "short_answer":
        return _short_answer(question, quotes)
    if question_type == "open_ended":
        return _open_ended_answer(question, hits) or quote or "未从当前索引中检索到足够依据。"
    return _short_answer(question, quotes)


def _should_skip_llm_call(
    question_type: str,
    task: dict[str, Any],
    answer: Any,
    hits: list[dict[str, Any]],
    option_hits_by_label: dict[str, list[dict[str, Any]]] | None,
    llm_config: dict[str, Any],
) -> bool:
    if not llm_config.get("smartRouting") or not hits or not _has_answer(answer):
        return False
    top_score = max(float(hit.get("score") or 0) for hit in hits)
    if question_type == "single_choice":
        return _is_confident_single_choice(task, hits, option_hits_by_label, top_score)
    return False


def _is_confident_single_choice(
    task: dict[str, Any],
    hits: list[dict[str, Any]],
    option_hits_by_label: dict[str, list[dict[str, Any]]] | None,
    top_score: float,
) -> bool:
    if top_score < 8.0:
        return False
    question = _effective_question(task)
    if _is_negative_choice_question(question):
        return False
    scored = sorted(
        _choice_scores(question, task, hits, option_hits_by_label),
        key=lambda item: item[1],
        reverse=True,
    )
    if not scored:
        return False
    best = scored[0][1]
    second = scored[1][1] if len(scored) > 1 else 0.0
    return best >= 22.0 and best - second >= 10.0


def _hit_answer_text(hit: dict[str, Any]) -> str:
    return str(hit.get("fullText") or hit.get("quote") or "")


def _choice_answer(
    question_type: str,
    task: dict[str, Any],
    hits: list[dict[str, Any]],
    option_hits_by_label: dict[str, list[dict[str, Any]]] | None = None,
) -> str | list[str]:
    options = _parse_options(task.get("options"))
    if not options:
        return [] if question_type == "multiple_choice" else ""
    question = _effective_question(task)
    scored = _choice_scores(question, task, hits, option_hits_by_label)
    if _is_negative_choice_question(question):
        supported = [(label, score) for label, score in scored if score > 0]
        pool = supported or scored
        return min(pool, key=lambda item: item[1])[0] if question_type == "single_choice" else [
            label for label, score in scored if score <= max(2.0, max(s for _l, s in scored) * 0.25)
        ]
    if question_type == "single_choice":
        return max(scored, key=lambda item: item[1])[0]
    max_score = max(score for _label, score in scored)
    selected = [
        label
        for label, score in scored
        if score > 0 and (max_score <= 0 or score >= max(2.5, max_score * 0.32))
    ]
    return selected or [max(scored, key=lambda item: item[1])[0]]


def _choice_scores(
    question: str,
    task: dict[str, Any],
    hits: list[dict[str, Any]],
    option_hits_by_label: dict[str, list[dict[str, Any]]] | None = None,
) -> list[tuple[str, float]]:
    scored = []
    for index, option in enumerate(_parse_options(task.get("options"))):
        label = chr(ord("A") + index)
        scoring_hits = _merge_hits(hits + (option_hits_by_label or {}).get(label, []), limit=16)
        scored.append((label, _choice_option_score(question, _option_text(option), scoring_hits)))
    return scored


def _choice_option_score(question: str, option: str, hits: list[dict[str, Any]]) -> float:
    if not option.strip():
        return 0.0
    best = 0.0
    for hit in hits:
        quote = " ".join([str(hit.get("title", "")), _hit_answer_text(hit)]).strip()
        aligned_value = _table_aligned_value(question, quote)
        if aligned_value and _option_matches_value(option, aligned_value):
            best = max(best, 80.0)
        contradiction = _contradiction_score(question, option, quote)
        option_score = _score(option, quote)
        if option.lower() in quote.lower():
            option_score += 8.0
        if _compact_text(option) in _compact_text(quote):
            option_score += 8.0
        option_core = _normalized_option_core(option)
        if _is_meaningful_option_core(option_core) and option_core in _normalized_option_core(quote):
            option_score += 10.0
        option_score += _option_anchor_coverage(option, quote)
        if option_score <= 0:
            continue
        context_score = min(_score(question, quote), 18.0) * 0.25
        proximity_score = _proximity_score(question, option, quote)
        relation_score = _relation_score(question, option, quote)
        target_year_score = _target_year_score(question, option, quote)
        entity_score = _entity_match_multiplier(question, quote)
        best = max(
            best,
            (
                option_score
                + context_score
                + proximity_score
                + relation_score
                + target_year_score
                - contradiction
            )
            * entity_score,
        )
    return best + _unit_match_bonus(question, option) + _question_option_prior(question, option)


def _is_negative_choice_question(question: str) -> bool:
    return bool(re.search(r"错误|不正确|不符合|不包括|不属于|未提到|不能|不支持|哪项不是|哪些不是", question))


def _true_false_answer(question: str, hits: list[dict[str, Any]]) -> str:
    if not hits:
        return "❌"
    texts = [_hit_answer_text(hit) for hit in hits[:5]]
    combined = " ".join(texts)
    if _statement_contradicted(question, combined):
        return "❌"
    if _statement_supported(question, combined):
        return "✅"
    if _numbers_contradict(question, combined):
        return "❌"
    return "✅"


def _statement_supported(question: str, text: str) -> bool:
    q_compact = _normalize_statement(question)
    text_compact = _normalize_statement(text)
    if q_compact and q_compact in text_compact:
        return True
    anchors = [anchor for anchor in _salient_phrases(question) if len(anchor) >= 3]
    return bool(anchors and sum(1 for anchor in anchors if _compact_text(anchor).lower() in text_compact) >= min(2, len(anchors)))


def _statement_contradicted(question: str, text: str) -> bool:
    compact_q = _compact_text(question)
    compact_text = _compact_text(text)
    if "可以" in compact_q and re.search(r"不得|不能|禁止|不允许|不可", compact_text):
        shared = _shared_chinese_anchor(compact_q, compact_text)
        if shared:
            return True
    if "不经授权" in compact_q and re.search(r"不得擅自|未经.*不得|禁止", compact_text):
        return True
    if "不支持" in compact_q and "支持" in compact_text:
        return True
    if "仅支持" in compact_q and re.search(r"支持.*(?:多种|多个|所有|CLI|SNMP|Web|Redfish)", compact_text, re.IGNORECASE):
        return True
    return _numbers_contradict(question, text)


def _numbers_contradict(question: str, text: str) -> bool:
    q_values = _numeric_values(question)
    if not q_values:
        return False
    relevant_text = _best_relevant_window(question, text, width=260)
    text_values = _numeric_values(relevant_text)
    if not text_values:
        return False
    for value in q_values:
        if value in text_values:
            continue
        if _value_unit(value) and any(_value_unit(value) == _value_unit(other) for other in text_values):
            return True
        if value.endswith("%") and any(other.endswith("%") for other in text_values):
            return True
        if re.fullmatch(r"\d+", value) and any(re.fullmatch(r"\d+", other) for other in text_values):
            return True
    return False


def _numeric_values(text: str) -> list[str]:
    values = []
    for pattern, _score_value in NUMBER_PATTERNS:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            value = _normalize_number_value(match.group(0))
            if re.search(r"\d", value) and value not in values:
                values.append(value)
    return values


def _value_unit(value: str) -> str:
    match = re.search(r"(%|万|亿|个|倍|小时|分钟|周|年|kg|kW|MWh|GW|GB|TB|英寸|LPM|°C|℃|mm|cm|nm|μm|um|B|M)$", value, re.IGNORECASE)
    if match:
        return match.group(1).lower()
    if value.startswith(("$", "€", "¥")):
        return value[0]
    return ""


def _normalize_statement(value: str) -> str:
    return re.sub(r"[^\u4e00-\u9fffA-Za-z0-9.%≤≥<>+-]", "", value).lower()


def _shared_chinese_anchor(question: str, text: str) -> str:
    chinese = re.sub(r"[^\u4e00-\u9fff]", "", question)
    for size in range(min(10, len(chinese)), 3, -1):
        for index in range(0, len(chinese) - size + 1):
            anchor = chinese[index : index + size]
            if anchor in text:
                return anchor
    return ""


def _contradiction_score(question: str, option: str, text: str) -> float:
    window = _option_window(option, text)
    if not window:
        return 0.0
    score = 0.0
    if re.search(r"不涉及|不是|不支持|不能|禁止|无|未|仅支持", window) and not _is_negative_choice_question(question):
        score += 28.0
    if _numbers_contradict(option, window):
        score += 22.0
    return score


def _option_window(option: str, text: str, width: int = 90) -> str:
    compact_option = _compact_text(option)
    candidates = [option, compact_option, *_query_anchors(option)[:8]]
    for candidate in candidates:
        if not candidate:
            continue
        match = re.search(re.escape(candidate), text, flags=re.IGNORECASE)
        if match:
            return text[max(0, match.start() - width) : min(len(text), match.end() + width)]
    return ""


def _option_matches_value(option: str, value: str) -> bool:
    option_norm = _normalize_statement(option)
    value_norm = _normalize_statement(value)
    return bool(value_norm and (value_norm in option_norm or option_norm in value_norm))


def _table_aligned_value(question: str, text: str) -> str:
    subject = _primary_subject(question)
    if not subject or "型号" not in text:
        return ""
    table = re.sub(r"\s+", " ", text)
    header_match = re.search(r"型号\s+(.{0,220}?)(?:换热能力|处理器|芯片组|内存|本地存储|形态|技术规格)", table)
    if not header_match:
        return ""
    header = header_match.group(1)
    models = _table_models(header)
    if not models:
        return ""
    subject_key = _compact_text(subject).lower()
    column = next((index for index, model in enumerate(models) if subject_key in _compact_text(model).lower()), -1)
    if column < 0:
        return ""
    metric_anchor = _table_metric_anchor(question)
    if not metric_anchor:
        return ""
    start = table.find(metric_anchor)
    if start < 0 and "循环流量" in metric_anchor:
        side = "一次侧" if "一次侧" in question else "二次侧" if "二次侧" in question else ""
        side_start = table.find(side) if side else -1
        start = table.find("循环流量", max(0, side_start))
    if start < 0:
        return ""
    row = _table_metric_row(table, start)
    values = _row_numeric_values(row)
    if len(values) > column:
        return values[column]
    return ""


def _table_metric_row(table: str, start: int) -> str:
    row = table[start : start + 220]
    next_markers = [
        "过滤器精度",
        "接口尺寸",
        "二次侧",
        "供回液温度",
        "循环介质",
        "补液泵",
        "电源制式",
        "功率",
        "最大工作压力",
        "最大承压",
        "运行重量",
        "外形尺寸",
        "芯片组",
        "本地存储",
        "RAID",
        "网络",
        "冷板",
        "供电",
        "工作温度",
        "产品认证",
    ]
    for marker in next_markers:
        position = row.find(marker, 1)
        if position > 0:
            return row[:position]
    return row


def _row_numeric_values(row: str) -> list[str]:
    values: list[str] = []
    for match in re.finditer(
        r"(?:[<>≤≥]|约|~)?\s?(?:[$€¥￥]\d+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s?(?:%|万|亿|个|倍|小时|分钟|周|年|kg|kW|MWh|GW|GB|TB|英寸|LPM|°C|℃|mm|cm|nm|μm|um|B|M))?",
        row,
        flags=re.IGNORECASE,
    ):
        value = _normalize_number_value(match.group(0))
        if value and value not in values:
            values.append(value)
    return values


def _table_models(header: str) -> list[str]:
    model_patterns = [
        r"FusionCool\s+\d+-\d+-[A-Z]",
        r"FusionServer\s+[A-Za-z0-9_-]+\s+V\d",
        r"[A-Z]{1,4}\d+[A-Z]?\s+V\d",
    ]
    models: list[str] = []
    for pattern in model_patterns:
        for match in re.finditer(pattern, header, flags=re.IGNORECASE):
            value = re.sub(r"\s+", " ", match.group(0)).strip()
            if value not in models:
                models.append(value)
    return models


def _table_metric_anchor(question: str) -> str:
    for anchor in [
        "循环流量",
        "换热能力",
        "内存",
        "本地存储",
        "形态",
        "功率",
        "工作温度",
        "过滤器精度",
        "接口尺寸",
        "最大工作压力",
        "最大承压",
    ]:
        if anchor in question:
            return anchor
    return ""


def _open_ended_answer(question: str, hits: list[dict[str, Any]]) -> str:
    if not hits:
        return ""
    parts: list[str] = []
    seen: set[str] = set()
    for hit in hits[:5]:
        text = _hit_answer_text(hit)
        if _looks_like_toc(str(hit.get("title", "")), text):
            continue
        window = _best_relevant_window(question, text, width=520)
        for sentence in _split_evidence_sentences(window):
            key = _compact_text(sentence)[:80]
            if len(key) < 8 or key in seen:
                continue
            seen.add(key)
            parts.append(sentence)
            if len(parts) >= 5:
                break
        if len(parts) >= 5:
            break
    if not parts:
        parts = [_best_relevant_window(question, _hit_answer_text(hits[0]), width=620)]
    answer = "；".join(part.strip("；; ") for part in parts if part.strip())
    return answer[:900].strip()


def _split_evidence_sentences(text: str) -> list[str]:
    normalized = re.sub(r"\s+", " ", text).strip()
    if not normalized:
        return []
    raw_parts = re.split(r"(?<=[。！？；;])\s*|(?:\s+-\s+)|(?:\s+•\s+)", normalized)
    sentences = [part.strip(" -•；;") for part in raw_parts if len(part.strip()) >= 8]
    if len(sentences) <= 1:
        return [normalized]
    return sentences


def _entity_match_multiplier(question: str, quote: str) -> float:
    specific = [
        token
        for token in _entity_tokens(question)
        if token.upper() not in GENERIC_ENTITY_TOKENS and _entity_specificity(token) >= 10
    ]
    if not specific:
        return 1.0
    quote_norm = quote.lower()
    if any(token.lower() in quote_norm for token in specific[:3]):
        return 1.0
    if re.search(r"\b(?:G\d{4}|[1-9]\d{3}[A-Za-z]?H|FusionServer\s+[A-Za-z0-9_-]+)", quote, flags=re.IGNORECASE):
        return 0.45
    return 1.0


def _question_option_prior(question: str, option: str) -> float:
    if "急性" in question and "短期" in option:
        return 18.0
    if "慢性" in question and "长期" in option:
        return 12.0
    if "安全警示" in question and "人身伤害" in question:
        if option in {"危险", "警告", "注意"}:
            return 40.0
        if option in {"须知", "说明"}:
            return -40.0
    return 0.0


def _option_anchor_coverage(option: str, text: str) -> float:
    compact_text = _compact_text(text).lower()
    tokens = [
        token
        for token in re.findall(r"[\u4e00-\u9fff]{2,}|[A-Za-z][A-Za-z0-9_\-]+|\d+(?:\.\d+)?%?", option)
        if token not in {"检测", "功能", "支持", "能力", "错误", "故障"}
    ]
    for term in ["高温", "配置", "初始化", "可纠正", "不可纠正", "超门限", "预测", "隔离", "容量不足", "风险区域", "ECC", "UCE", "CE"]:
        if term in option and term not in tokens:
            tokens.append(term)
    if "内存" in option and "内存" not in tokens:
        tokens.append("内存")
    if not tokens:
        return 0.0
    hits = 0
    score = 0.0
    for token in tokens:
        compact_token = _compact_text(token).lower()
        if compact_token in compact_text:
            hits += 1
            score += min(8.0, len(token) * 1.6)
    if hits >= max(1, len(tokens) - 1):
        score += 6.0
    return score


def _proximity_score(question: str, option: str, text: str) -> float:
    option_positions = [match.start() for match in re.finditer(re.escape(option), text, flags=re.IGNORECASE)]
    if not option_positions:
        option_positions = [
            match.start()
            for term in _query_anchors(option)
            if len(term) >= 2
            for match in re.finditer(re.escape(term), text, flags=re.IGNORECASE)
        ]
    if not option_positions:
        return 0.0

    anchors = [anchor for anchor in _query_anchors(question) if len(anchor) >= 3 and not re.fullmatch(r"\d+(?:\.\d+)?%?", anchor)]
    best = 0.0
    for anchor in anchors[:30]:
        for match in re.finditer(re.escape(anchor), text, flags=re.IGNORECASE):
            distance = min(abs(position - match.start()) for position in option_positions)
            best = max(best, len(anchor) * max(0.0, 1.0 - distance / 80.0))
    return best


def _relation_score(question: str, option: str, text: str) -> float:
    compact_text = _compact_text(text)
    compact_option = _compact_text(option)
    if not compact_text or not compact_option:
        return 0.0
    option_positions = [match.start() for match in re.finditer(re.escape(compact_option), compact_text, flags=re.IGNORECASE)]
    if not option_positions:
        option_positions = [
            match.start()
            for token in re.findall(r"\d+(?:\.\d+)?%?|[A-Za-z][A-Za-z0-9_\-™]+", compact_option)
            for match in re.finditer(re.escape(token), compact_text, flags=re.IGNORECASE)
        ]
    if not option_positions:
        return 0.0

    best = 0.0
    for phrase in _relation_phrases(question):
        compact_phrase = _compact_text(phrase)
        for phrase_match in re.finditer(re.escape(compact_phrase), compact_text, flags=re.IGNORECASE):
            phrase_start = phrase_match.start()
            phrase_end = phrase_match.end()
            for position in option_positions:
                if position <= phrase_start:
                    gap = phrase_start - (position + len(compact_option))
                    if 0 <= gap <= 10:
                        best = max(best, 14.0 + min(len(compact_phrase), 8))
                elif position >= phrase_end:
                    gap = position - phrase_end
                    between = compact_text[phrase_end:position]
                    if 0 <= gap <= 18 and not re.search(r"[、，,；;]", between):
                        best = max(best, 8.0 + min(len(compact_phrase), 8) * 0.5)
    return best


def _relation_phrases(question: str) -> list[str]:
    phrases: list[str] = []
    seen: set[str] = set()

    def add(phrase: str) -> None:
        cleaned = phrase.strip()
        if len(cleaned) < 3 or cleaned in seen:
            return
        seen.add(cleaned)
        phrases.append(cleaned)

    for match in re.finditer(r"面向([\u4e00-\u9fff]{2,10}?)(?:的|相关|商业|培训|[，,。？?]|$)", question):
        add(f"面向{match.group(1)}")

    for anchor in _query_anchors(question):
        if len(anchor) < 3 or len(anchor) > 10:
            continue
        if not any(marker in anchor for marker in ["面向", "默认", "自定义", "急性", "短期", "中期", "长期"]):
            continue
        add(anchor)
    return phrases[:12]


def _compact_text(value: str) -> str:
    return re.sub(r"\s+", "", value)


def _normalized_option_core(value: str) -> str:
    normalized = re.sub(r"[\s\"'“”‘’、，,。.;；:：()（）\[\]【】《》<>/\\-]+", "", value)
    normalized = re.sub(r"^(坚持|秉承|围绕|通过|采用|具备|培养|支持|实现|提供)", "", normalized)
    normalized = normalized.replace("的", "")
    return normalized.lower()


def _is_meaningful_option_core(value: str) -> bool:
    if len(value) < 6:
        return False
    if re.fullmatch(r"\d+(?:\.\d+)?(?:年|次|个|%|w|gb|tb)?", value, flags=re.IGNORECASE):
        return False
    return len(re.findall(r"[\u4e00-\u9fff]", value)) >= 4


def _target_year_score(question: str, option: str, text: str) -> float:
    if not re.search(r"目标|愿景|规划|战略", question):
        return 0.0
    year_match = re.search(r"(\d{4})", option)
    if not year_match:
        return 0.0
    if "可持续发展" in question and "可持续发展" not in text:
        return 0.0
    year = year_match.group(1)
    compact = _compact_text(text)
    best = 0.0
    for marker in ["愿景", "目标"]:
        for marker_match in re.finditer(marker, compact):
            for year_match_in_text in re.finditer(year, compact):
                distance = abs(year_match_in_text.start() - marker_match.end())
                if distance <= 24:
                    best = max(best, 8.0 * (1.0 - distance / 32.0))
    if re.search(rf"到{year}年", compact):
        best = max(best, 6.0)
    return best


def _unit_match_bonus(question: str, option: str) -> float:
    score = 0.0
    if any(token in question for token in ["准确率", "良率", "比例", "百分比", "率是多少"]) and "%" in option:
        score += 8.0
    if "多少个" in question and "个" in option:
        score += 4.0
    if re.search(r"成本|价格|金额|市场规模|规模", question) and re.search(r"[$€¥￥]|亿|万|B|M", option, re.IGNORECASE):
        score += 5.0
    return score


def _parse_options(raw: Any) -> list[Any]:
    if isinstance(raw, list):
        return raw
    if not raw:
        return []
    try:
        parsed = json.loads(str(raw))
        return parsed if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []


def _option_text(option: Any) -> str:
    if isinstance(option, dict):
        return " ".join(str(value) for value in option.values())
    return str(option)


def _query_anchors(query: str) -> list[str]:
    chinese = re.sub(r"[^\u4e00-\u9fff]", "", query)
    for noise in ["以下哪些", "以下", "哪些", "多少", "什么", "请问", "关于", "的是", "是否"]:
        chinese = chinese.replace(noise, "")
    anchors: list[str] = []
    max_len = min(8, len(chinese))
    for size in range(max_len, 1, -1):
        for index in range(0, len(chinese) - size + 1):
            anchor = chinese[index : index + size]
            if anchor not in anchors:
                anchors.append(anchor)
    anchors.extend(re.findall(r"[A-Za-z][A-Za-z0-9_\-™]+|\d+(?:\.\d+)?%?", query))
    return anchors


NUMBER_PATTERNS = [
    (r"(?:[<>≤≥]|约|~)?\s?[$€¥￥]\d+(?:\.\d+)?\s?(?:B|M|万|亿)?", 3.0),
    (r"(?:[<>≤≥]|约|~)?\s?\d+(?:\.\d+)?\s?%", 2.8),
    (
        r"(?:[<>≤≥]|约|~)?\s?\d+(?:\.\d+)?\s?"
        r"(?:B|M|万|亿|个|倍|小时|分钟|周|年|kg|kW|MWh|GW|GB|TB|英寸|LPM|°C|℃|mm|cm|nm|μm|um)",
        2.2,
    ),
    (r"\d+(?:\.\d+)?", 0.5),
]


def _short_answer(question: str, quotes: list[str]) -> str:
    text = " ".join(quotes)
    table_answer = _table_aligned_value(question, text)
    if table_answer:
        return table_answer
    gpu_answer = _gpu_count_answer(question, text)
    if gpu_answer:
        return gpu_answer
    version_answer = _document_version_answer(question, text)
    if version_answer:
        return version_answer
    chapter_answer = _chapter_count_answer(question, text)
    if chapter_answer:
        return chapter_answer
    descriptive_answer = _descriptive_short_answer(question, text)
    if descriptive_answer:
        return descriptive_answer
    best_match: tuple[float, str] | None = None
    seen_spans: set[tuple[int, int]] = set()
    for pattern, base_score in NUMBER_PATTERNS:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            span = (match.start(), match.end())
            if span in seen_spans:
                continue
            seen_spans.add(span)
            value = _normalize_number_value(match.group(0))
            score = base_score + _number_relevance(question, text, match.start(), match.end(), value)
            if best_match is None or score > best_match[0]:
                best_match = (score, value)
    if best_match:
        return best_match[1]
    return text[:80].strip()


def _gpu_count_answer(question: str, text: str) -> str:
    if not re.search(r"GPU|算力", question, flags=re.IGNORECASE):
        return ""
    direct = re.search(r"(?:单柜|最多|最大|可提供|支持)[^\d]{0,8}(\d+)\s*个?\s*GPU", text, flags=re.IGNORECASE)
    if direct:
        return f"{direct.group(1)}个GPU"
    node = re.search(r"单节点\s*(\d+)\s*GPU", text, flags=re.IGNORECASE)
    rack = re.search(r"单柜\s*(\d+)\s*节点", text)
    if node and rack:
        return f"{int(node.group(1)) * int(rack.group(1))}个GPU"
    return ""


def _descriptive_short_answer(question: str, text: str) -> str:
    compact_question = _compact_text(question)
    subject = _primary_subject(question)
    window = _best_relevant_window(question, text, width=420)
    if re.search(r"超级芯片名称|芯片名称|采用.*芯片", compact_question):
        match = re.search(r"采用\s*([^，。；;\n]{2,80}?超级芯片)", window, flags=re.IGNORECASE)
        if match:
            return _clean_short_phrase(match.group(1))
    if re.search(r"什么类型的服务器|是一款什么类型|推出的.*服务器", compact_question):
        patterns = [
            rf"{re.escape(subject)}[^。；;]{{0,40}}?是[^，。；;]*?推出的([^，。；;]{{2,80}}?服务器)" if subject else "",
            r"推出的([^，。；;]{2,80}?服务器)",
            r"是[^，。；;]{0,20}?([^，。；;]{2,80}?服务器)",
        ]
        for pattern in [item for item in patterns if item]:
            match = re.search(pattern, window, flags=re.IGNORECASE)
            if match:
                return _clean_short_phrase(match.group(1))
    if re.search(r"形态(?:规格)?是什么|几U|多少U", compact_question):
        match = re.search(r"(?:形态|规格|是)\s*[:：]?\s*([1-9]\d?\s*U[^，。；;]{0,30})", window, flags=re.IGNORECASE)
        if match:
            return _clean_short_phrase(match.group(1))
        match = re.search(r"([1-9]\d?\s*U[^，。；;]{0,20}?服务器)", window, flags=re.IGNORECASE)
        if match:
            return _clean_short_phrase(match.group(1))
    return ""


def _best_relevant_window(question: str, text: str, width: int = 360) -> str:
    if not text:
        return ""
    anchors = [_primary_subject(question), *_salient_phrases(question), *_query_anchors(question)[:16]]
    best_start = 0
    best_score = -1.0
    for anchor in anchors:
        if not anchor:
            continue
        for match in re.finditer(re.escape(anchor), text, flags=re.IGNORECASE):
            start = max(0, match.start() - width // 3)
            window = text[start : min(len(text), start + width)]
            score = _score(question, window) + _page_affinity_score(question, "", window)
            if score > best_score:
                best_score = score
                best_start = start
    return re.sub(r"\s+", " ", text[best_start : min(len(text), best_start + width)]).strip()


def _clean_short_phrase(value: str) -> str:
    phrase = re.sub(r"\s+", " ", value).strip(" ：:，,。.;；、")
    phrase = re.sub(r"^(一款|一种|具有广泛用途的|新一代的?)", "", phrase)
    return phrase[:120].strip()


def _document_version_answer(question: str, text: str) -> str:
    if "文档版本" not in question:
        return ""
    match = re.search(r"文档版本\s*([A-Za-z]?\d+(?:\.\d+)*)", text, flags=re.IGNORECASE)
    return match.group(1) if match else ""


def _chapter_count_answer(question: str, text: str) -> str:
    if not re.search(r"几章|多少章|多少个章节|章节", question):
        return ""
    match = re.search(r"([一二三四五六七八九十两\d]+)\s*个?\s*(章节|章)", text)
    if not match:
        return ""
    return re.sub(r"\s+", "", match.group(0))


def _normalize_number_value(value: str) -> str:
    normalized = value.replace(" ", "").replace("％", "%").replace("￥", "¥")
    return normalized.strip("，,。.;；:：、）)]】")


def _number_relevance(question: str, text: str, start: int, end: int, value: str) -> float:
    window = text[max(0, start - 48) : min(len(text), end + 48)]
    score = 0.0
    for anchor in _query_anchors(question):
        if len(anchor) < 3:
            continue
        distances = [
            min(abs(match.start() - end), abs(match.end() - start))
            for match in re.finditer(re.escape(anchor), text, flags=re.IGNORECASE)
        ]
        if not distances:
            continue
        weight = 0.4 if re.search(r"[A-Za-z]", anchor) else 1.0
        score += len(anchor) * weight * max(0.0, 1.0 - min(distances) / 60)
    if "%" in value:
        score += 7.0 if re.search(r"准确率|良率|比例|百分比|率", question) else 2.0
    elif re.search(r"准确率|良率|比例|百分比|率", question):
        score -= 2.0
    if re.search(r"[$€¥]", value):
        score += 7.0 if re.search(r"成本|价格|金额|市场规模|规模", question) else 2.0
    if re.search(r"\b[BMG]B?\b|万|亿", value, re.IGNORECASE) and re.search(r"规模|容量|内存|存储|金额", question):
        score += 4.0
    if "英寸" in value and "英寸" in question:
        score += 2.0
    if re.fullmatch(r"\d{4}年?", value) and value[:4] in question and re.search(r"准确率|良率|成本|价格|数量|多少", question):
        score -= 6.0
    if re.fullmatch(r"\d+(?:\.\d+)?", value) and start <= 4:
        score -= 3.0
    if any(anchor in window for anchor in ["率", "比例", "提升", "降低", "成本", "金额", "数量", "年份"]):
        score += 1.0
    return score


def _has_answer(answer: Any) -> bool:
    if answer is None or answer == "":
        return False
    if isinstance(answer, list):
        return bool(answer)
    return True
