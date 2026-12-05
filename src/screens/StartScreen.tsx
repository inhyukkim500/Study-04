import { useId, useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ErrorNotice } from '../components/ErrorNotice';
import { NICKNAME_MAX, NICKNAME_MIN, validateNickname } from '../lib/nickname';
import styles from './StartScreen.module.css';

export interface StartError {
  message: string;
  /** 같은 닉네임으로 다시 시도하면 될 수도 있는 오류(네트워크 등)인가 */
  retryable: boolean;
  /** 오류가 난 닉네임. 입력을 바꾸면 안내를 숨긴다. */
  nickname: string;
}

interface Props {
  initialNickname: string;
  onStart: (nickname: string) => void;
  onShowLeaderboard: () => void;
  /** 서버에서 문제를 받아 오는 중 */
  busy?: boolean;
  error?: StartError | null;
}

export function StartScreen({ initialNickname, onStart, onShowLeaderboard, busy = false, error = null }: Props) {
  const [input, setInput] = useState(initialNickname);
  const result = validateNickname(input);
  const visibleError = error && error.nickname === input.trim() ? error : null;
  const messageId = useId();
  const inputId = useId();
  const isEmpty = input.trim() === '';

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (result.valid && !busy) onStart(result.value);
  }

  return (
    <Card>
      <h1 className={styles.title}>상식 퀴즈</h1>
      <p className={styles.subtitle}>한국사 · 과학 · 지리 · 일반상식</p>

      <ul className={styles.rules} aria-label="게임 규칙">
        <li>4지선다 객관식 20문제 (카테고리별 5문제)</li>
        <li>한 문제에 5점, 100점 만점</li>
        <li>보기를 누르면 바로 확정되고, 정답과 해설을 보여 줘요</li>
        <li>키보드 1~4로 답하고 Enter로 다음 문제</li>
      </ul>

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <label htmlFor={inputId} className={styles.label}>
          닉네임
        </label>
        <input
          id={inputId}
          className={styles.input}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`${NICKNAME_MIN}~${NICKNAME_MAX}자, 한글·영문·숫자`}
          maxLength={20}
          autoComplete="nickname"
          autoFocus
          aria-invalid={!result.valid && !isEmpty}
          aria-describedby={messageId}
        />
        <p id={messageId} className={isEmpty ? styles.hint : styles.error} aria-live="polite">
          {result.valid ? '' : result.message}
        </p>

        {visibleError && (
          <ErrorNotice
            message={visibleError.message}
            onRetry={visibleError.retryable ? () => onStart(visibleError.nickname) : undefined}
            retrying={busy}
          />
        )}

        <div className={styles.actions}>
          <Button type="submit" block disabled={!result.valid || busy}>
            {busy ? '문제를 받아 오는 중…' : '시작하기'}
          </Button>
          <Button variant="secondary" block onClick={onShowLeaderboard}>
            순위표 보기
          </Button>
        </div>
      </form>
    </Card>
  );
}
