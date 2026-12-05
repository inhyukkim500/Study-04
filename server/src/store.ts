import type { LeaderboardPeriod } from '../../src/lib/leaderboard';
import { CATEGORIES, type Category, type CategoryCounts, type ScoreRecord } from '../../src/lib/types';
import type { Db } from './db';

export interface SessionRow {
  id: string;
  nickname: string;
  questionIds: string[];
  optionOrders: number[][];
  startedAt: string;
  finishedAt: string | null;
}

export interface AnswerRow {
  position: number;
  questionId: string;
  category: Category;
  choice: number;
  correct: boolean;
  answeredAt: string;
}

interface RawRecord {
  id: string;
  nickname: string;
  score: number;
  correct_by_category: string;
  duration_sec: number;
  created_at: string;
}

function toRecord(r: RawRecord): ScoreRecord {
  return {
    id: r.id,
    nickname: r.nickname,
    score: r.score,
    correctByCategory: JSON.parse(r.correct_by_category) as CategoryCounts,
    durationSec: r.duration_sec,
    createdAt: r.created_at,
  };
}

/**
 * 정렬 규칙: 점수 내림차순 → 소요 시간 오름차순 → 기록 일시 오름차순 (src/lib/leaderboard.ts의 compareRecords와 같음).
 * 기록 일시까지 같으면 먼저 저장된 행(rowid)이 앞선다.
 */
const ORDER_BY = 'ORDER BY score DESC, duration_sec ASC, created_at ASC, rowid ASC';

