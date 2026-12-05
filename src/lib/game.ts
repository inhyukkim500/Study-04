import type { AnswerResult, PublicQuestion } from './apiTypes';
import { POINTS_PER_CORRECT } from './scoring';

/**
 * 게임 진행 상태 기계. 피드백 단계는 'playing'에서 answers[index]가 채워진 상태다.
 * 채점은 서버가 하므로 answers에는 서버가 돌려준 채점 결과(AnswerResult)를 그대로 담는다.
 */
export type GameState =
  | { phase: 'idle' }
  | {
      phase: 'playing';
      sessionId: string;
      nickname: string;
      questions: PublicQuestion[];
      index: number;
      answers: (AnswerResult | null)[];
    }
  | {
      phase: 'finished';
      sessionId: string;
      nickname: string;
      questions: PublicQuestion[];
      answers: (AnswerResult | null)[];
    };

export type GameAction =
  | { type: 'start'; sessionId: string; nickname: string; questions: PublicQuestion[] }
  /** 서버가 채점한 결과 */
  | { type: 'answer'; result: AnswerResult }
  | { type: 'next' }
  | { type: 'reset' };

export const initialGameState: GameState = { phase: 'idle' };

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'playing',
        sessionId: action.sessionId,
        nickname: action.nickname,
        questions: action.questions,
        index: 0,
        answers: action.questions.map(() => null),
      };

    case 'answer': {
      if (state.phase !== 'playing') return state;
      // 지금 문제의 결과가 아니면 무시 (늦게 도착한 응답 등)
      if (action.result.questionId !== state.questions[state.index].id) return state;
      // 이미 답한 문제면 무시 (F-7: 즉시 확정, 변경 불가, 중복 클릭 무시)
      if (state.answers[state.index] !== null) return state;
      const answers = [...state.answers];
      answers[state.index] = action.result;
      return { ...state, answers };
    }

    case 'next': {
      if (state.phase !== 'playing') return state;
      if (state.answers[state.index] === null) return state; // 답하기 전엔 못 넘어감
      if (state.index + 1 < state.questions.length) {
        return { ...state, index: state.index + 1 };
      }
      return {
        phase: 'finished',
        sessionId: state.sessionId,
        nickname: state.nickname,
        questions: state.questions,
        answers: state.answers,
      };
    }

    case 'reset':
      return initialGameState;
  }
}

export function isLastQuestion(state: GameState): boolean {
  return state.phase === 'playing' && state.index === state.questions.length - 1;
}

/** 지금까지 맞힌 문제 기준의 현재 점수 (US-3, 화면 표시용. 기록되는 점수는 서버가 다시 계산한다.) */
export function currentScore(answers: readonly (AnswerResult | null)[]): number {
  return answers.filter((a) => a?.correct).length * POINTS_PER_CORRECT;
}

export function durationSec(startedAt: number, finishedAt: number): number {
  return Math.max(0, Math.round((finishedAt - startedAt) / 1000));
}
