import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { formatDateTime, formatDuration } from '../lib/format';
import { filterByPeriod, LEADERBOARD_LIMIT, topRecords, type LeaderboardPeriod } from '../lib/leaderboard';
import type { ScoreRecord } from '../lib/types';
import styles from './LeaderboardScreen.module.css';

interface Props {
  /** 저장된 전체 기록. 기간 필터와 상위 100위 자르기는 이 화면에서 한다. */
  records: ScoreRecord[];
  highlightId: string | null;
  onHome: () => void;
  onPlayAgain?: () => void;
}

const TABS: { period: LeaderboardPeriod; label: string }[] = [
  { period: 'all', label: '전체' },
  { period: 'week', label: '이번 주' },
];

export function LeaderboardScreen({ records, highlightId, onHome, onPlayAgain }: Props) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [now] = useState(() => new Date());
  const visible = useMemo(() => topRecords(filterByPeriod(records, period, now)), [records, period, now]);
  const mineRef = useRef<HTMLTableRowElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const baseId = useId();

  useEffect(() => {
    mineRef.current?.scrollIntoView({ block: 'center' });
  }, [period]);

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
        상위 {LEADERBOARD_LIMIT}위 · 점수 → 소요 시간 → 기록 순 · 이 기기에 저장된 기록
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
        {visible.length === 0 ? (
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