/** SQL 문을 한 번만 준비해 두고 쓰는 저장소. HTTP와 무관하게 DB 접근만 담당한다. */
export function createStore(db: Db) {
  const stmts = {
    countRecentSessions: db.prepare<[string, string], { n: number }>(
      'SELECT COUNT(*) AS n FROM sessions WHERE client_ip = ? AND started_at > ?',
    ),
    insertSession: db.prepare(
      `INSERT INTO sessions (id, nickname, client_ip, question_ids, option_orders, started_at, is_replay)
       VALUES (@id, @nickname, @clientIp, @questionIds, @optionOrders, @startedAt, @isReplay)`,
    ),
    getSession: db.prepare<
      [string],
      {
        id: string;
        nickname: string;
        question_ids: string;
        option_orders: string;
        started_at: string;
        finished_at: string | null;
      }
    >('SELECT id, nickname, question_ids, option_orders, started_at, finished_at FROM sessions WHERE id = ?'),
    getAnswers: db.prepare<
      [string],
      {
        position: number;
        question_id: string;
        category: Category;
        choice: number;
        correct: number;
        answered_at: string;
      }
    >(
      'SELECT position, question_id, category, choice, correct, answered_at FROM answers WHERE session_id = ? ORDER BY position',
    ),
    insertAnswer: db.prepare(
      `INSERT INTO answers (session_id, position, question_id, category, choice, correct, answered_at)
       VALUES (@sessionId, @position, @questionId, @category, @choice, @correct, @answeredAt)`,
    ),
    getRecordBySession: db.prepare<[string], RawRecord & { rowid: number }>(
      'SELECT rowid, * FROM score_records WHERE session_id = ?',
    ),
    insertRecord: db.prepare(
      `INSERT INTO score_records (id, session_id, nickname, score, correct_by_category, duration_sec, created_at)
       VALUES (@id, @sessionId, @nickname, @score, @correctByCategory, @durationSec, @createdAt)`,
    ),
    finishSession: db.prepare('UPDATE sessions SET finished_at = ? WHERE id = ?'),
    insertReport: db.prepare(
      `INSERT INTO question_reports (session_id, question_id, reason, comment, created_at)
       VALUES (@sessionId, @questionId, @reason, @comment, @createdAt)`,
    ),
    countBetter: db.prepare<
      { score: number; durationSec: number; createdAt: string; rowid: number },
      { n: number }
    >(
      `SELECT COUNT(*) AS n FROM score_records
       WHERE score > @score
          OR (score = @score AND duration_sec < @durationSec)
          OR (score = @score AND duration_sec = @durationSec AND created_at < @createdAt)
          OR (score = @score AND duration_sec = @durationSec AND created_at = @createdAt AND rowid < @rowid)`,
    ),
    countSince: db.prepare<[string], { n: number }>('SELECT COUNT(*) AS n FROM score_records WHERE created_at >= ?'),
    topSince: db.prepare<[string, number], RawRecord>(
      `SELECT * FROM score_records WHERE created_at >= ? ${ORDER_BY} LIMIT ?`,
    ),
  };

  // 기록 저장과 세션 종료 표시는 함께 성공하거나 함께 실패해야 한다.
  const saveRecordTx = db.transaction((record: ScoreRecord, sessionId: string) => {
    stmts.insertRecord.run({
      id: record.id,
      sessionId,
      nickname: record.nickname,
      score: record.score,
      correctByCategory: JSON.stringify(record.correctByCategory),
      durationSec: record.durationSec,
      createdAt: record.createdAt,
    });
    stmts.finishSession.run(record.createdAt, sessionId);
  });

  /** created_at >= since 조건. 'all'은 빈 문자열이라 모든 ISO 문자열이 통과한다. */
  function since(period: LeaderboardPeriod, weekStart: Date): string {
    return period === 'week' ? weekStart.toISOString() : '';
  }

  return {
    countRecentSessions(clientIp: string, sinceIso: string): number {
      return stmts.countRecentSessions.get(clientIp, sinceIso)!.n;
    },

    insertSession(s: Omit<SessionRow, 'finishedAt'> & { clientIp: string; isReplay: boolean }): void {
      stmts.insertSession.run({
        id: s.id,
        nickname: s.nickname,
        clientIp: s.clientIp,
        questionIds: JSON.stringify(s.questionIds),
        optionOrders: JSON.stringify(s.optionOrders),
        startedAt: s.startedAt,
        isReplay: s.isReplay ? 1 : 0,
      });
    },

    /** 같은 판에서 같은 문제를 이미 신고했으면 false */
    insertReport(r: { sessionId: string; questionId: string; reason: string; comment: string; createdAt: string }): boolean {
      try {
        stmts.insertReport.run(r);
        return true;
      } catch (e) {
        if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') return false;
        throw e;
      }
    },

    getSession(id: string): SessionRow | null {
      const r = stmts.getSession.get(id);
      if (!r) return null;
      return {
        id: r.id,
        nickname: r.nickname,
        questionIds: JSON.parse(r.question_ids) as string[],
        optionOrders: JSON.parse(r.option_orders) as number[][],
        startedAt: r.started_at,
        finishedAt: r.finished_at,
      };
    },

    getAnswers(sessionId: string): AnswerRow[] {
      return stmts.getAnswers.all(sessionId).map((r) => ({
        position: r.position,
        questionId: r.question_id,
        category: r.category,
        choice: r.choice,
        correct: r.correct === 1,
        answeredAt: r.answered_at,
      }));
    },

    /** 같은 문제에 이미 답이 있으면 false (기본 키 충돌) */
    insertAnswer(sessionId: string, a: AnswerRow): boolean {
      try {
        stmts.insertAnswer.run({ sessionId, ...a, correct: a.correct ? 1 : 0 });
        return true;
      } catch (e) {
        if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_PRIMARYKEY') return false;
        throw e;
      }
    },

    getRecordBySession(sessionId: string): ScoreRecord | null {
      const r = stmts.getRecordBySession.get(sessionId);
      return r ? toRecord(r) : null;
    },

    saveRecord(record: ScoreRecord, sessionId: string): void {
      saveRecordTx(record, sessionId);
    },

    /** 세션의 기록이 전체 기간에서 몇 위인지와 전체 기록 수 */
    rankOf(sessionId: string): { rank: number; total: number } {
      const r = stmts.getRecordBySession.get(sessionId)!;
      const better = stmts.countBetter.get({
        score: r.score,
        durationSec: r.duration_sec,
        createdAt: r.created_at,
        rowid: r.rowid,
      })!.n;
      return { rank: better + 1, total: stmts.countSince.get('')!.n };
    },

    leaderboard(period: LeaderboardPeriod, weekStart: Date, limit: number): { total: number; records: ScoreRecord[] } {
      const from = since(period, weekStart);
      return {
        total: stmts.countSince.get(from)!.n,
        records: stmts.topSince.all(from, limit).map(toRecord),
      };
    },
  };
}

export type Store = ReturnType<typeof createStore>;

export function emptyCounts(): CategoryCounts {
  return Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as CategoryCounts;
}
