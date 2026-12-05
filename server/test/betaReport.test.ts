import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { CreateSessionResponse, PublicQuestion } from '../../src/lib/apiTypes';
import { CATEGORIES, type Question } from '../../src/lib/types';
import { createApp } from '../src/app';
import { buildBetaReport, collect, flagsFor } from '../src/betaReport';
import { openDatabase } from '../src/db';

/** 카테고리마다 5문제뿐인 작은 풀: 매 판 같은 20문제가 나와 문제별 표본이 빨리 쌓인다. */
const POOL: Question[] = CATEGORIES.flatMap((category, c) =>
  Array.from({ length: 5 }, (_, i) => ({
    id: `${category}-${i}`,
    category,
    question: `${category} 문제 ${i}`,
    options: ['가', '나', '다', '라'] as Question['options'],
    answerIndex: (c + i) % 4,
    explanation: '해설',
    difficulty: i === 0 ? ('easy' as const) : ('normal' as const),
  })),
);
const byId = new Map(POOL.map((q) => [q.id, q]));
const displayOf = (q: PublicQuestion, originalIndex: number) => q.options.indexOf(byId.get(q.id)!.options[originalIndex]);

function setup() {
  const db = openDatabase(':memory:');
  let clock = Date.parse('2026-12-07T01:00:00.000Z');
  const app = createApp({ db, questions: POOL, bannedWords: [], now: () => new Date((clock += 3000)) });

  /** pick(question)이 고를 '원래' 보기 인덱스를 돌려준다. finish가 false면 중도 이탈. */
  async function play(nickname: string, pick: (q: Question) => number, opts: { finish?: boolean; replay?: boolean; ip?: string } = {}) {
    const { finish = true, replay = false, ip = `10.0.0.${nickname.length}` } = opts;
    const s = (await request(app).post('/api/sessions').set('X-Forwarded-For', ip).send({ nickname, replay }))
      .body as CreateSessionResponse;
    const questions = finish ? s.questions : s.questions.slice(0, 3);
    for (const q of questions) {
      const choice = displayOf(q, pick(byId.get(q.id)!));
      await request(app).post(`/api/sessions/${s.sessionId}/answers`).send({ questionId: q.id, choice });
    }
    if (finish) await request(app).post(`/api/sessions/${s.sessionId}/finish`);
    return s;
  }
  return { db, app, play };
}

describe('베타 리포트', () => {
  it('PRD 성공 지표를 계산한다', async () => {
    const { db, play } = setup();
    const right = (q: Question) => q.answerIndex;
    await play('하나', right); // 100점
    await play('하나', () => 0, { replay: true }); // 다시 하기
    await play('둘째', right, { finish: false }); // 중도 이탈
    await play('셋째', (q) => (q.category === 'history' ? (q.answerIndex + 1) % 4 : q.answerIndex)); // 75점

    const { summary } = collect(db, POOL);
    expect(summary).toMatchObject({ testers: 3, started: 4, finished: 3, replays: 1, reportCount: 0 });
    expect(summary.completionRate).toBeCloseTo(3 / 4);
    expect(summary.replayRate).toBeCloseTo(1 / 3);

    const report = buildBetaReport(db, POOL, new Date('2026-12-07T02:00:00.000Z'));
    expect(report).toContain('|참여자 수|3명|10명 이상 (마일스톤 4)|❌|');
    expect(report).toContain('|완주율|75% (3/4)|70% 이상|✅|');
    expect(report).toContain('|재플레이율|33% (1/3)|30% 이상|✅|');
  });

  it('오답 쏠림·난이도·신고로 조정 후보를 고른다', async () => {
    const { db, app, play } = setup();
    // history-0(easy)은 모두 같은 오답 보기를 고른다 → 정답 오류 의심 + 'easy' 표기보다 어려움 + 너무 어려움
    // 나머지는 모두 맞힌다 → 너무 쉬움
    const pick = (q: Question) => (q.id === 'history-0' ? (q.answerIndex + 1) % 4 : q.answerIndex);
    const sessions = [];
    for (const name of ['가가', '나나', '다다']) sessions.push(await play(name, pick));

    const target = sessions[0].questions.find((q) => q.id === 'science-1')!;
    await request(app)
      .post(`/api/sessions/${sessions[0].sessionId}/reports`)
      .send({ questionId: target.id, reason: 'ambiguous', comment: '보기 둘이 다 맞아요' });

    const { stats } = collect(db, POOL);
    const flags = (id: string) => flagsFor(stats.find((s) => s.question.id === id)!);
    expect(flags('history-0')).toEqual(['오답이 한 보기에 몰림', '너무 어려움', "'easy' 표기보다 어려움"]);
    expect(flags('science-1')).toEqual(['정답 오류 신고', '너무 쉬움']);
    expect(flags('general-2')).toEqual(['너무 쉬움']);

    const report = buildBetaReport(db, POOL);
    // 조정 후보 표에서는 오류 의심 문제(쏠림·신고)가 맨 앞에 온다.
    const section = report.slice(report.indexOf('## 4.'), report.indexOf('## 5.'));
    const rows = section.split('\n').filter((l) => /^\|[a-z]+-\d\|/.test(l));
    expect(rows.slice(0, 2).map((r) => r.split('|')[1]).sort()).toEqual(['history-0', 'science-1']);
    expect(report).toContain('### science-1 · science 문제 1');
    expect(report).toContain('- 신고: 문제가 모호해요 (정답이 여러 개) — "보기 둘이 다 맞아요"');
    expect(report).toContain('|오류 신고|1건 (1,000판당 333건)|');
  });

  it('응답이 적은 문제는 정답률로 판단하지 않는다', async () => {
    const { db, play } = setup();
    await play('혼자', () => 0);
    const { stats } = collect(db, POOL);
    expect(stats.every((s) => flagsFor(s).length === 0)).toBe(true);
  });

  it('기록이 없어도 리포트를 만든다', () => {
    const report = buildBetaReport(openDatabase(':memory:'), POOL);
    expect(report).toContain('데이터 기간: 기록 없음');
    expect(report).toContain('완주한 판이 없다.');
  });
});
