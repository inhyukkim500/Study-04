import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import styles from './App.module.css';
import { api, errorMessage, isRetryable } from './api/client';
import type { FinishSessionResponse, ReportReason } from './lib/apiTypes';
import { gameReducer, initialGameState, isLastQuestion } from './lib/game';
import { wrongAnswersFromResults } from './lib/review';
import { summarizeRecord } from './lib/scoring';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { QuizScreen } from './screens/QuizScreen';
import { ResultScreen } from './screens/ResultScreen';
import { StartScreen, type StartError } from './screens/StartScreen';
import { loadLastNickname, saveLastNickname } from './storage/localStore';

interface QuizError {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
}

export default function App() {
  const [game, dispatch] = useReducer(gameReducer, initialGameState);
  const [nickname, setNickname] = useState(loadLastNickname);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  /** 서버가 저장한 이번 판 기록과 순위 */
  const [result, setResult] = useState<FinishSessionResponse | null>(null);

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<StartError | null>(null);
  const [pending, setPending] = useState(false);
  const [quizError, setQuizError] = useState<QuizError | null>(null);
  // 상태 갱신이 렌더에 반영되기 전에 연타해도 요청이 두 번 나가지 않게 막는다.
  const busyRef = useRef(false);

  const goHome = useCallback(() => {
    setShowLeaderboard(false);
    setQuizError(null);
    dispatch({ type: 'reset' });
  }, []);

  /** replay: 결과·순위표 화면의 '다시 하기'로 시작했는가 (재플레이율 측정) */
  const startGame = useCallback(async (name: string, replay = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    saveLastNickname(name);
    setNickname(name);
    setResult(null);
    setShowLeaderboard(false);
    setStartError(null);
    setQuizError(null);
    setStarting(true);
    dispatch({ type: 'reset' }); // 문제를 받는 동안은 시작 화면에서 기다린다.
    try {
      const session = await api.createSession(name, replay);
      dispatch({
        type: 'start',
        sessionId: session.sessionId,
        nickname: session.nickname,
        questions: session.questions,
      });
    } catch (e) {
      setStartError({ message: errorMessage(e), retryable: isRetryable(e), nickname: name });
    } finally {
      setStarting(false);
      busyRef.current = false;
    }
  }, []);

  /** 서버 요청을 보내고, 실패하면 안내와 함께 다시 시도(또는 처음으로) 버튼을 띄운다. */
  const runQuizRequest = useCallback(
    async (task: () => Promise<void>, retry: () => void) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setPending(true);
      setQuizError(null);
      try {
        await task();
      } catch (e) {
        setQuizError(
          isRetryable(e)
            ? { message: errorMessage(e), onRetry: retry }
            : { message: errorMessage(e), onRetry: goHome, retryLabel: '처음으로' },
        );
      } finally {
        setPending(false);
        busyRef.current = false;
      }
    },
    [goHome],
  );

  const handleAnswer = useCallback(
    (choice: number) => {
      if (game.phase !== 'playing' || game.answers[game.index] !== null) return;
      const { sessionId } = game;
      const questionId = game.questions[game.index].id;
      const submit = (): void => {
        void runQuizRequest(async () => {
          const answer = await api.submitAnswer(sessionId, questionId, choice);
          dispatch({ type: 'answer', result: answer });
        }, submit);
      };
      submit();
    },
    [game, runQuizRequest],
  );

  const handleNext = useCallback(() => {
    if (game.phase !== 'playing' || game.answers[game.index] === null) return;
    if (!isLastQuestion(game)) {
      setQuizError(null);
      dispatch({ type: 'next' });
      return;
    }
    // '결과 보기': 서버가 20문제 채점 결과로 기록을 저장하고 순위를 알려 준다. (F-14)
    const { sessionId } = game;
    const finish = (): void => {
      void runQuizRequest(async () => {
        setResult(await api.finishSession(sessionId));
        dispatch({ type: 'next' });
      }, finish);
    };
    finish();
  }, [game, runQuizRequest]);

  const sessionId = game.phase === 'idle' ? null : game.sessionId;
  const handleReport = useCallback(
    async (questionId: string, reason: ReportReason, comment: string) => {
      if (sessionId) await api.reportQuestion(sessionId, questionId, reason, comment);
    },
    [sessionId],
  );

  // F-19: 게임 중 새로고침·닫기 시 확인 창 (이탈한 판은 서버가 기록하지 않음)
  const playing = game.phase === 'playing';
  useEffect(() => {
    if (!playing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [playing]);

  let screen;
  if (showLeaderboard) {
    screen = (
      <LeaderboardScreen
        load={api.getLeaderboard}
        describeError={errorMessage}
        highlightId={result?.record.id ?? null}
        onHome={goHome}
        onPlayAgain={result ? () => void startGame(result.record.nickname, true) : undefined}
      />
    );
  } else if (game.phase === 'playing') {
    screen = (
      <QuizScreen
        key={game.sessionId}
        state={game}
        onAnswer={handleAnswer}
        onNext={handleNext}
        pending={pending}
        error={quizError}
        onReport={handleReport}
        describeError={errorMessage}
      />
    );
  } else if (game.phase === 'finished' && result) {
    screen = (
      <ResultScreen
        nickname={game.nickname}
        summary={summarizeRecord(result.record, game.questions)}
        durationSec={result.record.durationSec}
        rank={result.rank}
        totalRecords={result.total}
        wrong={wrongAnswersFromResults(game.questions, game.answers)}
        onPlayAgain={() => void startGame(game.nickname, true)}
        onShowLeaderboard={() => setShowLeaderboard(true)}
      />
    );
  } else {
    screen = (
      <StartScreen
        initialNickname={nickname}
        onStart={(name) => void startGame(name)}
        onShowLeaderboard={() => setShowLeaderboard(true)}
        busy={starting}
        error={startError}
      />
    );
  }

  return <main className={styles.app}>{screen}</main>;
}
