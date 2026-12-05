import { isCorrect } from './scoring';
import type { Question } from './types';

export interface WrongAnswer {
  question: Question;
  /** 고른 보기의 원래 인덱스 (답하지 않았으면 null) */
  chosen: number | null;
}

/** 틀린(또는 답하지 않은) 문제를 출제 순서대로 돌려준다. (F-15 오답 노트) */
export function wrongAnswers(
  questions: readonly Question[],
  answers: readonly (number | null)[],
): WrongAnswer[] {
  return questions.flatMap((question, i) =>
    isCorrect(question, answers[i]) ? [] : [{ question, chosen: answers[i] ?? null }],
  );
}
