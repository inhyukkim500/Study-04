import type { ScoreRecord } from './types';

export const LEADERBOARD_LIMIT = 100;

/** 점수 내림차순 → 소요 시간 오름차순 → 기록 일시 오름차순. (게임 규칙 '동점 처리') */
export function compareRecords(a: ScoreRecord, b: ScoreRecord): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.durationSec !== b.durationSec) return a.durationSec - b.durationSec;
  return Date.parse(a.createdAt) - Date.parse(b.createdAt);
}

export function sortRecords(records: readonly ScoreRecord[]): ScoreRecord[] {
  return [...records].sort(compareRecords);
}

/** 기록을 넣은 뒤 정렬된 목록과 그 기록의 순위(1부터)를 돌려준다. */
export function addRecord(
  records: readonly ScoreRecord[],
  record: ScoreRecord,
): { records: ScoreRecord[]; rank: number } {
  const sorted = sortRecords([...records, record]);
  return { records: sorted, rank: sorted.findIndex((r) => r.id === record.id) + 1 };
}

export function topRecords(records: readonly ScoreRecord[], limit = LEADERBOARD_LIMIT): ScoreRecord[] {
  return sortRecords(records).slice(0, limit);
}

export type LeaderboardPeriod = 'all' | 'week';

/** now가 속한 주의 월요일 0시 (로컬 시간) */
export function startOfWeek(now: Date): Date {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysSinceMonday = (start.getDay() + 6) % 7; // 일요일(0) → 6, 월요일(1) → 0
  start.setDate(start.getDate() - daysSinceMonday);
  return start;
}

/** 기간에 맞는 기록만 남긴다. 'week'는 이번 주 월요일 0시 이후 기록. (F-18) */
export function filterByPeriod(
  records: readonly ScoreRecord[],
  period: LeaderboardPeriod,
  now: Date,
): ScoreRecord[] {
  if (period === 'all') return [...records];
  const from = startOfWeek(now).getTime();
  return records.filter((r) => Date.parse(r.createdAt) >= from);
}
