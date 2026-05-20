from backend.app.db import connect, init_db


def test_schema_creates_core_tables(tmp_path):
    db_path = tmp_path / "app.db"

    init_db(db_path)
    conn = connect(db_path)
    tables = {row[0] for row in conn.execute("select name from sqlite_master where type='table'")}

    assert {"documents", "pages", "chunks", "facts", "answers", "runs"}.issubset(tables)
    assert "chunks_fts" in tables
