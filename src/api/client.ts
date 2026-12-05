import type {
  AnswerResult,
  ApiErrorBody,
  ApiErrorCode,
  CreateSessionResponse,
  FinishSessionResponse,
  LeaderboardResponse,
  ReportReason,
} from '../lib/apiTypes';
import type { LeaderboardPeriod } from '../lib/leaderboard';

export const NETWORK_ERROR_MESSAGE = '서버에 연결하지 못했어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.';

/** API 호출 실패. network는 서버에 닿지 못했거나 응답을 해석할 수 없는 경우다. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'http',
    readonly status: number,
    readonly code: ApiErrorCode | null,
    readonly body: ApiErrorBody | null = null,
  ) {
    super(message);
  }

  /** 같은 요청을 그대로 다시 보내면 성공할 수도 있는 오류인가 (다시 시도 버튼을 보여 줄지) */
  get retryable(): boolean {
    return this.kind === 'network' || this.status === 429 || this.status >= 500;
  }
}

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init?.method ?? 'GET',
      headers: init?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(NETWORK_ERROR_MESSAGE, 'network', 0, null);
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // 본문이 JSON이 아님: 아래에서 처리
  }

  if (res.ok && body !== null) return body as T;

  const errorBody = body as ApiErrorBody | null;
  if (!errorBody?.error) {
    // 개발 서버 프록시가 API 서버에 닿지 못하면 JSON이 아닌 5xx를 돌려준다.
    throw new ApiError(NETWORK_ERROR_MESSAGE, 'network', res.status, null);
  }
  throw new ApiError(errorBody.message, 'http', res.status, errorBody.error, errorBody);
}

export const api = {
  /** replay: 결과·순위표 화면의 '다시 하기'로 시작했는가 (재플레이율 측정) */
  createSession(nickname: string, replay = false): Promise<CreateSessionResponse> {
    return request('/sessions', { method: 'POST', body: { nickname, replay } });
  },

  /**
   * 답을 제출한다. 앞선 요청의 응답만 유실돼 서버에 이미 답이 있으면(409)
   * 서버가 함께 돌려준 처음 채점 결과로 이어서 진행한다.
   */
  async submitAnswer(sessionId: string, questionId: string, choice: number): Promise<AnswerResult> {
    try {
      return await request(`/sessions/${encodeURIComponent(sessionId)}/answers`, {
        method: 'POST',
        body: { questionId, choice },
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'already_answered' && e.body?.result) return e.body.result;
      throw e;
    }
  },

  finishSession(sessionId: string): Promise<FinishSessionResponse> {
    return request(`/sessions/${encodeURIComponent(sessionId)}/finish`, { method: 'POST' });
  },

  /** 베타 테스트: 문제 오류 신고 */
  async reportQuestion(sessionId: string, questionId: string, reason: ReportReason, comment: string): Promise<void> {
    await request(`/sessions/${encodeURIComponent(sessionId)}/reports`, {
      method: 'POST',
      body: { questionId, reason, comment },
    });
  },

  getLeaderboard(period: LeaderboardPeriod): Promise<LeaderboardResponse> {
    return request(`/leaderboard?period=${period}`);
  },
};

/** 화면에 보여 줄 오류 문구 */
export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : NETWORK_ERROR_MESSAGE;
}

export function isRetryable(e: unknown): boolean {
  return e instanceof ApiError ? e.retryable : true;
}
