import type { LeaderboardPeriod } from './leaderboard';
import type { Category, ScoreRecord } from './types';

/**
 * 서버와 클라이언트가 주고받는 API 형식. 서버(server/)도 이 파일을 그대로 가져다 쓴다.
 *
 * 보안 규칙(PRD 데이터 모델 마지막 문단): 문제를 내려 줄 때는 정답(answerIndex)과 해설을 넣지 않는다.
 * 보기는 서버가 섞은 '화면 순서'로 내려 주며, choice·answerIndex도 모두 화면 순서 기준이다.
 */
export interface PublicQuestion {
  id: string;
  category: Category;
  question: string;
  /** 화면에 보여 줄 순서로 이미 섞인 보기 4개 */
  options: [string, string, string, string];
}

/** POST /api/sessions */
export interface CreateSessionRequest {
  nickname: string;
  /** 결과·순위표 화면의 '다시 하기'로 시작한 판인가 (재플레이율 측정용) */
  replay?: boolean;
}

export interface CreateSessionResponse {
  sessionId: string;
  nickname: string;
  startedAt: string; // ISO 8601, 서버 시각
  questions: PublicQuestion[];
}

/** POST /api/sessions/:id/answers */
export interface SubmitAnswerRequest {
  questionId: string;
  /** 고른 보기의 화면 순서 인덱스 (0~3) */
  choice: number;
}

export interface AnswerResult {
  questionId: string;
  choice: number;
  correct: boolean;
  /** 정답 보기의 화면 순서 인덱스 */
  answerIndex: number;
  explanation: string;
  /** 이 세션에서 지금까지 답한 문제 수 */
  answeredCount: number;
}

/** POST /api/sessions/:id/finish */
export interface FinishSessionResponse {
  record: ScoreRecord;
  /** 전체 기간 기준 순위 (1부터) */
  rank: number;
  /** 전체 기록 수 */
  total: number;
}

/** GET /api/leaderboard?period=all|week */
export interface LeaderboardResponse {
  period: LeaderboardPeriod;
  /** 해당 기간의 전체 기록 수 */
  total: number;
  /** 정렬된 상위 100개 */
  records: ScoreRecord[];
}

/** POST /api/sessions/:id/reports — 문제 오류 신고 (베타 테스트, PRD 성공 지표 '문제 오류 신고') */
export const REPORT_REASONS = ['wrong_answer', 'wrong_explanation', 'ambiguous', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  wrong_answer: '정답이 틀렸어요',
  wrong_explanation: '해설이 틀렸어요',
  ambiguous: '문제가 모호해요 (정답이 여러 개)',
  other: '기타',
};

export const REPORT_COMMENT_MAX = 300;

export interface SubmitReportRequest {
  questionId: string;
  reason: ReportReason;
  comment?: string;
}

export type ApiErrorCode =
  | 'bad_request'
  | 'invalid_nickname'
  | 'banned_nickname'
  | 'rate_limited'
  | 'session_not_found'
  | 'question_not_in_session'
  | 'already_answered'
  | 'incomplete_session'
  | 'not_answered_yet'
  | 'already_reported'
  | 'not_found'
  | 'internal';

export interface ApiErrorBody {
  error: ApiErrorCode;
  /** 사용자에게 그대로 보여 줄 수 있는 한국어 문구 */
  message: string;
  /** already_answered일 때 처음 제출한 답의 채점 결과 (응답 유실 뒤 재시도 복구용) */
  result?: AnswerResult;
}
