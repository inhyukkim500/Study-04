export const CATEGORIES = ['history', 'science', 'geography', 'general'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  history: '한국사',
  science: '과학',
  geography: '지리',
  general: '일반상식',
};

export type Difficulty = 'easy' | 'normal' | 'hard';

/** PRD 데이터 모델의 Question */
export interface Question {
  id: string;
  category: Category;
  question: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  difficulty?: Difficulty;
}

/**
 * 화면에 낼 문제. optionOrder[i]는 화면의 i번째 보기가 원래 options의 몇 번째인지 나타낸다.
 * 정답 판정은 항상 원래 인덱스로 하므로 섞인 순서와 무관하다.
 */
export interface PresentedQuestion {
  question: Question;
  optionOrder: number[];
}

export type CategoryCounts = Record<Category, number>;

/** PRD 데이터 모델의 ScoreRecord */
export interface ScoreRecord {
  id: string;
  nickname: string;
  score: number;
  correctByCategory: CategoryCounts;
  durationSec: number;
  createdAt: string; // ISO 8601
}

/** 0 이상 1 미만의 난수를 돌려주는 함수. 테스트에서 고정값을 주입하기 위해 쓴다. */
export type Rng = () => number;
