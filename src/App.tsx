import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import styles from './App.module.css';
import rawQuestions from './data/questions.json';
import { durationSec, gameReducer, initialGameState, isLastQuestion } from './lib/game';
import { buildGame } from './lib/quiz';
import { wrongAnswers } from './lib/review';
import { scoreAnswers, type ScoreSummary } from './lib/scoring';
import type { Question, ScoreRecord } from './lib/types';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { QuizScreen } from './screens/QuizScreen';
import { ResultScreen } from './screens/ResultScreen';
import { StartScreen } from './screens/StartScreen';
import { loadLastNickname, localLeaderboardStore, saveLastNickname } from './storage/localStore';

const QUESTIONS = rawQuestions as Question[];
const store = localLeaderboardStore;

interface FinishedResult {
  record: ScoreRecord;
  summary: ScoreSummary;
  rank: number;
  totalRecords: number;
}

export default function App() {
  const [game, dispatch] = useReducer(gameReducer, initialGameState);
  const [nickname, setNickname] = useState(loadLastNickname);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [result, setResult] = useState<FinishedResult | null>(null);
  // 마지막 문제에서 '결과 보기'가 두 번 눌려도 기록이 한 번만 저장되도록 막는다.
  const savedRef = useRef(false);

  const startGame = useCallback((name: string) => {
    saveLastNickname(name);
    setNickname(name);
    setResult(null);
    setShowLeaderboard(false);
    savedRef.current = false;
    dispatch({ type: 'start', nickname: name, questions: buildGame(QUESTIONS), now: Date.now() });
  }, []);

  const handleAnswer = useCallback((choice: number) => dispatch({ type: 'answer', choice }), []);

  const handleNext = useCallback(() => {
    const now = Date.now();
    if (game.phase === 'playing' && isLastQuestion(game) && game.answers[game.index] !== null) {
      if (savedRef.current) return;
      savedRef.current = true;
      const summary = scoreAnswers(
        game.questions.map((p) => p.question),
        game.answers,
      );
      const record: ScoreRecord = {
        id: crypto.randomUUID(),
        nickname: game.nickname,
        score: summary.score,
        correctByCategory: summary.correctByCategory,
        durationSec: durationSec(game.startedAt, now),
        createdAt: new Date(now).toISOString(),
      };
      const { rank, total } = store.save(record);
      setResult({ record, summary, rank, totalRecords: total });
    }
    dispatch({ type: 'next', now });
  }, [game]);

  const goHome = useCallback(() => {
    setShowLeaderboard(false);
    dispatch({ type: 'reset' });
  }, []);

  // F-19: 게임 중 새로고침·닫기 시 확인 창 (이탈한 판은 저장하지 않음)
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

  const leaderboardRecords = useMemo(() => (showLeaderboard ? store.load() : []), [showLeaderboard]);

  let screen;
  if (showLeaderboard) {
    screen = (
      <LeaderboardScreen
        records={leaderboardRecords}
        highlightId={result?.record.id ?? null}
        onHome={goHome}
        onPlayAgain={result ? () => startGame(result.record.nickname) : undefined}
      />
    );
  } else if (game.phase === 'playing') {
    screen = <QuizScreen key={game.startedAt} state={game} onAnswer={handleAnswer} onNext={handleNext} />;
  } else if (game.phase === 'finished' && result) {
    screen = (
      <ResultScreen
        nickname={game.nickname}
        summary={result.summary}
        durationSec={result.record.durationSec}
        rank={result.rank}
        totalRecords={result.totalRecords}
        wrong={wrongAnswers(
          game.questions.map((p) => p.question),
          game.answers,
        )}
        onPlayAgain={() => startGame(game.nickname)}
        onShowLeaderboard={() => setShowLeaderboard(true)}
      />
    );
  } else {
    screen = (
      <StartScreen
        initialNickname={nickname}
        onStart={startGame}
        onShowLeaderboard={() => setShowLeaderboard(true)}
      />
    );
  }

  return <main className={styles.app}>{screen}</main>;
}
