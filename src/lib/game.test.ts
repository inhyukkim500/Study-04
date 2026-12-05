import { describe, expect, it } from 'vitest';
import { durationSec, gameReducer, initialGameState, isLastQuestion, type GameState } from './game';
import { presentQuestion } from './quiz';
import { makeQuestion } from './testUtils';

const questions = Array.from({ length: 3 }, (_, i) => presentQuestion(makeQuestion(`q${i}`, 'history', 1)));

function started(): GameState {
  return gameReducer(initialGameState, { type: 'start', nickname: '홍길동', questions, now: 1000 });
}

describe('gameReducer', () => {
  it('시작하면 첫 문제, 답 없음 상태', () => {
    const s = started();
    expect(s.phase).toBe('playing');
    if (s.phase !== 'playing') return;
    expect(s.index).toBe(0);
    expect(s.answers).toEqual([null, null, null]);
  });

  it('답은 한 번만 확정되고 이후 클릭은 무시한다', () => {
    let s = started();
    s = gameReducer(s, { type: 'answer', choice: 2 });
    const after = gameReducer(s, { type: 'answer', choice: 1 });
    expect(after).toBe(s);
    if (s.phase === 'playing') expect(s.answers[0]).toBe(2);
  });

  it('답하기 전에는 다음으로 넘어가지 않는다', () => {
    const s = started();
    expect(gameReducer(s, { type: 'next', now: 2000 })).toBe(s);
  });

  it('마지막 문제 뒤 next는 finished로 바뀌고 종료 시각을 기록한다', () => {
    let s = started();
    for (let i = 0; i < 3; i++) {
      expect(isLastQuestion(s)).toBe(i === 2);
      s = gameReducer(s, { type: 'answer', choice: 1 });
      s = gameReducer(s, { type: 'next', now: 61_000 });
    }
    expect(s).toMatchObject({ phase: 'finished', answers: [1, 1, 1], startedAt: 1000, finishedAt: 61_000 });
  });

  it('reset은 처음 상태로 돌아간다', () => {
    expect(gameReducer(started(), { type: 'reset' })).toEqual(initialGameState);
  });
});

describe('durationSec', () => {
  it('밀리초 차이를 초로 반올림한다', () => {
    expect(durationSec(0, 125_400)).toBe(125);
    expect(durationSec(0, 125_600)).toBe(126);
  });
});
