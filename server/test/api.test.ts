import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AnswerResult, CreateSessionResponse, FinishSessionResponse, PublicQuestion } from '../../src/lib/apiTypes';
import { CATEGORIES, type Question } from '../../src/lib/types';
import { createApp } from '../src/app';
import { loadBannedWords, loadQuestions } from '../src/content';
import { openDatabase, type Db } from '../src/db';

const QUESTIONS = loadQuestions(resolve(__dirname, '../../src/data/questions.json'));
const BANNED = loadBannedWords(resolve(__dirname, '../data/banned-words.txt'));
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

/** 화면 순서로 섞인 보기에서 정답이 몇 번째인지 (테스트만 문제 풀을 볼 수 있다) */
function correctChoice(q: PublicQuestion): number {
  const original = byId.get(q.id)!;
  return q.options.indexOf(original.options[original.answerIndex]);
}

let db: Db;
let clock: number;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = openDatabase(':memory:');
  clock = Date.parse('2026-12-02T03:00:00.000Z'); // 수요일
  app = createApp({ db, questions: QUESTIONS, bannedWords: BANNED, now: () => new Date(clock) });
});

function createSession(nickname: string, ip = '10.0.0.1') {
  return request(app).post('/api/sessions').set('X-Forwarded-For', ip).send({ nickname });
}

/** 한 판을 처음부터 끝까지 푼다. correctCount개만 맞히고, 문제마다 secPerQuestion초가 흐른다. */
async function playFullGame(nickname: string, correctCount: number, secPerQuestion: number, ip?: string) {
  const created = await createSession(nickname, ip);
  expect(created.status).toBe(201);
  const { sessionId, questions } = created.body as CreateSessionResponse;
  for (const [i, q] of questions.entries()) {
    clock += secPerQuestion * 1000;
    const right = correctChoice(q);
    const choice = i < correctCount ? right : (right + 1) % 4;
    const res = await request(app).post(`/api/sessions/${sessionId}/answers`).send({ questionId: q.id, choice });
    expect(res.status).toBe(200);
  }
  const finished = await request(app).post(`/api/sessions/${sessionId}/finish`);
  expect(finished.status).toBe(200);
  return { sessionId, ...(finished.body as FinishSessionResponse) };
}

describe('POST /api/sessions (문제 출제)', () => {
  it('카테고리 순서대로 5문제씩 20문제를 주고, 정답과 해설은 넣지 않는다', async () => {
    const res = await createSession('홍길동');
    expect(res.status).toBe(201);
    const body = res.body as CreateSessionResponse;
    expect(body.nickname).toBe('홍길동');
    expect(body.questions).toHaveLength(20);
    expect(body.questions.map((q) => q.category)).toEqual(CATEGORIES.flatMap((c) => Array(5).fill(c)));
    expect(new Set(body.questions.map((q) => q.id)).size).toBe(20);

    for (const q of body.questions) {
      expect(Object.keys(q).sort()).toEqual(['category', 'id', 'options', 'question']);
      // 보기는 섞여 있어도 원래 보기 4개와 같은 집합이다.
      expect([...q.options].sort()).toEqual([...byId.get(q.id)!.options].sort());
    }
    expect(JSON.stringify(body)).not.toMatch(/answerIndex|explanation/);
  });

  it('닉네임 규칙(F-2)에 맞지 않으면 400', async () => {
    for (const nickname of ['a', '열한글자닉네임입니다요', '공백 있음', 'hi!']) {
      const res = await createSession(nickname);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_nickname');
    }
    expect((await request(app).post('/api/sessions').send({})).status).toBe(400);
  });

  it('금칙어가 들어간 닉네임은 대소문자와 관계없이 거부한다', async () => {
    for (const nickname of ['씨발놈', 'FuckYou', 'xxShitxx']) {
      const res = await createSession(nickname);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('banned_nickname');
    }
    expect((await createSession('시바견사랑')).status).toBe(201);
  });

  it('같은 IP에서 1분에 10개까지만 만들 수 있다', async () => {
    for (let i = 0; i < 10; i++) expect((await createSession(`player${i}`)).status).toBe(201);

    const blocked = await createSession('player10');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('rate_limited');
    expect(blocked.headers['retry-after']).toBe('60');

    // 다른 IP는 영향을 받지 않는다.
    expect((await createSession('other', '10.0.0.2')).status).toBe(201);
    // 1분이 지나면 다시 만들 수 있다.
    clock += 60_001;
    expect((await createSession('player11')).status).toBe(201);
  });

  it('거부된 요청은 횟수에 세지 않는다', async () => {
    for (let i = 0; i < 9; i++) await createSession(`player${i}`);
    for (let i = 0; i < 5; i++) await createSession('!');
    expect((await createSession('player9')).status).toBe(201);
    expect((await createSession('player10')).status).toBe(429);
  });
});

