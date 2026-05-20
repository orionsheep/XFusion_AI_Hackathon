create table if not exists documents (
  id integer primary key autoincrement,
  filename text not null,
  path text not null,
  sha256 text not null unique,
  kind text not null,
  status text not null default 'pending',
  created_at text not null default current_timestamp,
  updated_at text not null default current_timestamp
);

create table if not exists pages (
  id integer primary key autoincrement,
  doc_id integer not null references documents(id) on delete cascade,
  page_no integer not null,
  title text not null default '',
  text text not null default '',
  visual_caption text not null default '',
  thumbnail_path text not null default '',
  raw_json text not null default '{}',
  unique(doc_id, page_no)
);

create virtual table if not exists pages_fts using fts5(
  title,
  text,
  visual_caption,
  content='pages',
  content_rowid='id'
);

create trigger if not exists pages_ai after insert on pages begin
  insert into pages_fts(rowid, title, text, visual_caption)
  values (new.id, new.title, new.text, new.visual_caption);
end;

create trigger if not exists pages_ad after delete on pages begin
  insert into pages_fts(pages_fts, rowid, title, text, visual_caption)
  values ('delete', old.id, old.title, old.text, old.visual_caption);
end;

create trigger if not exists pages_au after update on pages begin
  insert into pages_fts(pages_fts, rowid, title, text, visual_caption)
  values ('delete', old.id, old.title, old.text, old.visual_caption);
  insert into pages_fts(rowid, title, text, visual_caption)
  values (new.id, new.title, new.text, new.visual_caption);
end;

create table if not exists chunks (
  id integer primary key autoincrement,
  page_id integer not null references pages(id) on delete cascade,
  chunk_text text not null,
  token_count integer not null default 0,
  embedding_id text
);

create virtual table if not exists chunks_fts using fts5(
  chunk_text,
  content='chunks',
  content_rowid='id'
);

create trigger if not exists chunks_ai after insert on chunks begin
  insert into chunks_fts(rowid, chunk_text)
  values (new.id, new.chunk_text);
end;

create trigger if not exists chunks_ad after delete on chunks begin
  insert into chunks_fts(chunks_fts, rowid, chunk_text)
  values ('delete', old.id, old.chunk_text);
end;

create trigger if not exists chunks_au after update on chunks begin
  insert into chunks_fts(chunks_fts, rowid, chunk_text)
  values ('delete', old.id, old.chunk_text);
  insert into chunks_fts(rowid, chunk_text)
  values (new.id, new.chunk_text);
end;

create table if not exists facts (
  id integer primary key autoincrement,
  page_id integer not null references pages(id) on delete cascade,
  subject text not null default '',
  predicate text not null default '',
  value text not null,
  unit text not null default '',
  context text not null default ''
);

create table if not exists runs (
  id text primary key,
  corpus_id text not null default '',
  question_set_path text not null default '',
  output_path text not null default '',
  started_at text not null default current_timestamp,
  finished_at text
);

create table if not exists answers (
  run_id text not null references runs(id) on delete cascade,
  task_id text not null,
  question_type text not null,
  answer_json text not null,
  evidence_json text not null default '[]',
  confidence real,
  latency_ms real,
  status text not null default 'success',
  primary key (run_id, task_id)
);
