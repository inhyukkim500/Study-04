import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  REPORT_COMMENT_MAX,
  REPORT_REASONS,
  type AnswerResult,
  type ApiErrorBody,
  type ApiErrorCode,
  type CreateSessionResponse,
  type FinishSessionResponse,
  type LeaderboardResponse,
  type PublicQuestion,
  type ReportReason,
} from '../../src/lib/apiTypes';
import { durationSec } from '../../src/lib/game';
import { LEADERBOARD_LIMIT, startOfWeek, type LeaderboardPeriod } from '../../src/lib/leaderboard';
import { validateNickname } from '../../src/lib/nickname';
import { buildGame, TOTAL_QUESTIONS } from '../../src/lib/quiz';
import { POINTS_PER_CORRECT } from '../../src/lib/scoring';
import type { Question, Rng, ScoreRecord } from '../../src/lib/types';
import { containsBannedWord } from './content';
import type { Db } from './db';
import { createStore, emptyCounts, type AnswerRow, type SessionRow } from './store';

export interface AppOptions {
  db: Db;
  questions: readonly Question[];
  bannedWords: readonly string[];
  /** 테스트에서 시각을 고정하려고 주입한다. */
  now?: () => Date;
  rng?: Rng;
  /** 같은 IP에서 windowMs 동안 만들 수 있는 세션 수. 기본: 1분에 10개 */
  sessionRateLimit?: { max: number; windowMs: number };
  /** Express 'trust proxy' 설정. 기본 'loopback': 같은 기기의 Vite 프록시가 붙인 X-Forwarded-For만 믿는다. */
  trustProxy?: boolean | string | number;
  /** 주면 빌드된 프론트엔드(dist)를 같은 서버에서 서비스한다. (LAN 베타 모드) */
  clientDir?: string;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly extra: Partial<ApiErrorBody> = {},
  ) {
    super(message);
  }
}

