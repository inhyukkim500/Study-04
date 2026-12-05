import { CATEGORIES, type Category, type CategoryCounts, type Question } from './types';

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

/**
 * 서버가 저장한 기록(카테고리별 맞힌 개수)과 출제된 문제의 카테고리로 결과 화면용 요약을 만든다.
 * 점수는 서버 기록 값을 그대로 쓴다.
 */
export function summarizeRecord(
  record: { score: number; correctByCategory: CategoryCounts },
  questions: readonly { category: Category }[],
): ScoreSummary {
  const totalByCategory = emptyCounts();
  for (const q of questions) totalByCategory[q.category]++;
  return {
    score: record.score,
    correctCount: CATEGORIES.reduce((sum, c) => sum + record.correctByCategory[c], 0),
    total: questions.length,
    correctByCategory: record.correctByCategory,
    totalByCategory,
  };
}
