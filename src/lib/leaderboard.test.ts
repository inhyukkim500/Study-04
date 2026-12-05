import { describe, expect, it } from 'vitest';
import {
  addRecord,
  compareRecords,
  filterByPeriod,
  sortRecords,
  startOfWeek,
  topRecords,
} from './leaderboard';
import { makeRecord } from './testUtils';

describe('sortRecords', () => {
  it('점수 내림차순으로 정렬한다', () => {
    const sorted = sortRecords([
      makeRecord({ id: 'a', score: 40 }),
      makeRecord({ id: 'b', score: 90 }),
      makeRecord({ id: 'c', score: 65 }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });

  it('동점이면 소요 시간이 짧은 쪽이 위', () => {
    const sorted = sortRecords([
      makeRecord({ id: 'slow', score: 80, durationSec: 200 }),
      makeRecord({ id: 'fast', score: 80, durationSec: 120 }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(['fast', 'slow']);
  });

  it('점수와 시간이 같으면 먼저 기록한 쪽이 위', () => {
    const sorted = sortRecords([
      makeRecord({ id: 'late', createdAt: '2026-12-05T10:00:00.000Z' }),
      makeRecord({ id: 'early', createdAt: '2026-12-04T10:00:00.000Z' }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(['early', 'late']);
  });

  it('원본 배열을 바꾸지 않는다', () => {
    const src = [makeRecord({ id: 'a', score: 10 }), makeRecord({ id: 'b', score: 20 })];
    sortRecords(src);
    expect(src.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('완전히 같은 기록은 0을 돌려준다', () => {
    expect(compareRecords(makeRecord({ id: 'a' }), makeRecord({ id: 'b' }))).toBe(0);
  });
});

describe('addRecord', () => {
  it('새 기록의 순위를 돌려준다', () => {
    const existing = [
      makeRecord({ id: 'a', score: 90 }),
      makeRecord({ id: 'b', score: 70 }),
      makeRecord({ id: 'c', score: 50 }),
    ];
    const { records, rank } = addRecord(existing, makeRecord({ id: 'me', score: 70, durationSec: 50 }));
    expect(rank).toBe(2);
    expect(records.map((r) => r.id)).toEqual(['a', 'me', 'b', 'c']);
  });

  it('빈 순위표에 넣으면 1위', () => {
    expect(addRecord([], makeRecord({ id: 'me' })).rank).toBe(1);
  });
});

describe('topRecords', () => {
  it('상위 N개만 돌려준다', () => {
    const many = Array.from({ length: 120 }, (_, i) => makeRecord({ id: `r${i}`, score: i % 101 }));
    const top = topRecords(many);
    expect(top).toHaveLength(100);
    expect(top[0].score).toBe(100);
  });
});

describe('startOfWeek', () => {
  // 2026-12-05는 토요일, 그 주 월요일은 11-30
  it.each([
    ['토요일', new Date(2026, 11, 5, 13, 44), new Date(2026, 10, 30)],
    ['월요일 0시', new Date(2026, 10, 30, 0, 0), new Date(2026, 10, 30)],
    ['일요일 밤', new Date(2026, 11, 6, 23, 59), new Date(2026, 10, 30)],
    ['다음 월요일', new Date(2026, 11, 7, 9, 0), new Date(2026, 11, 7)],
    ['연도 경계', new Date(2027, 0, 1, 12, 0), new Date(2026, 11, 28)],
  ])('%s → 그 주 월요일 0시', (_, now, expected) => {
    expect(startOfWeek(now)).toEqual(expected);
  });
});

describe('filterByPeriod', () => {
  const now = new Date(2026, 11, 5, 12, 0);
  const records = [
    makeRecord({ id: 'lastSunday', createdAt: new Date(2026, 10, 29, 23, 59).toISOString() }),
    makeRecord({ id: 'monday', createdAt: new Date(2026, 10, 30, 0, 0).toISOString() }),
    makeRecord({ id: 'today', createdAt: new Date(2026, 11, 5, 11, 0).toISOString() }),
  ];

  it("'all'은 모든 기록", () => {
    expect(filterByPeriod(records, 'all', now).map((r) => r.id)).toEqual(['lastSunday', 'monday', 'today']);
  });

  it("'week'는 이번 주 월요일 0시 이후 기록만", () => {
    expect(filterByPeriod(records, 'week', now).map((r) => r.id)).toEqual(['monday', 'today']);
  });
});
