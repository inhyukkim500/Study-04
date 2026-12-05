import type { AnswerResult, PublicQuestion } from './apiTypes';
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

/**
 * 서버 채점 결과로 오답 노트를 만든다. 문제(PublicQuestion)에는 정답이 없으므로
 * 답을 낸 뒤 서버가 알려 준 정답 위치·해설을 채워 넣는다. 보기와 인덱스는 모두 화면 순서 기준이다.
 * 답하지 않은 문제는 정답을 모르므로 넣지 않는다. (완주한 판에는 없다.)
 */
export function wrongAnswersFromResults(
  questions: readonly PublicQuestion[],
  results: readonly (AnswerResult | null)[],
): WrongAnswer[] {
  return questions.flatMap((q, i) => {
    const r = results[i];
    if (!r || r.correct) return [];
    return [{ question: { ...q, answerIndex: r.answerIndex, explanation: r.explanation }, chosen: r.choice }];
  });
}