describe('POST /api/sessions/:id/answers (답안 제출)', () => {
  let session: CreateSessionResponse;
  beforeEach(async () => {
    session = (await createSession('홍길동')).body as CreateSessionResponse;
  });
  const submit = (body: object, id = session.sessionId) =>
    request(app).post(`/api/sessions/${id}/answers`).send(body);

  it('정답이면 correct: true와 같은 위치를 돌려준다', async () => {
    const q = session.questions[0];
    const choice = correctChoice(q);
    const res = await submit({ questionId: q.id, choice });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      questionId: q.id,
      choice,
      correct: true,
      answerIndex: choice,
      explanation: byId.get(q.id)!.explanation,
      answeredCount: 1,
    } satisfies AnswerResult);
  });

  it('오답이면 화면 순서 기준의 정답 위치를 알려 준다', async () => {
    const q = session.questions[3];
    const right = correctChoice(q);
    const res = await submit({ questionId: q.id, choice: (right + 2) % 4 });
    expect(res.body.correct).toBe(false);
    expect(res.body.answerIndex).toBe(right);
    const original: Question = byId.get(q.id)!;
    expect(q.options[res.body.answerIndex]).toBe(original.options[original.answerIndex]);
  });

  it('이미 답한 문제를 다시 내면 409로 거부하고 처음 결과를 그대로 알려 준다', async () => {
    const q = session.questions[0];
    const right = correctChoice(q);
    await submit({ questionId: q.id, choice: (right + 1) % 4 });

    const again = await submit({ questionId: q.id, choice: right });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('already_answered');
    expect(again.body.result).toMatchObject({ choice: (right + 1) % 4, correct: false, answerIndex: right });
  });

  it('형식이 잘못되거나 이번 판에 없는 문제면 400, 없는 세션이면 404', async () => {
    const q = session.questions[0];
    expect((await submit({ questionId: q.id, choice: 4 })).status).toBe(400);
    expect((await submit({ questionId: q.id, choice: 1.5 })).status).toBe(400);
    expect((await submit({ questionId: q.id })).status).toBe(400);

    const outside = QUESTIONS.find((p) => !session.questions.some((s) => s.id === p.id))!;
    const res = await submit({ questionId: outside.id, choice: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('question_not_in_session');

    expect((await submit({ questionId: q.id, choice: 0 }, 'no-such-session')).status).toBe(404);
  });

  it('JSON이 깨진 요청은 400', async () => {
    const res = await request(app)
      .post(`/api/sessions/${session.sessionId}/answers`)
      .set('Content-Type', 'application/json')
      .send('{"questionId":');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
  });
});

