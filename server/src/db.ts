import Database from 'better-sqlite3';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,
  nickname      TEXT NOT NULL,
  client_ip     TEXT NOT NULL,
  question_ids  TEXT NOT NULL, -- JSON string[20], 출제 순서
  option_orders TEXT NOT NULL, -- JSON number[20][4], 화면 i번째 보기 = 원래 options[order[i]]
  started_at    TEXT NOT NULL, -- ISO 8601 (서버 시각)
  finished_at   TEXT
);
CREATE INDEX IF NOT EXISTS sessions_ip_started ON sessions (client_ip, started_at);

CREATE TABLE IF NOT EXISTS answers (
  session_id  TEXT NOT NULL REFERENCES sessions (id),
  position    INTEGER NOT NULL, -- 출제 순서 (0~19)
  question_id TEXT NOT NULL,
  category    TEXT NOT NULL,
  choice      INTEGER NOT NULL, -- 화면 순서 기준
  correct     INTEGER NOT NULL, -- 0 | 1
  answered_at TEXT NOT NULL,
  PRIMARY KEY (session_id, position)
);

CREATE TABLE IF NOT EXISTS score_records (
  id                  TEXT PRIMARY KEY,
  session_id          TEXT NOT NULL UNIQUE REFERENCES sessions (id),
  nickname            TEXT NOT NULL,
  score               INTEGER NOT NULL,
  correct_by_category TEXT NOT NULL, -- JSON
  duration_sec        INTEGER NOT NULL,
  created_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS score_records_rank ON score_records (score DESC, duration_sec ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS score_records_created ON score_records (created_at);
`;

/** 파일 경로 또는 ':memory:'로 DB를 열고 스키마를 만든다. */
export function openDatabase(file: string): Db {
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}
