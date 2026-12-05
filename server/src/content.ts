import { readFileSync } from 'node:fs';
import { CATEGORIES, type Question } from '../../src/lib/types';

/**
 * 문제 풀 JSON을 읽는다. 문제는 데이터이므로 파일만 고치고 서버를 다시 시작하면 반영된다.
 * 형식이 깨진 문제가 섞여 있으면 서버가 아예 뜨지 않도록 여기서 막는다.
 */
export function loadQuestions(file: string): Question[] {
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error(`${file}: 문제 목록은 배열이어야 합니다.`);
  for (const q of raw as Question[]) {
    const ok =
      typeof q?.id === 'string' &&
      (CATEGORIES as readonly string[]).includes(q.category) &&
      typeof q.question === 'string' &&
      Array.isArray(q.options) &&
      q.options.length === 4 &&
      Number.isInteger(q.answerIndex) &&
      q.answerIndex >= 0 &&
      q.answerIndex < 4 &&
      typeof q.explanation === 'string';
    if (!ok) throw new Error(`${file}: 형식이 잘못된 문제가 있습니다: ${JSON.stringify(q)}`);
  }
  return raw as Question[];
}

/** 금칙어 파일을 읽는다. 빈 줄과 '#' 주석 줄은 건너뛰고 소문자로 맞춘다. */
export function loadBannedWords(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** 닉네임에 금칙어가 들어 있는지 (대소문자 무시, 부분 일치) */
export function containsBannedWord(nickname: string, bannedWords: readonly string[]): boolean {
  const lower = nickname.toLowerCase();
  return bannedWords.some((word) => lower.includes(word));
}