describe('POST /api/sessions/:id/finish (결과 저장)', () => {
  it('서버가 채점하고, 소요 시간은 서버 시각으로 계산한다', async () => {
    const result = await playFullGame('홍길동', 13, 7);
    expect(result.record).toMatchObject({ nickname: '홍길동', score: 65, durationSec: 140 });
    // 앞에서부터 13문제를 맞혔으니 한국사 5, 과학 5, 지리 3, 일반상식 0
    expect(result.record.correctByCategory).toEqual({ history: 5, science: 5, geography: 3, general: 0 });
    expect(result).toMatchObject({ rank: 1, total: 1 });
  });

  it("'결과 보기'를 늦게 눌러도 소요 시간은 마지막 답 시각까지만 센다", async () => {
    const created = (await createSession('느긋')).body as CreateSessionResponse;
    for (const q of created.questions) {
      clock += 5000;
      await request(app).post(`/api/sessions/${created.sessionId}/answers`).send({ questionId: q.id, choice: 0 });
    }
    clock += 600_000;
    const res = await request(app).post(`/api/sessions/${created.sessionId}/finish`);
    expect(res.body.record.durationSec).toBe(100);
  });

  it('20문제를 다 풀지 않은 세션은 기록하지 않는다 (중도 이탈)', async () => {
    const created = (await createSession('중도이탈')).body as CreateSessionResponse;
    for (const q of created.questions.slice(0, 19)) {
      await request(app).post(`/api/sessions/${created.sessionId}/answers`).send({ questionId: q.id, choice: 0 });
    }
    const res = await request(app).post(`/api/sessions/${created.sessionId}/finish`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('incomplete_session');

    const board = await request(app).get('/api/leaderboard');
    expect(board.body).toEqual({ period: 'all', total: 0, records: [] });
  });

  it('finish를 다시 불러도 기록은 하나만 생기고 같은 기록을 돌려준다', async () => {
    const first = await playFullGame('재시도', 10, 3);
    clock += 30_000;
    const again = await request(app).post(`/api/sessions/${first.sessionId}/finish`);
    expect(again.status).toBe(200);
    expect(again.body.record).toEqual(first.record);
    expect((await request(app).get('/api/leaderboard')).body.total).toBe(1);
  });

  it('없는 세션이면 404', async () => {
    expect((await request(app).post('/api/sessions/nope/finish')).status).toBe(404);
  });
});

describe('GET /api/leaderboard (순위표)', () => {
  it('점수 → 소요 시간 → 기록 일시 순으로 정렬하고, 결과의 순위와 일치한다', async () => {
    const slowTop = await playFullGame('느린만점', 20, 10); // 100점, 200초
    const fastTop = await playFullGame('빠른만점', 20, 5); // 100점, 100초
    const mid = await playFullGame('중간', 15, 1); // 75점, 20초
    const tieEarly = await playFullGame('동점먼저', 10, 4); // 50점, 80초
    const tieLate = await playFullGame('동점나중', 10, 4); // 50점, 80초 (나중에 기록)

    // 각자 기록한 시점의 순위. '느린만점'은 기록할 때는 1위였다.
    expect([slowTop.rank, fastTop.rank, mid.rank, tieEarly.rank, tieLate.rank]).toEqual([1, 1, 3, 4, 5]);
    expect(tieLate.total).toBe(5);
    // 지금 다시 물으면 '빠른만점'에 밀려 2위다.
    const slowNow = await request(app).post(`/api/sessions/${slowTop.sessionId}/finish`);
    expect(slowNow.body).toMatchObject({ rank: 2, total: 5 });

    const res = await request(app).get('/api/leaderboard?period=all');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(5);
    expect(res.body.records.map((r: { nickname: string }) => r.nickname)).toEqual([
      '빠른만점',
      '느린만점',
      '중간',
      '동점먼저',
      '동점나중',
    ]);
  });

  it("'week'는 이번 주(월요일 0시 이후) 기록만 보여 준다", async () => {
    await playFullGame('지난주', 20, 1);
    clock += 8 * 24 * 3600 * 1000; // 8일 뒤 → 반드시 다른 주
    await playFullGame('이번주', 5, 1);

    const week = await request(app).get('/api/leaderboard?period=week');
    expect(week.body.total).toBe(1);
    expect(week.body.records.map((r: { nickname: string }) => r.nickname)).toEqual(['이번주']);

    const all = await request(app).get('/api/leaderboard');
    expect(all.body.records.map((r: { nickname: string }) => r.nickname)).toEqual(['지난주', '이번주']);
  });

  it('상위 100개만 돌려주고 total은 전체 개수다', async () => {
    const insertSession = db.prepare(
      `INSERT INTO sessions (id, nickname, client_ip, question_ids, option_orders, started_at)
       VALUES (?, 'bulk', 'x', '[]', '[]', '2026-12-01T00:00:00.000Z')`,
    );
    const insertRecord = db.prepare(
      `INSERT INTO score_records (id, session_id, nickname, score, correct_by_category, duration_sec, created_at)
       VALUES (?, ?, ?, ?, '{}', 100, '2026-12-01T00:00:00.000Z')`,
    );
    for (let i = 0; i < 105; i++) {
      insertSession.run(`s${i}`);
      insertRecord.run(`r${i}`, `s${i}`, `p${i}`, i % 21 * 5);
    }
    const res = await request(app).get('/api/leaderboard');
    expect(res.body.total).toBe(105);
    expect(res.body.records).toHaveLength(100);
    expect(res.body.records[0].score).toBe(100);
  });

  it('period 값이 잘못되면 400', async () => {
    expect((await request(app).get('/api/leaderboard?period=month')).status).toBe(400);
  });
});

describe('POST /api/sessions/:id/reports (문제 오류 신고, 베타)', () => {
  let session: CreateSessionResponse;
  beforeEach(async () => {
    session = (await createSession('신고자')).body as CreateSessionResponse;
  });
  const report = (body: object, id = session.sessionId) => request(app).post(`/api/sessions/${id}/reports`).send(body);
  const answerFirst = () =>
    request(app)
      .post(`/api/sessions/${session.sessionId}/answers`)
      .send({ questionId: session.questions[0].id, choice: 0 });

  it('답을 낸 문제는 신고할 수 있고, 같은 판에서 같은 문제는 한 번만 받는다', async () => {
    await answerFirst();
    const q = session.questions[0];
    const res = await report({ questionId: q.id, reason: 'wrong_answer', comment: '  출처가 다릅니다  ' });
    expect(res.status).toBe(201);
    expect(db.prepare('SELECT question_id, reason, comment FROM question_reports').all()).toEqual([
      { question_id: q.id, reason: 'wrong_answer', comment: '출처가 다릅니다' },
    ]);

    const again = await report({ questionId: q.id, reason: 'other' });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('already_reported');
  });

  it('답을 내기 전에는 신고할 수 없다', async () => {
    const res = await report({ questionId: session.questions[0].id, reason: 'ambiguous' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('not_answered_yet');
  });

  it('사유가 없거나 설명이 너무 길거나 이번 판에 없는 문제면 400', async () => {
    await answerFirst();
    const q = session.questions[0];
    expect((await report({ questionId: q.id, reason: 'boring' })).status).toBe(400);
    expect((await report({ questionId: q.id, reason: 'other', comment: 'x'.repeat(301) })).status).toBe(400);
    const outside = QUESTIONS.find((p) => !session.questions.some((s) => s.id === p.id))!;
    expect((await report({ questionId: outside.id, reason: 'other' })).body.error).toBe('question_not_in_session');
    expect((await report({ questionId: q.id, reason: 'other' }, 'nope')).status).toBe(404);
  });
});

describe('재플레이 표시와 베타 모드', () => {
  it("'다시 하기'로 시작한 판은 is_replay로 기록한다", async () => {
    await request(app).post('/api/sessions').send({ nickname: '첫판' });
    await request(app).post('/api/sessions').send({ nickname: '첫판', replay: true });
    await request(app).post('/api/sessions').send({ nickname: '첫판', replay: 'yes' });
    const rows = db.prepare('SELECT is_replay FROM sessions ORDER BY rowid').all();
    expect(rows).toEqual([{ is_replay: 0 }, { is_replay: 1 }, { is_replay: 0 }]);
  });

  it('clientDir을 주면 빌드된 프론트엔드를 같은 서버에서 서비스한다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'quiz-dist-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>상식 퀴즈</title>');
    const withClient = createApp({ db, questions: QUESTIONS, bannedWords: BANNED, clientDir: dir });
    const page = await request(withClient).get('/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('상식 퀴즈');
    // API 경로는 그대로 JSON 404
    expect((await request(withClient).get('/api/nope')).body.error).toBe('not_found');
  });

  it('예전 스키마(is_replay 없음)의 DB 파일도 열면서 열을 더한다', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'quiz-db-')), 'old.db');
    const old = new Database(file);
    old.exec(`CREATE TABLE sessions (id TEXT PRIMARY KEY, nickname TEXT NOT NULL, client_ip TEXT NOT NULL,
      question_ids TEXT NOT NULL, option_orders TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT)`);
    old.close();
    const migrated = openDatabase(file);
    const columns = migrated.prepare<[], { name: string }>('PRAGMA table_info(sessions)').all().map((c) => c.name);
    expect(columns).toContain('is_replay');
    migrated.close();
  });
});
