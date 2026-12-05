import { REPORT_REASON_LABEL, type ReportReason } from '../../src/lib/apiTypes';
import { formatDuration } from '../../src/lib/format';
import { CATEGORIES, CATEGORY_LABEL, type Category, type Question } from '../../src/lib/types';
import type { Db } from './db';

/**
 * PRD 마일스톤 4(베타 테스트)용 리포트. DB에 쌓인 플레이 기록으로
 * 성공 지표와 '문제 난이도·오류 조정' 후보를 Markdown으로 정리한다.
 */

export const THRESHOLDS = {
  /** 문제별 판단에 필요한 최소 응답 수. 이보다 적으면 조정 후보로 올리지 않는다. */
  minSample: 3,
  /** 정답률이 이 이상이면 '너무 쉬움' */
  tooEasy: 0.9,
  /** 정답률이 이 이하이면 '너무 어려움' */
  tooHard: 0.3,
  /** 전체 응답 중 한 오답 보기에 몰린 비율이 이 이상이면 '정답 오류 의심' */
  skewedWrong: 0.5,
  /** difficulty 표기와 실제 정답률이 어긋났다고 보는 기준 */
  easyBelow: 0.5,
  hardAbove: 0.85,
  /** PRD 성공 지표 목표 */
  testers: 10,
  completionRate: 0.7,
  replayRate: 0.3,
  scoreMin: 55,
  scoreMax: 75,
  reportsPer1000: 1,
} as const;

interface SessionRow {
  id: string;
  nickname: string;
  client_ip: string;
  question_ids: string;
  option_orders: string;
  started_at: string;
  finished_at: string | null;
  is_replay: number;
}

interface QuestionStat {
  question: Question;
  answered: number;
  correct: number;
  /** 원래 보기 인덱스별 선택 횟수 */
  picks: number[];
  reports: { reason: ReportReason; comment: string }[];
}

export interface BetaSummary {
  testers: number;
  devices: number;
  started: number;
  finished: number;
  replays: number;
  completionRate: number | null;
  replayRate: number | null;
  averageScore: number | null;
  reportCount: number;
  reportsPer1000: number | null;
}

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);
const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
const mark = (ok: boolean | null) => (ok === null ? '–' : ok ? '✅' : '❌');
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function collect(db: Db, questions: readonly Question[]) {
  const sessions = db
    .prepare<[], SessionRow>(
      'SELECT id, nickname, client_ip, question_ids, option_orders, started_at, finished_at, is_replay FROM sessions',
    )
    .all();
  const answers = db
    .prepare<[], { session_id: string; position: number; question_id: string; choice: number; correct: number }>(
      'SELECT session_id, position, question_id, choice, correct FROM answers',
    )
    .all();
  const records = db
    .prepare<[], { score: number; duration_sec: number }>('SELECT score, duration_sec FROM score_records')
    .all();
  const reports = db
    .prepare<[], { question_id: string; reason: ReportReason; comment: string }>(
      'SELECT question_id, reason, comment FROM question_reports ORDER BY created_at',
    )
    .all();

  const stats = new Map<string, QuestionStat>(
    questions.map((q) => [q.id, { question: q, answered: 0, correct: 0, picks: [0, 0, 0, 0], reports: [] }]),
  );
  const orders = new Map(sessions.map((s) => [s.id, JSON.parse(s.option_orders) as number[][]]));

  for (const a of answers) {
    const stat = stats.get(a.question_id);
    if (!stat) continue; // 문제 풀에서 빠진 문제
    stat.answered++;
    if (a.correct) stat.correct++;
    const original = orders.get(a.session_id)?.[a.position]?.[a.choice];
    if (original !== undefined) stat.picks[original]++;
  }
  for (const r of reports) stats.get(r.question_id)?.reports.push({ reason: r.reason, comment: r.comment });

  const finished = records.length;
  const replays = sessions.filter((s) => s.is_replay === 1).length;
  const summary: BetaSummary = {
    testers: new Set(sessions.map((s) => s.nickname)).size,
    devices: new Set(sessions.map((s) => s.client_ip)).size,
    started: sessions.length,
    finished,
    replays,
    completionRate: ratio(finished, sessions.length),
    // PRD: 결과 화면에서 '다시 하기'를 누른 비율 → 다시 하기로 시작한 판 수 / 완주한 판 수
    replayRate: ratio(replays, finished),
    averageScore: finished ? records.reduce((s, r) => s + r.score, 0) / finished : null,
    reportCount: reports.length,
    reportsPer1000: finished ? (reports.length / finished) * 1000 : null,
  };

  return { sessions, records, stats: [...stats.values()], summary };
}

