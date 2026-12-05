import { shuffle } from './random';
import { CATEGORIES, type PresentedQuestion, type Question, type Rng } from './types';

export const QUESTIONS_PER_CATEGORY = 5;
export const TOTAL_QUESTIONS = QUESTIONS_PER_CATEGORY * CATEGORIES.length;

/**
 * 카테고리 순서(한국사 → 과학 → 지리 → 일반상식)대로 각 카테고리에서
 * 중복 없이 무작위로 perCategory개씩 뽑는다. (F-4, 게임 규칙 '출제 순서')
 */
export function pickQuestions(
  pool: readonly Question[],
  rng: Rng = Math.random,
  perCategory: number = QUESTIONS_PER_CATEGORY,
): Question[] {
  return CATEGORIES.flatMap((category) => {
    const inCategory = pool.filter((q) => q.category === category);
    if (inCategory.length < perCategory) {
      throw new Error(
        `'${category}' 카테고리 문제가 ${inCategory.length}개뿐이라 ${perCategory}개를 뽑을 수 없습니다.`,
      );
    }
    return shuffle(inCategory, rng).slice(0, perCategory);
  });
}

/** 보기 순서를 섞어 화면에 낼 형태로 만든다. (F-6) */
export function presentQuestion(question: Question, rng: Rng = Math.random): PresentedQuestion {
  return { question, optionOrder: shuffle(question.options.map((_, i) => i), rng) };
}

/** 한 판에 쓸 20문제를 뽑고 보기 순서까지 섞는다. */
export function buildGame(pool: readonly Question[], rng: Rng = Math.random): PresentedQuestion[] {
  return pickQuestions(pool, rng).map((q) => presentQuestion(q, rng));
}
