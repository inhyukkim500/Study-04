import { Button } from './Button';
import styles from './ErrorNotice.module.css';

interface Props {
  message: string;
  /** 주면 '다시 시도' 버튼을 보여 준다. */
  onRetry?: () => void;
  retrying?: boolean;
  /** 버튼 문구. 기본 '다시 시도' */
  retryLabel?: string;
}

/** 네트워크·서버 오류 안내. 색만으로 구분하지 않도록 아이콘과 문구를 함께 쓴다. */
export function ErrorNotice({ message, onRetry, retrying = false, retryLabel = '다시 시도' }: Props) {
  return (
    <div className={styles.notice} role="alert">
      <p className={styles.message}>
        <span aria-hidden="true">⚠ </span>
        {message}
      </p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} disabled={retrying}>
          {retrying ? '다시 시도하는 중…' : retryLabel}
        </Button>
      )}
    </div>
  );
}
