import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorNotice } from '../components/ErrorNotice';
import type { LeaderboardResponse } from '../lib/apiTypes';
import { formatDateTime, formatDuration } from '../lib/format';
import { LEADERBOARD_LIMIT, type LeaderboardPeriod } from '../lib/leaderboard';
import styles from './LeaderboardScreen.module.css';

interface Props {
  /** 기간별 순위표를 불러온다. 서버가 정렬과 상위 100위 자르기를 해서 돌려준다. */
  load: (period: LeaderboardPeriod) => Promise<LeaderboardResponse>;
  /** 실패했을 때 보여 줄 문구 */
  describeError: (e: unknown) => string;
  highlightId: string | null;
  onHome: () => void;
  onPlayAgain?: () => void;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; data: LeaderboardResponse };

const TABS: { period: LeaderboardPeriod; label: string }[] = [
  { period: 'all', label: '전체' },
  { period: 'week', label: '이번 주' },
];

export function LeaderboardScreen({ load, describeError, highlightId, onHome, onPlayAgain }: Props) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const mineRef = useRef<HTMLTableRowElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const baseId = useId();
  // 탭을 빠르게 바꿨을 때 늦게 도착한 이전 응답이 화면을 덮어쓰지 않게 한다.
  const requestSeq = useRef(0);

  const fetchPeriod = useCallback(
    (p: LeaderboardPeriod) => {
      const seq = ++requestSeq.current;
      setState({ status: 'loading' });
      load(p).then(
        (data) => seq === requestSeq.current && setState({ status: 'ok', data }),
        (e: unknown) => seq === requestSeq.current && setState({ status: 'error', message: describeError(e) }),
      );
    },
    [load, describeError],
  );

  useEffect(() => fetchPeriod(period), [fetchPeriod, period]);

  const visible = state.status === 'ok' ? state.data.records : [];

  useEffect(() => {
    mineRef.current?.scrollIntoView({ block: 'center' });
  }, [state]);

  // 탭 키보드 조작: ←/→로 전환 (WAI-ARIA 탭 패턴)
  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    setPeriod(TABS[next].period);
    tabRefs.current[next]?.focus();
  }

  const emptyMessage =
    period === 'week' ? '이번 주에는 아직 기록이 없어요.' : '아직 기록이 없어요. 첫 기록을 남겨 보세요!';

  return (
    <Card>
      <h1 className={styles.title}>순위표</h1>
      <p className={styles.caption}>
        상위 {LEADERBOARD_LIMIT}위 · 점수 → 소요 시간 → 기록 순
        {state.status === 'ok' && ` · 기록 ${state.data.total}개`}
      </p>

      <div role="tablist" aria-label="기간" className={styles.tabs}>
        {TABS.map((tab, i) => {
          const selected = tab.period === period;
          return (
            <button
              key={tab.period}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.period}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              className={`${styles.tab} ${selected ? styles.tabSelected : ''}`}
              onClick={() => setPeriod(tab.period)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {period === 'week' && <p className={styles.periodNote}>월요일 0시부터 지금까지의 기록</p>}

      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${period}`}>
        {state.status === 'loading' ? (
          <p className={styles.empty} aria-live="polite">
            순위표를 불러오는 중…
          </p>
        ) : state.status === 'error' ? (
          <ErrorNotice message={state.message} onRetry={() => fetchPeriod(period)} />
        ) : visible.length === 0 ? (
          <p className={styles.empty}>{emptyMessage}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">순위</th>
                  <th scope="col">닉네임</th>
                  <th scope="col" className={styles.num}>
                    점수
                  </th>
                  <th scope="col" className={styles.num}>
                    시간
                  </th>
                  <th scope="col" className={styles.date}>
                    기록 일시
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => {
                  const mine = r.id === highlightId;
                  return (
                    <tr
                      key={r.id}
                      ref={mine ? mineRef : undefined}
                      className={mine ? styles.mine : undefined}
                      aria-current={mine ? 'true' : undefined}
                    >
                      <td className={styles.rankCell}>{i + 1}</td>
                      <td className={styles.nick}>
                        {r.nickname}
                        {mine && <span className={styles.badge}>내 기록</span>}
                      </td>
                      <td className={styles.num}>{r.score}</td>
                      <td className={styles.num}>{formatDuration(r.durationSec)}</td>
                      <td className={styles.date}>{formatDateTime(r.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={styles.actions}>
        <Button variant="secondary" onClick={onHome}>
          처음으로
        </Button>
        {onPlayAgain && <Button onClick={onPlayAgain}>다시 하기</Button>}
      </div>
    </Card>
  );
}
