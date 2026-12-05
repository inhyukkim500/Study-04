import { existsSync, mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { createApp } from './app';
import { loadBannedWords, loadQuestions } from './content';
import { openDatabase } from './db';
import { paths } from './paths';

/**
 * 개발: tsx watch src/index.ts → API만 (프론트는 Vite가 서비스)
 * 베타: tsx src/index.ts --beta → 빌드된 프론트(dist)와 API를 한 포트로, 같은 네트워크(LAN)의 기기에 공개.
 *       데이터는 개발용과 섞이지 않게 data/beta.db에 쌓는다.
 */
const beta = process.argv.includes('--beta');
const PORT = Number(process.env.PORT ?? 3001);
const DB_PATH = beta ? paths.betaDb : paths.devDb;

if (beta && !existsSync(join(paths.clientDist, 'index.html'))) {
  console.error(`빌드된 프론트엔드가 없습니다: ${paths.clientDist}\n루트에서 npm run build를 먼저 실행하세요.`);
  process.exit(1);
}
if (DB_PATH !== ':memory:') mkdirSync(dirname(DB_PATH), { recursive: true });

const questions = loadQuestions(paths.questions);
const bannedWords = loadBannedWords(paths.bannedWords);
const app = createApp({
  db: openDatabase(DB_PATH),
  questions,
  bannedWords,
  clientDir: beta ? paths.clientDist : undefined,
});

/** 같은 와이파이의 다른 기기가 접속할 수 있는 IPv4 주소 */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n!.address);
}

function onListening() {
  console.log(`[api] http://localhost:${PORT}  (문제 ${questions.length}개, 금칙어 ${bannedWords.length}개, DB ${DB_PATH})`);
  if (beta) {
    console.log('\n베타 테스트 모드: 테스터는 같은 와이파이에서 아래 주소로 접속하세요.');
    for (const ip of lanAddresses()) console.log(`  http://${ip}:${PORT}`);
    console.log('\n접속이 안 되면 Windows 방화벽에서 Node.js의 "개인 네트워크" 접근을 허용하세요.');
    console.log('리포트: 루트에서 npm run beta:report\n');
  }
}

// 베타는 LAN의 IPv4 기기가 접속하도록 0.0.0.0, 개발은 Node 기본값(모든 인터페이스)
if (beta) app.listen(PORT, '0.0.0.0', onListening);
else app.listen(PORT, onListening);
