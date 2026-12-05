import type { Category, Question, Rng, ScoreRecord } from './types';

/** 재현 가능한 의사 난수 (mulberry32) */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeQuestion(id: string, category: Category, answerIndex = 0): Question {
  return {
    id,
    category,
    question: `${id}?`,
    options: ['A', 'B', 'C', 'D'],
    answerIndex,
    explanation: '해설',
  };
}

export function makeRecord(partial: Partial<ScoreRecord> & { id: string }): ScoreRecord {
  return {
    nickname: 'tester',
    score: 50,
    correctByCategory: { history: 0, science: 0, geography: 0, general: 0 },
    durationSec: 100,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}
