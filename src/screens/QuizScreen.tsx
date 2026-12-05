import { useEffect, useRef } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorNotice } from '../components/ErrorNotice';
import { ReportProblem } from '../components/ReportProblem';
import type { ReportReason } from '../lib/apiTypes';
import { currentScore, type GameState } from '../lib/game';
import { CATEGORY_LABEL } from '../lib/types';
import styles from './QuizScreen.module.css';

type Playing = Extract<GameState, { phase: 'playing' }>;

interface Props {
  state: Playing;
  /** 화면 순서 기준 인덱스 (서버가 이미 섞어서 내려 준 순서) */
  onAnswer: (choice: number) => void;
  onNext: () => void;
  /** 답 채점 또는 결과 저장을 서버에 요청하는 중 */
  pending?: boolean;
  /** 서버 요청이 실패했을 때의 안내와 다시 시도 */
  error?: { message: string; onRetry?: () => void; retryLabel?: string } | null;
  /** 베타 테스트: 지금 문제의 오류 신고. 주지 않으면 신고 버튼을 숨긴다. */
  onReport?: (questionId: string, reason: ReportReason, comment: string) => Promise<void>;
  describeError?: (e: unknown) => string;
}

export function QuizScreen({
  state,
  onAnswer,
  onNext,
  pending = false,
  error = null,
  onReport,
  describeError = String,
}: Props) {
  const { questions, index, answers } = state;
  const q = questions[index];
  const result = answers[index];
  const answered = result !== null;
  const correct = result?.correct ?? false;
  const isLast = index === questions.length - 1;
  const total = questions.length;
  const score = currentScore(answers);
  const progress = ((index + (answered ? 1 : 0)) / total) * 100;

  const nextRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);

  // 답하면 '다음' 버튼으로, 새 문제가 나오면 문제 본문으로 포커스를 옮긴다.
  useEffect(() => {
    if (answered) nextRef.current?.focus();
  }, [answered]);
  useEffect(() => {
    questionRef.current?.focus();
  }, [index]);

  // 키보드: 1~4로 답, Enter로 다음 (접근성 요구사항)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (pending) return;
      // 입력란·신고 양식 안에서 친 글자와 Enter는 단축키로 쓰지 않는다.
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [data-no-shortcuts]')) return;
      if (!answered && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        onAnswer(Number(e.key) - 1);
      } else if (answered && e.key === 'Enter') {
        // 포커스된 버튼의 기본 클릭과 겹쳐 두 번 넘어가지 않도록 막는다.
        e.preventDefault();
        onNext();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answered, pending, onAnswer, onNext]);

  const correctText = result ? q.options[result.answerIndex] : '';

  return (
    <Card>
      <header className={styles.header}>
        <div className={styles.meta}>
          <span className={styles.category}>{CATEGORY_LABEL[q.category]}</span>
          <span className={styles.progressText} aria-label={`${total}문제 중 ${index + 1}번째`}>
            {index + 1} / {total}
          </span>
          <span className={styles.score}>{score}점</span>
        </div>
        <div
          className={styles.bar}
          role="progressbar"
          aria-label="진행도"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={index + (answered ? 1 : 0)}
        >
          <div className={styles.barFill} style={{ width: `${progress}%` }} />
        </div>
      </header>

      <h2 className={styles.question} ref={questionRef} tabIndex={-1}>
        {q.question}
      </h2>

      <ol className={styles.options}>
        {q.options.map((text, i) => {
          const isAnswer = result?.answerIndex === i;
          const isChosen = result?.choice === i;
          const stateClass = answered && isAnswer ? styles.correct : answered && isChosen ? styles.wrong : '';
          const mark = answered && isAnswer ? '○' : answered && isChosen ? '×' : null;
          const srLabel = answered && isAnswer ? ' (정답)' : answered && isChosen ? ' (내가 고른 오답)' : '';
          return (
            <li key={i}>
              <button
                type="button"
                className={`${styles.option} ${stateClass}`}
                disabled={answered || pending}
                onClick={() => onAnswer(i)}
                aria-label={`${i + 1}번. ${text}${srLabel}`}
              >
                <span className={styles.key} aria-hidden="true">
                  {i + 1}
                </span>
                <span className={styles.text}>{text}</span>
                {mark && (
                  <span className={styles.mark} aria-hidden="true">
                    {mark}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite">
        {answered && (
          <div className={`${styles.feedback} ${correct ? styles.feedbackCorrect : styles.feedbackWrong}`}>
            <p className={styles.verdict}>
              {correct ? '○ 정답!' : `× 오답입니다. 정답은 '${correctText}'`}
            </p>
            <p className={styles.explanation}>{result.explanation}</p>
          </div>
        )}
      </div>

      {answered && onReport && (
        <ReportProblem
          key={q.id}
          onSubmit={(reason, comment) => onReport(q.id, reason, comment)}
          describeError={describeError}
        />
      )}

      {error && (
        <ErrorNotice
          message={error.message}
          onRetry={error.onRetry}
          retryLabel={error.retryLabel}
          retrying={pending}
        />
      )}

      {answered && (
        <Button ref={nextRef} block className={styles.next} onClick={onNext} disabled={pending}>
          {isLast ? (pending ? '결과 저장 중…' : '결과 보기') : '다음'}
        </Button>
      )}
    </Card>
  );
}
