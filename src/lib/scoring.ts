import { CATEGORIES, type CategoryCounts, type Question } from './types';

export const POINTS_PER_CORRECT = 5;

export function isCorrect(question: Question, choice: number | null | undefined): boolean {
  return choice === question.answerIndex;
}

export interface ScoreSummary {
  score: number;
  correctCount: number;
  total: number;
  correctByCategory: CategoryCounts;
  totalByCategory: CategoryCounts;
}

function emptyCounts(): CategoryCounts {
  return Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as CategoryCounts;
}

/**
 * answers[i]는 questions[i]에 대해 고른 보기의 원래 인덱스(답하지 않았으면 null).
 * 정답 5점, 오답·미응답 0점. (게임 규칙 '점수')
 */
export function scoreAnswers(
  questions: readonly Question[],
  answers: readonly (number | null)[],
): ScoreSummary {
  const correctByCategory = emptyCounts();
  const totalByCategory = emptyCounts();
  let correctCount = 0;

  questions.forEach((q, i) => {
    totalByCategory[q.category]++;
    if (isCorrect(q, answers[i])) {
      correctByCategory[q.category]++;
      correctCount++;
    }
  });

  return {
    score: correctCount * POINTS_PER_CORRECT,
    correctCount,
    total: questions.length,
    correctByCategory,
    totalByCategory,
  };
}
