import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { formatDuration } from '../lib/format';
import type { WrongAnswer } from '../lib/review';
import type { ScoreSummary } from '../lib/scoring';
import { CATEGORIES, CATEGORY_LABEL } from '../lib/types';
import styles from './ResultScreen.module.css';

interface Props {
  nickname: string;
  summary: ScoreSummary;
  durationSec: number;
  rank: number;
  totalRecords: number;
  wrong: WrongAnswer[];
  onPlayAgain: () => void;
  onShowLeaderboard: () => void;
}

export function ResultScreen({
  nickname,
  summary,
  durationSec,
  rank,
  totalRecords,
  wrong,
  onPlayAgain,
  onShowLeaderboard,
}: Props) {
  const [showReview, setShowReview] = useState(false);
  const reviewId = useId();

  return (
    <Card>
      <h1 className={styles.title}>결과</h1>
      <p className={styles.nickname}>{nickname} 님의 기록</p>

      <p className={styles.score}>
        {summary.score}
        <small> / 100점</small>
      </p>
      <p className={styles.rank}>
        {totalRecords}명 중 {rank}위
      </p>

      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>맞힌 개수</dt>
          <dd>
            {summary.correctCount} / {summary.total}
          </dd>
        </div>
        <div className={styles.stat}>
          <dt>소요 시간</dt>
          <dd>{formatDuration(durationSec)}</dd>
        </div>
      </dl>

      <h2 className={styles.sectionTitle}>카테고리별 성적</h2>
      <ul className={styles.categories}>
        {CATEGORIES.map((c) => {
          const correct = summary.correctByCategory[c];
          const total = summary.totalByCategory[c];
          return (
            <li key={c} className={styles.categoryRow}>
              <span>{CATEGORY_LABEL[c]}</span>
              <div className={styles.categoryBar} aria-hidden="true">
                <div className={styles.categoryFill} style={{ width: `${total ? (correct / total) * 100 : 0}%` }} />
              </div>
              <span className={styles.categoryCount}>
                {correct} / {total}
              </span>
            </li>
          );
        })}
      </ul>

      <h2 className={styles.sectionTitle}>오답 노트</h2>
      {wrong.length === 0 ? (
        <p className={styles.perfect}>○ 모든 문제를 맞혔어요!</p>
      ) : (
        <div className={styles.review}>
          <Button
            variant="secondary"
            block
            aria-expanded={showReview}
            aria-controls={reviewId}
            onClick={() => setShowReview((v) => !v)}
          >
            {showReview ? '오답 노트 닫기' : `틀린 문제 ${wrong.length}개 다시 보기`}
          </Button>
          {showReview && (
            <ol id={reviewId} className={styles.reviewList}>
              {wrong.map(({ question: q, chosen }) => (
                <li key={q.id} className={styles.reviewItem}>
                  <span className={styles.reviewCategory}>{CATEGORY_LABEL[q.category]}</span>
                  <p className={styles.reviewQuestion}>{q.question}</p>
                  <p className={styles.reviewMine}>
                    <span aria-hidden="true">× </span>내 답: {chosen === null ? '(답하지 않음)' : q.options[chosen]}
                  </p>
                  <p className={styles.reviewAnswer}>
                    <span aria-hidden="true">○ </span>정답: {q.options[q.answerIndex]}
                  </p>
                  <p className={styles.reviewExplanation}>{q.explanation}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <div className={styles.actions}>
        <Button onClick={onPlayAgain}>다시 하기</Button>
        <Button variant="secondary" onClick={onShowLeaderboard}>
          순위표 보기
        </Button>
      </div>
    </Card>
  );
}
