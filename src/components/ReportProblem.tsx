import { useId, useState, type FormEvent } from 'react';
import { REPORT_COMMENT_MAX, REPORT_REASON_LABEL, REPORT_REASONS, type ReportReason } from '../lib/apiTypes';
import { Button } from './Button';
import styles from './ReportProblem.module.css';

interface Props {
  /** 실패하면 사용자에게 보여 줄 문구를 담은 오류를 던진다. */
  onSubmit: (reason: ReportReason, comment: string) => Promise<void>;
  describeError: (e: unknown) => string;
}

type Status = 'closed' | 'open' | 'sending' | 'sent';

/**
 * 베타 테스트용 '문제 오류 신고'. 피드백(정답·해설)을 본 뒤에만 보인다.
 * data-no-shortcuts: 이 안에서 누른 1~4·Enter는 퀴즈 단축키로 처리하지 않는다.
 */
export function ReportProblem({ onSubmit, describeError }: Props) {
  const [status, setStatus] = useState<Status>('closed');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const baseId = useId();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reason || status === 'sending') return;
    setStatus('sending');
    setError(null);
    try {
      await onSubmit(reason, comment.trim());
      setStatus('sent');
    } catch (err) {
      setError(describeError(err));
      setStatus('open');
    }
  }

  if (status === 'sent') {
    return (
      <p className={styles.sent} role="status">
        <span aria-hidden="true">✓ </span>신고가 접수됐어요. 확인 후 고칠게요.
      </p>
    );
  }

  if (status === 'closed') {
    return (
      <div className={styles.wrap} data-no-shortcuts>
        <button type="button" className={styles.toggle} onClick={() => setStatus('open')}>
          이 문제에 오류가 있나요? 신고하기
        </button>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} data-no-shortcuts aria-label="문제 오류 신고">
      <fieldset className={styles.reasons}>
        <legend className={styles.legend}>어떤 문제가 있나요?</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r} className={styles.reason}>
            <input type="radio" name={`${baseId}-reason`} value={r} checked={reason === r} onChange={() => setReason(r)} />
            {REPORT_REASON_LABEL[r]}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${baseId}-comment`} className={styles.legend}>
        자세한 내용 (선택)
      </label>
      <textarea
        id={`${baseId}-comment`}
        className={styles.comment}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={REPORT_COMMENT_MAX}
        rows={2}
        placeholder="예: 정답은 ○○입니다 (출처: …)"
      />
      {error && (
        <p className={styles.error} role="alert">
          <span aria-hidden="true">⚠ </span>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => setStatus('closed')} disabled={status === 'sending'}>
          취소
        </Button>
        <Button type="submit" disabled={!reason || status === 'sending'}>
          {status === 'sending' ? '보내는 중…' : '신고 보내기'}
        </Button>
      </div>
    </form>
  );
}
