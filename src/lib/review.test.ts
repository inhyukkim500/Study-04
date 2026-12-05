import { describe, expect, it } from 'vitest';
import { wrongAnswers } from './review';
import { makeQuestion } from './testUtils';

const questions = [
  makeQuestion('q0', 'history', 0),
  makeQuestion('q1', 'science', 1),
  makeQuestion('q2', 'geography', 2),
  makeQuestion('q3', 'general', 3),
];

describe('wrongAnswers', () => {
  it('틀린 문제만 출제 순서대로, 고른 답과 함께 돌려준다', () => {
    const wrong = wrongAnswers(questions, [0, 3, 2, 1]);
    expect(wrong.map((w) => [w.question.id, w.chosen])).toEqual([
      ['q1', 3],
      ['q3', 1],
    ]);
  });

  it('답하지 않은 문제도 오답으로 넣는다', () => {
    expect(wrongAnswers(questions, [0, 1, null, 3])).toEqual([{ question: questions[2], chosen: null }]);
  });

  it('모두 맞히면 빈 배열', () => {
    expect(wrongAnswers(questions, [0, 1, 2, 3])).toEqual([]);
  });
});
