import { describe, expect, it } from 'vitest';
import { wrongAnswers, wrongAnswersFromResults } from './review';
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

describe('wrongAnswersFromResults', () => {
  const pub = questions.map(({ id, category, question, options }) => ({ id, category, question, options }));
  const res = (i: number, choice: number, answerIndex: number) => ({
    questionId: pub[i].id,
    choice,
    correct: choice === answerIndex,
    answerIndex,
    explanation: `해설${i}`,
    answeredCount: i + 1,
  });

  it('서버가 알려 준 정답 위치와 해설을 채워 틀린 문제만 돌려준다', () => {
    const wrong = wrongAnswersFromResults(pub, [res(0, 0, 0), res(1, 2, 3), null, res(3, 1, 1)]);
    expect(wrong).toEqual([{ question: { ...pub[1], answerIndex: 3, explanation: '해설1' }, chosen: 2 }]);
  });
});