/** 조정 후보 판정. 표본이 minSample 미만이면 신고만 본다. */
export function flagsFor(stat: QuestionStat): string[] {
  const flags: string[] = [];
  const reasons = new Set(stat.reports.map((r) => r.reason));
  if (reasons.has('wrong_answer') || reasons.has('ambiguous')) flags.push('정답 오류 신고');
  if (reasons.has('wrong_explanation')) flags.push('해설 오류 신고');
  if (stat.answered < THRESHOLDS.minSample) return flags;

  const rate = stat.correct / stat.answered;
  const topWrong = Math.max(...stat.picks.filter((_, i) => i !== stat.question.answerIndex));
  if (topWrong / stat.answered >= THRESHOLDS.skewedWrong) flags.push('오답이 한 보기에 몰림');
  if (rate >= THRESHOLDS.tooEasy) flags.push('너무 쉬움');
  if (rate <= THRESHOLDS.tooHard) flags.push('너무 어려움');
  if (stat.question.difficulty === 'easy' && rate < THRESHOLDS.easyBelow) flags.push("'easy' 표기보다 어려움");
  if (stat.question.difficulty === 'hard' && rate > THRESHOLDS.hardAbove) flags.push("'hard' 표기보다 쉬움");
  return flags;
}

export function buildBetaReport(db: Db, questions: readonly Question[], generatedAt = new Date()): string {
  const { sessions, records, stats, summary: s } = collect(db, questions);
  const T = THRESHOLDS;
  const out: string[] = [];
  const line = (text = '') => out.push(text);

  const times = sessions.map((x) => x.started_at).sort();
  line('# 베타 테스트 리포트');
  line();
  line(`- 생성: ${generatedAt.toISOString()}`);
  line(`- 데이터 기간: ${times.length ? `${times[0]} ~ ${times[times.length - 1]}` : '기록 없음'}`);
  line(`- 참여: 닉네임 ${s.testers}개, 기기(IP) ${s.devices}대, 시작한 판 ${s.started}, 완주한 판 ${s.finished}`);
  line();

  line('## 1. PRD 성공 지표');
  line();
  line('|지표|값|목표|판정|');
  line('|-|-|-|-|');
  line(`|참여자 수|${s.testers}명|${T.testers}명 이상 (마일스톤 4)|${mark(s.started ? s.testers >= T.testers : null)}|`);
  line(`|완주율|${pct(s.completionRate)} (${s.finished}/${s.started})|${pct(T.completionRate)} 이상|${mark(s.completionRate === null ? null : s.completionRate >= T.completionRate)}|`);
  line(`|재플레이율|${pct(s.replayRate)} (${s.replays}/${s.finished})|${pct(T.replayRate)} 이상|${mark(s.replayRate === null ? null : s.replayRate >= T.replayRate)}|`);
  line(`|평균 점수|${s.averageScore === null ? '–' : `${s.averageScore.toFixed(1)}점`}|${T.scoreMin}~${T.scoreMax}점|${mark(s.averageScore === null ? null : s.averageScore >= T.scoreMin && s.averageScore <= T.scoreMax)}|`);
  line(`|오류 신고|${s.reportCount}건 (1,000판당 ${s.reportsPer1000 === null ? '–' : s.reportsPer1000.toFixed(0)}건)|1,000판당 ${T.reportsPer1000}건 이하|${mark(s.reportsPer1000 === null ? null : s.reportsPer1000 <= T.reportsPer1000)}|`);
  line();
  line('> 베타 규모(수십 판)에서는 1,000판당 신고 수가 크게 부풀려진다. 신고 건마다 내용을 확인하는 데 쓰고, 목표 판정은 참고만 한다.');
  line();

  line('## 2. 점수와 소요 시간 (완주한 판)');
  line();
  if (records.length === 0) {
    line('완주한 판이 없다.');
  } else {
    const durations = records.map((r) => r.duration_sec);
    line(`- 점수 중앙값 ${median(records.map((r) => r.score))}점, 최저 ${Math.min(...records.map((r) => r.score))}점, 최고 ${Math.max(...records.map((r) => r.score))}점`);
    line(`- 소요 시간 중앙값 ${formatDuration(Math.round(median(durations)!))}, 평균 ${formatDuration(Math.round(durations.reduce((a, b) => a + b, 0) / durations.length))} (PRD 목표: 한 판 5분 안팎)`);
    line();
    line('|점수|판 수||');
    line('|-|-|-|');
    for (let low = 0; low <= 100; low += 20) {
      const high = low === 100 ? 100 : low + 15;
      const n = records.filter((r) => r.score >= low && r.score <= high).length;
      line(`|${low === 100 ? '100' : `${low}~${high}`}|${n}|${'█'.repeat(n)}|`);
    }
  }
  line();

  line('## 3. 카테고리별 정답률');
  line();
  line('|카테고리|응답|정답률|');
  line('|-|-|-|');
  for (const c of CATEGORIES) {
    const inCat = stats.filter((x) => x.question.category === c);
    const answered = inCat.reduce((a, x) => a + x.answered, 0);
    const correct = inCat.reduce((a, x) => a + x.correct, 0);
    line(`|${CATEGORY_LABEL[c as Category]}|${answered}|${pct(ratio(correct, answered))}|`);
  }
  line();

  line('## 4. 조정 후보 문제');
  line();
  line(
    `기준: 응답 ${T.minSample}회 이상인 문제만 정답률로 판단한다. 너무 쉬움 ≥ ${pct(T.tooEasy)}, 너무 어려움 ≤ ${pct(T.tooHard)}, ` +
      `한 오답 보기 선택 ≥ ${pct(T.skewedWrong)}이면 정답 오류 의심. 신고가 있으면 응답 수와 관계없이 올린다.`,
  );
  line();
  const flagged = stats
    .map((x) => ({ stat: x, flags: flagsFor(x) }))
    .filter((x) => x.flags.length > 0)
    // 오류 의심(신고·쏠림)을 먼저, 그다음 정답률 낮은 순
    .sort((a, b) => {
      const severity = (f: string[]) => (f.some((x) => x.includes('오류') || x.includes('몰림')) ? 0 : 1);
      return severity(a.flags) - severity(b.flags) || a.stat.correct / (a.stat.answered || 1) - b.stat.correct / (b.stat.answered || 1);
    });
  if (flagged.length === 0) {
    line('해당하는 문제가 없다.');
  } else {
    line('|ID|문제|정답|응답|정답률|표기 난이도|가장 많이 고른 오답|판정|');
    line('|-|-|-|-|-|-|-|-|');
    for (const { stat, flags } of flagged) {
      const q = stat.question;
      const wrongPicks = stat.picks.map((n, i) => ({ n, i })).filter((p) => p.i !== q.answerIndex && p.n > 0);
      const top = wrongPicks.sort((a, b) => b.n - a.n)[0];
      line(
        `|${q.id}|${cell(q.question)}|${cell(q.options[q.answerIndex])}|${stat.answered}|${pct(ratio(stat.correct, stat.answered))}|` +
          `${q.difficulty ?? '–'}|${top ? `${cell(q.options[top.i])} (${top.n})` : '–'}|${flags.join(', ')}|`,
      );
    }
  }
  line();

  line('## 5. 오류 신고 목록');
  line();
  const reported = stats.filter((x) => x.reports.length > 0);
  if (reported.length === 0) {
    line('신고가 없다.');
  } else {
    for (const stat of reported) {
      const q = stat.question;
      line(`### ${q.id} · ${q.question}`);
      line();
      line(`- 보기: ${q.options.map((o, i) => (i === q.answerIndex ? `**${o}** (정답)` : o)).join(' / ')}`);
      line(`- 해설: ${q.explanation}`);
      for (const r of stat.reports) {
        line(`- 신고: ${REPORT_REASON_LABEL[r.reason] ?? r.reason}${r.comment ? ` — "${r.comment}"` : ''}`);
      }
      line();
    }
  }

  line('## 6. 문제별 정답률 (출제된 문제, 정답률 낮은 순)');
  line();
  const shown = stats.filter((x) => x.answered > 0).sort((a, b) => a.correct / a.answered - b.correct / b.answered);
  const unseen = stats.length - shown.length;
  line(`출제된 문제 ${shown.length}개 / 전체 ${stats.length}개${unseen ? ` (아직 한 번도 안 나온 문제 ${unseen}개)` : ''}`);
  line();
  if (shown.length > 0) {
    line('|ID|카테고리|표기 난이도|응답|정답률|');
    line('|-|-|-|-|-|');
    for (const x of shown) {
      line(`|${x.question.id}|${CATEGORY_LABEL[x.question.category]}|${x.question.difficulty ?? '–'}|${x.answered}|${pct(x.correct / x.answered)}|`);
    }
  }

  return out.join('\n') + '\n';
}
