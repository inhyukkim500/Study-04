import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadBannedWords, loadQuestions } from './content';
import { openDatabase } from './db';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const PORT = Number(process.env.PORT ?? 3001);
const DB_PATH = process.env.DB_PATH ?? resolve(serverRoot, 'data', 'quiz.db');
const QUESTIONS_PATH = process.env.QUESTIONS_PATH ?? resolve(serverRoot, '..', 'src', 'data', 'questions.json');
const BANNED_WORDS_PATH = process.env.BANNED_WORDS_PATH ?? resolve(serverRoot, 'data', 'banned-words.txt');

if (DB_PATH !== ':memory:') mkdirSync(dirname(DB_PATH), { recursive: true });

const questions = loadQuestions(QUESTIONS_PATH);
const bannedWords = loadBannedWords(BANNED_WORDS_PATH);
const app = createApp({ db: openDatabase(DB_PATH), questions, bannedWords });

app.listen(PORT, () => {
  console.log(`[api] http://localhost:${PORT}  (문제 ${questions.length}개, 금칙어 ${bannedWords.length}개, DB ${DB_PATH})`);
});
