import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Database from 'better-sqlite3';
import { buildBetaReport } from './betaReport';
import { loadQuestions } from './content';
import { paths } from './paths';

/**
 * 베타 리포트 출력: npm run report -- [--db 경로] [--out 파일]
 * 기본 DB는 베타 모드가 쓰는 data/beta.db. DB는 읽기 전용으로 연다.
 */
const { values } = parseArgs({
  options: { db: { type: 'string' }, out: { type: 'string' } },
});

const dbPath = values.db ?? paths.betaDb;
const db = new Database(dbPath, { readonly: true, fileMustExist: true });
const report = buildBetaReport(db, loadQuestions(paths.questions));

if (values.out) {
  writeFileSync(values.out, report);
  console.log(`리포트를 저장했습니다: ${values.out} (DB ${dbPath})`);
} else {
  process.stdout.write(report);
}
