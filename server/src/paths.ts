import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 기본 파일 위치. 환경 변수로 바꿀 수 있다. */
export const paths = {
  serverRoot,
  devDb: process.env.DB_PATH ?? resolve(serverRoot, 'data', 'quiz.db'),
  betaDb: process.env.DB_PATH ?? resolve(serverRoot, 'data', 'beta.db'),
  questions: process.env.QUESTIONS_PATH ?? resolve(serverRoot, '..', 'src', 'data', 'questions.json'),
  bannedWords: process.env.BANNED_WORDS_PATH ?? resolve(serverRoot, 'data', 'banned-words.txt'),
  clientDist: resolve(serverRoot, '..', 'dist'),
};
