import { describe, expect, it } from 'vitest';
import raw from '../data/questions.json';
import { CATEGORIES, type Question } from './types';

const questions = raw as Question[];

describe('questions.json', () => {
  it('카테고리별 30문제, 총 120문제', () => {
    expect(questions).toHaveLength(120);
    for (const c of CATEGORIES) {
      expect(questions.filter((q) => q.category === c)).toHaveLength(30);
    }
  });

  it('ID가 겹치지 않는다', () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
  });

  it.each(questions.map((q) => [q.id, q] as const))('%s 형식이 올바르다', (_, q) => {
    expect(CATEGORIES).toContain(q.category);
    expect(q.question.trim()).not.toBe('');
    expect(q.options).toHaveLength(4);
    expect(new Set(q.options).size).toBe(4);
    expect(Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex <= 3).toBe(true);
    expect(q.explanation.trim()).not.toBe('');
    expect(['easy', 'normal', 'hard']).toContain(q.difficulty);
  });
});
