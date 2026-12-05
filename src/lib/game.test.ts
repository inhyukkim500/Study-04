import { describe, expect, it } from 'vitest';
import type { AnswerResult, PublicQuestion } from './apiTypes';
import { currentScore, durationSec, gameReducer, initialGameState, isLastQuestion, type GameState } from './game';

const questions: PublicQuestion[] = Array.from({ length: 3 }, (_, i) => ({
  id: `q${i}`,
  category: 'history',
  question: `q${i}?`,
  options: ['A', 'B', 'C', 'D'],
}));

function result(questionId: string, choice: number, correct = choice === 1): AnswerResult {
  return { questionId, choice, correct, answerIndex: 1, explanation: '해설', answeredCount: 1 };
}

function started(): GameState {
  return gameReducer(initialGameState, { type: 'start', sessionId: 's1', nickname: '홍길동', questions });
}

describe('gameReducer', () => {
  it('시작하면 첫 문제, 답 없음 상태', () => {
    const s = started();
    expect(s).toMatchObject({ phase: 'playing', sessionId: 's1', index: 0, answers: [null, null, null] });
  });

  it('답은 한 번만 확정되고 이후 결과는 무시한다', () => {
    let s = started();
    s = gameReducer(s, { type: 'answer', result: result('q0', 2) });
    const after = gameReducer(s, { type: 'answer', result: result('q0', 1) });
    expect(after).toBe(s);
    if (s.phase === 'playing') expect(s.answers[0]?.choice).toBe(2);
  });

  it('지금 문제가 아닌 결과는 무시한다', () => {
    const s = started();
    expect(gameReducer(s, { type: 'answer', result: result('q2', 1) })).toBe(s);
  });

  it('답하기 전에는 다음으로 넘어가지 않는다', () => {
    const s = started();
    expect(gameReducer(s, { type: 'next' })).toBe(s);
  });

  it('마지막 문제 뒤 next는 finished로 바뀐다', () => {
    let s = started();
    for (let i = 0; i < 3; i++) {
      expect(isLastQuestion(s)).toBe(i === 2);
      s = gameReducer(s, { type: 'answer', result: result(`q${i}`, 1) });
      s = gameReducer(s, { type: 'next' });
    }
    expect(s.phase).toBe('finished');
    if (s.phase === 'finished') expect(s.answers.map((a) => a?.choice)).toEqual([1, 1, 1]);
  });

  it('reset은 처음 상태로 돌아간다', () => {
    expect(gameReducer(started(), { type: 'reset' })).toEqual(initialGameState);
  });
});

describe('currentScore', () => {
  it('맞힌 문제마다 5점, 답하지 않은 문제는 0점', () => {
    expect(currentScore([result('q0', 1), result('q1', 0), null])).toBe(5);
    expect(currentScore([null, null])).toBe(0);
  });
});

describe('durationSec', () => {
  it('밀리초 차이를 초로 반올림한다', () => {
    expect(durationSec(0, 125_400)).toBe(125);
    expect(durationSec(0, 125_600)).toBe(126);
  });
});