export function createApp(options: AppOptions) {
  const {
    db,
    questions,
    bannedWords,
    now = () => new Date(),
    rng = Math.random,
    sessionRateLimit = { max: 10, windowMs: 60_000 },
    trustProxy = 'loopback',
    clientDir,
  } = options;
  const store = createStore(db);
  const questionById = new Map(questions.map((q) => [q.id, q]));

  const app = express();
  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  /** 화면 순서로 섞은 보기만 담고, 정답과 해설은 뺀다. */
  function toPublic(q: Question, order: number[]): PublicQuestion {
    return {
      id: q.id,
      category: q.category,
      question: q.question,
      options: order.map((i) => q.options[i]) as PublicQuestion['options'],
    };
  }

  function loadSession(id: string): SessionRow {
    const session = store.getSession(id);
    if (!session) throw new HttpError(404, 'session_not_found', '게임 정보를 찾을 수 없어요. 새 게임을 시작해 주세요.');
    return session;
  }

  function questionAt(session: SessionRow, position: number): Question {
    const q = questionById.get(session.questionIds[position]);
    if (!q) throw new Error(`문제 풀에서 ${session.questionIds[position]} 문제가 사라졌습니다.`);
    return q;
  }

  function toResult(session: SessionRow, a: AnswerRow, answeredCount: number): AnswerResult {
    const q = questionAt(session, a.position);
    return {
      questionId: a.questionId,
      choice: a.choice,
      correct: a.correct,
      answerIndex: session.optionOrders[a.position].indexOf(q.answerIndex),
      explanation: q.explanation,
      answeredCount,
    };
  }

  // 1. 문제 출제: 세션을 만들고 20문제를 정답·해설 없이 돌려준다.
  app.post('/api/sessions', (req, res: Response<CreateSessionResponse>) => {
    const nickname = validateNickname(typeof req.body?.nickname === 'string' ? req.body.nickname : '');
    if (!nickname.valid) throw new HttpError(400, 'invalid_nickname', nickname.message);
    if (containsBannedWord(nickname.value, bannedWords)) {
      throw new HttpError(400, 'banned_nickname', '사용할 수 없는 단어가 들어 있어요. 다른 닉네임을 써 주세요.');
    }

    const clientIp = req.ip ?? 'unknown';
    const at = now();
    const windowStart = new Date(at.getTime() - sessionRateLimit.windowMs).toISOString();
    if (store.countRecentSessions(clientIp, windowStart) >= sessionRateLimit.max) {
      res.setHeader('Retry-After', String(Math.ceil(sessionRateLimit.windowMs / 1000)));
      throw new HttpError(429, 'rate_limited', '짧은 시간에 게임을 너무 많이 시작했어요. 1분 뒤에 다시 시도해 주세요.');
    }

    const game = buildGame(questions, rng);
    const session = {
      id: randomUUID(),
      nickname: nickname.value,
      clientIp,
      questionIds: game.map((p) => p.question.id),
      optionOrders: game.map((p) => p.optionOrder),
      startedAt: at.toISOString(),
      isReplay: req.body?.replay === true,
    };
    store.insertSession(session);

    res.status(201).json({
      sessionId: session.id,
      nickname: session.nickname,
      startedAt: session.startedAt,
      questions: game.map((p) => toPublic(p.question, p.optionOrder)),
    });
  });

  // 2. 답안 제출: 서버가 채점하고 정답 위치와 해설을 돌려준다. 한 문제에 한 번만 받는다.
  app.post('/api/sessions/:id/answers', (req: Request<{ id: string }>, res: Response<AnswerResult>) => {
    const session = loadSession(req.params.id);
    const { questionId, choice } = (req.body ?? {}) as { questionId?: unknown; choice?: unknown };
    if (typeof questionId !== 'string' || !Number.isInteger(choice) || (choice as number) < 0 || (choice as number) > 3) {
      throw new HttpError(400, 'bad_request', 'questionId(문자열)와 choice(0~3 정수)를 보내 주세요.');
    }
    const position = session.questionIds.indexOf(questionId);
    if (position === -1) {
      throw new HttpError(400, 'question_not_in_session', '이번 게임에 나온 문제가 아니에요.');
    }

    const q = questionAt(session, position);
    const answer: AnswerRow = {
      position,
      questionId,
      category: q.category,
      choice: choice as number,
      correct: session.optionOrders[position][choice as number] === q.answerIndex,
      answeredAt: now().toISOString(),
    };

    const inserted = store.insertAnswer(session.id, answer);
    const answers = store.getAnswers(session.id);
    if (!inserted) {
      const first = answers.find((a) => a.position === position)!;
      throw new HttpError(409, 'already_answered', '이미 답한 문제예요. 답은 바꿀 수 없어요.', {
        result: toResult(session, first, answers.length),
      });
    }
    res.json(toResult(session, answer, answers.length));
  });

  // 3. 결과 저장: 20문제를 모두 답한 세션만 기록한다. 소요 시간은 서버 시각으로 계산한다.
  app.post('/api/sessions/:id/finish', (req: Request<{ id: string }>, res: Response<FinishSessionResponse>) => {
    const session = loadSession(req.params.id);

    // 응답이 유실돼 다시 요청해도 같은 기록을 돌려준다 (한 세션에 기록 하나).
    let record = store.getRecordBySession(session.id);
    if (!record) {
      const answers = store.getAnswers(session.id);
      if (answers.length < TOTAL_QUESTIONS) {
        throw new HttpError(
          409,
          'incomplete_session',
          `${TOTAL_QUESTIONS}문제를 모두 풀어야 기록할 수 있어요. (${answers.length}/${TOTAL_QUESTIONS})`,
        );
      }
      const correctByCategory = emptyCounts();
      for (const a of answers) if (a.correct) correctByCategory[a.category]++;
      const correctCount = answers.filter((a) => a.correct).length;
      // 마지막 답을 낸 시각까지를 소요 시간으로 본다. '결과 보기'를 늦게 누르거나 재시도해도 늘지 않는다.
      const lastAnsweredAt = Math.max(...answers.map((a) => Date.parse(a.answeredAt)));

      const candidate: ScoreRecord = {
        id: randomUUID(),
        nickname: session.nickname,
        score: correctCount * POINTS_PER_CORRECT,
        correctByCategory,
        durationSec: durationSec(Date.parse(session.startedAt), lastAnsweredAt),
        createdAt: now().toISOString(),
      };
      try {
        store.saveRecord(candidate, session.id);
        record = candidate;
      } catch (e) {
        // 같은 세션의 finish가 동시에 들어와 다른 요청이 먼저 저장한 경우
        record = store.getRecordBySession(session.id);
        if (!record) throw e;
      }
    }

    res.json({ record, ...store.rankOf(session.id) });
  });

  // 4. 순위표: 상위 100위, 'week'는 이번 주 월요일 0시(서버 로컬 시간)부터
  app.get('/api/leaderboard', (req, res: Response<LeaderboardResponse>) => {
    const raw = req.query.period ?? 'all';
    if (raw !== 'all' && raw !== 'week') {
      throw new HttpError(400, 'bad_request', "period는 'all' 또는 'week'만 쓸 수 있어요.");
    }
    const period: LeaderboardPeriod = raw;
    res.json({ period, ...store.leaderboard(period, startOfWeek(now()), LEADERBOARD_LIMIT) });
  });

  // 베타 테스트: 문제 오류 신고. 답을 낸 뒤(정답·해설을 본 뒤)에만, 한 판에서 문제당 한 번 받는다.
  app.post('/api/sessions/:id/reports', (req: Request<{ id: string }>, res: Response<{ ok: true }>) => {
    const session = loadSession(req.params.id);
    const { questionId, reason, comment = '' } = (req.body ?? {}) as {
      questionId?: unknown;
      reason?: unknown;
      comment?: unknown;
    };
    if (
      typeof questionId !== 'string' ||
      !REPORT_REASONS.includes(reason as ReportReason) ||
      typeof comment !== 'string' ||
      comment.length > REPORT_COMMENT_MAX
    ) {
      throw new HttpError(400, 'bad_request', `신고 사유를 고르고, 설명은 ${REPORT_COMMENT_MAX}자 이내로 써 주세요.`);
    }
    const position = session.questionIds.indexOf(questionId);
    if (position === -1) throw new HttpError(400, 'question_not_in_session', '이번 게임에 나온 문제가 아니에요.');
    if (!store.getAnswers(session.id).some((a) => a.position === position)) {
      throw new HttpError(409, 'not_answered_yet', '답을 고른 뒤에 신고할 수 있어요.');
    }
    const inserted = store.insertReport({
      sessionId: session.id,
      questionId,
      reason: reason as ReportReason,
      comment: comment.trim(),
      createdAt: now().toISOString(),
    });
    if (!inserted) throw new HttpError(409, 'already_reported', '이 문제는 이미 신고했어요.');
    res.status(201).json({ ok: true });
  });

  app.use('/api', () => {
    throw new HttpError(404, 'not_found', '없는 API예요.');
  });

  if (clientDir) app.use(express.static(clientDir));

  // Express 5는 동기 핸들러에서 던진 오류도 여기로 보낸다.
  app.use((err: unknown, _req: Request, res: Response<ApiErrorBody>, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
      return;
    }
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 413) {
      // express.json()의 JSON 형식 오류·크기 초과
      res.status(status).json({ error: 'bad_request', message: '요청 형식이 올바르지 않아요.' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'internal', message: '서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.' });
  });

  return app;
}
