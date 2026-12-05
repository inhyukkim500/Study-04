import type { PresentedQuestion } from './types';

/**
 * 게임 진행 상태 기계. 피드백 단계는 'playing'에서 answers[index]가 채워진 상태다.
 * 시각(now)은 밖에서 넣어 받아 순수 함수로 유지한다.
 */
export type GameState =
  | { phase: 'idle' }
  | {
      phase: 'playing';
      nickname: string;
      questions: PresentedQuestion[];
      index: number;
      answers: (number | null)[];
      startedAt: number;
    }
  | {
      phase: 'finished';
      nickname: string;
      questions: PresentedQuestion[];
      answers: (number | null)[];
      startedAt: number;
      finishedAt: number;
    };

export type GameAction =
  | { type: 'start'; nickname: string; questions: PresentedQuestion[]; now: number }
  /** choice는 원래 options 기준 인덱스 */
  | { type: 'answer'; choice: number }
  | { type: 'next'; now: number }
  | { type: 'reset' };

export const initialGameState: GameState = { phase: 'idle' };

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'playing',
        nickname: action.nickname,
        questions: action.questions,
        index: 0,
        answers: action.questions.map(() => null),
        startedAt: action.now,
      };

    case 'answer': {
      if (state.phase !== 'playing') return state;
      // 이미 답한 문제면 무시 (F-7: 즉시 확정, 변경 불가, 중복 클릭 무시)
      if (state.answers[state.index] !== null) return state;
      const answers = [...state.answers];
      answers[state.index] = action.choice;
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
        nickname: state.nickname,
        questions: state.questions,
        answers: state.answers,
        startedAt: state.startedAt,
        finishedAt: action.now,
      };
    }

    case 'reset':
      return initialGameState;
  }
}

export function isLastQuestion(state: GameState): boolean {
  return state.phase === 'playing' && state.index === state.questions.length - 1;
}

export function durationSec(startedAt: number, finishedAt: number): number {
  return Math.max(0, Math.round((finishedAt - startedAt) / 1000));
}
