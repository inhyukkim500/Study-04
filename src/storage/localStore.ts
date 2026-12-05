import { addRecord, sortRecords } from '../lib/leaderboard';
import { CATEGORIES, type ScoreRecord } from '../lib/types';

/**
 * 순위표 저장소. MVP는 localStorage, 3단계에서 서버 API 구현으로 바꿀 수 있도록 인터페이스로 둔다.
 */
export interface LeaderboardStore {
  load(): ScoreRecord[];
  /** 기록을 저장하고 저장 후 순위와 전체 기록 수를 돌려준다. */
  save(record: ScoreRecord): { rank: number; total: number };
}

const LEADERBOARD_KEY = 'trivia-quiz:leaderboard:v1';
const NICKNAME_KEY = 'trivia-quiz:last-nickname';

function isScoreRecord(value: unknown): value is ScoreRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  const byCat = r.correctByCategory as Record<string, unknown> | undefined;
  return (
    typeof r.id === 'string' &&
    typeof r.nickname === 'string' &&
    typeof r.score === 'number' &&
    typeof r.durationSec === 'number' &&
    typeof r.createdAt === 'string' &&
    typeof byCat === 'object' &&
    byCat !== null &&
    CATEGORIES.every((c) => typeof byCat[c] === 'number')
  );
}

export const localLeaderboardStore: LeaderboardStore = {
  load() {
    try {
      const raw = localStorage.getItem(LEADERBOARD_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? sortRecords(parsed.filter(isScoreRecord)) : [];
    } catch {
      return [];
    }
  },
  save(record) {
    const { records, rank } = addRecord(this.load(), record);
    try {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(records));
    } catch {
      // 저장 공간 부족 등: 이번 판 순위는 그대로 보여 준다.
    }
    return { rank, total: records.length };
  },
};

/** F-3: 마지막으로 쓴 닉네임 기억 */
export function loadLastNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLastNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // 무시
  }
}
