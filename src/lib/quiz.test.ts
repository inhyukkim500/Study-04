import { describe, expect, it } from 'vitest';
import { buildGame, pickQuestions, presentQuestion, TOTAL_QUESTIONS } from './quiz';
import { shuffle } from './random';
import { makeQuestion, seededRng } from './testUtils';
import { CATEGORIES, type Question } from './types';

const pool: Question[] = CATEGORIES.flatMap((c) =>
  Array.from({ length: 30 }, (_, i) => makeQuestion(`${c}-${i}`, c)),
);

describe('shuffle', () => {
  it('원본을 바꾸지 않고 같은 원소를 모두 담은 새 배열을 돌려준다', () => {
    const src = [1, 2, 3, 4, 5];
    const out = shuffle(src, seededRng(1));
    expect(src).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual(src);
  });
});

describe('pickQuestions', () => {
  it('카테고리 순서대로 5문제씩 총 20문제를 뽑는다', () => {
    const picked = pickQuestions(pool, seededRng(42));
    expect(picked).toHaveLength(TOTAL_QUESTIONS);
    expect(picked.map((q) => q.category)).toEqual(CATEGORIES.flatMap((c) => Array(5).fill(c)));
  });

  it('한 판 안에 중복 문제가 없다', () => {
    for (let seed = 0; seed < 50; seed++) {
      const ids = pickQuestions(pool, seededRng(seed)).map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('카테고리 안에서는 무작위로 뽑는다 (시드가 다르면 세트가 달라진다)', () => {
    const a = pickQuestions(pool, seededRng(1)).map((q) => q.id);
    const b = pickQuestions(pool, seededRng(2)).map((q) => q.id);
    expect(a).not.toEqual(b);
  });

  it('카테고리 문제가 부족하면 오류를 낸다', () => {
    const small = pool.filter((q) => q.category !== 'science' || q.id.endsWith('-0'));
    expect(() => pickQuestions(small)).toThrow(/science/);
  });
});

describe('presentQuestion', () => {
  it('보기 순서는 0~3의 순열이다', () => {
    const p = presentQuestion(makeQuestion('x', 'history'), seededRng(7));
    expect([...p.optionOrder].sort()).toEqual([0, 1, 2, 3]);
  });

  it('여러 번 출제하면 보기 순서가 섞인다', () => {
    const rng = seededRng(3);
    const orders = new Set(
      Array.from({ length: 20 }, () => presentQuestion(makeQuestion('x', 'history'), rng).optionOrder.join()),
    );
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe('buildGame', () => {
  it('20문제를 보기 순서와 함께 만든다', () => {
    const game = buildGame(pool, seededRng(9));
    expect(game).toHaveLength(20);
    game.forEach((p) => expect(p.optionOrder).toHaveLength(4));
  });
});
