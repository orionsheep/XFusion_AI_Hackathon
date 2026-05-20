from __future__ import annotations

import json
import sqlite3
from typing import Iterable

from .models import PageRecord
from .services.rag_index import build_chunks, extract_numeric_facts, table_contexts, table_numeric_facts


class PageRepository:
    def __init__(self, conn: sqlite3.Connection) -> None:
        self.conn = conn

    def add_pages(self, document_pk: int, pages: Iterable[PageRecord]) -> None:
        page_list = list(pages)
        rows = [
            (
                document_pk,
                page.page,
                page.title,
                page.text,
                page.visual_caption,
                page.thumbnail_path,
                json.dumps(
                    {
                        "tables": page.tables,
                        "entities": page.entities,
                        "numbers": page.numbers,
                        "kind": page.kind,
                        "docId": page.doc_id,
                    },
                    ensure_ascii=False,
                ),
            )
            for page in page_list
        ]
        self.conn.executemany(
            """
            insert into pages (doc_id, page_no, title, text, visual_caption, thumbnail_path, raw_json)
            values (?, ?, ?, ?, ?, ?, ?)
            on conflict(doc_id, page_no) do update set
              title=excluded.title,
              text=excluded.text,
              visual_caption=excluded.visual_caption,
              thumbnail_path=excluded.thumbnail_path,
              raw_json=excluded.raw_json
            """,
            rows,
        )
        self._add_derived_indexes(document_pk, page_list)

    def _add_derived_indexes(self, document_pk: int, pages: list[PageRecord]) -> None:
        page_rows = {
            int(row["page_no"]): int(row["id"])
            for row in self.conn.execute("select id, page_no from pages where doc_id = ?", (document_pk,)).fetchall()
        }
        for page in pages:
            page_id = page_rows.get(page.page)
            if page_id is None:
                continue
            self.conn.execute("delete from chunks where page_id = ?", (page_id,))
            self.conn.execute("delete from facts where page_id = ?", (page_id,))
            base_text = " ".join([page.title, page.text, page.visual_caption])
            table_texts = table_contexts(page.tables)
            chunks = build_chunks(base_text)
            for table_text in table_texts:
                chunks.extend(build_chunks(table_text, max_chars=520, overlap_chars=0))
            deduped_chunks = []
            seen_chunk_texts = set()
            for chunk in chunks:
                chunk_text = str(chunk["chunkText"])
                if chunk_text in seen_chunk_texts:
                    continue
                seen_chunk_texts.add(chunk_text)
                deduped_chunks.append(chunk)
            chunk_rows = [
                (page_id, chunk["chunkText"], chunk["tokenCount"], chunk["embeddingId"])
                for chunk in deduped_chunks
            ]
            if chunk_rows:
                self.conn.executemany(
                    """
                    insert into chunks (page_id, chunk_text, token_count, embedding_id)
                    values (?, ?, ?, ?)
                    """,
                    chunk_rows,
                )
            facts = extract_numeric_facts(base_text) + table_numeric_facts(page.tables)
            deduped_facts = []
            seen_facts = set()
            for fact in facts:
                key = (fact["subject"], fact["predicate"], fact["value"], fact["context"])
                if key in seen_facts:
                    continue
                seen_facts.add(key)
                deduped_facts.append(fact)
            fact_rows = [
                (page_id, fact["subject"], fact["predicate"], fact["value"], fact["unit"], fact["context"])
                for fact in deduped_facts
            ]
            if fact_rows:
                self.conn.executemany(
                    """
                    insert into facts (page_id, subject, predicate, value, unit, context)
                    values (?, ?, ?, ?, ?, ?)
                    """,
                    fact_rows,
                )
