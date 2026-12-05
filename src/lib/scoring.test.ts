import { describe, expect, it } from 'vitest';
import { isCorrect, scoreAnswers } from './scoring';
import { makeQuestion } from './testUtils';
import { CATEGORIES } from './types';

const questions = CATEGORIES.flatMap((c) =>
  Array.from({ length: 5 }, (_, i) => makeQuestion(`${c}-${i}`, c, i % 4)),
);

describe('isCorrect', () => {
  it('원래 인덱스 기준으로 정답을 판정한다', () => {
    const q = makeQuestion('q', 'science', 2);
    expect(isCorrect(q, 2)).toBe(true);
    expect(isCorrect(q, 0)).toBe(false);
    expect(isCorrect(q, null)).toBe(false);
  });
});

describe('scoreAnswers', () => {
  it('모두 맞히면 100점', () => {
    const s = scoreAnswers(questions, questions.map((q) => q.answerIndex));
    expect(s.score).toBe(100);
    expect(s.correctCount).toBe(20);
    expect(s.correctByCategory).toEqual({ history: 5, science: 5, geography: 5, general: 5 });
  });

  it('모두 틀리면 0점 (감점 없음)', () => {
    const s = scoreAnswers(questions, questions.map((q) => (q.answerIndex + 1) % 4));
    expect(s.score).toBe(0);
    expect(s.correctCount).toBe(0);
  });

  it('정답 1개당 5점, 카테고리별로 따로 센다', () => {
    const answers = questions.map((q, i) =>
      q.category === 'history' || (q.category === 'geography' && i % 5 < 2) ? q.answerIndex : null,
    );
    const s = scoreAnswers(questions, answers);
    expect(s.correctCount).toBe(7);
    expect(s.score).toBe(35);
    expect(s.correctByCategory).toEqual({ history: 5, science: 0, geography: 2, general: 0 });
    expect(s.totalByCategory).toEqual({ history: 5, science: 5, geography: 5, general: 5 });
  });
});
