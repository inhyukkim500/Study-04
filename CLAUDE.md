# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

The product spec (in Korean) is `상식 퀴즈 게임 PRD.md` at the repo root. Treat it as the source of truth, and cite its IDs (`US-n`, `F-n`) when you implement or discuss features. Milestone 2 (MVP) is implemented: a client-only Vite + React + TypeScript app styled with CSS Modules, with the leaderboard in localStorage and no server yet.

## Commands

- `npm run dev`: dev server at http://localhost:5173
- `npm test`: run all Vitest unit tests once (`npm run test:watch` for watch mode)
- `npx vitest run src/lib/leaderboard.test.ts`: run one test file. Add `-t "동점"` to filter tests by name.
- `npm run build`: type-check with `tsc` (no emit), then build with Vite into `dist/`

## Code layout

- `src/lib/`: all game logic as pure functions, kept free of React and the DOM. This is the only place tests live (`*.test.ts`, the only pattern Vitest includes).
  - Anything random takes an injectable `Rng` (`() => number`). Tests use `seededRng` from `testUtils.ts`.
  - `quiz.ts` picks the 20 questions and builds a per-question `optionOrder` permutation for shuffled options. Answers are always stored and scored by the **original** option index, never by the display position.
  - `game.ts` is a `useReducer` state machine with phases `idle` → `playing` → `finished`. "Feedback" is not a separate phase: it is `playing` with `answers[index] !== null`. The reducer ignores repeat answers and any `next` before an answer. Time (`now`) is passed in so the reducer stays pure.
  - `scoring.ts`, `review.ts` (wrong-answer list for F-15), `leaderboard.ts` (tie-break sort, top 100, `filterByPeriod` for F-18, where "this week" starts Monday 00:00 local time) and `nickname.ts` (validation) are independent of each other.
  - `LeaderboardScreen` receives every stored record and applies the period filter and top-100 cut itself. The rank on the result screen is always the all-time rank.
- `src/storage/localStore.ts`: the `LeaderboardStore` interface and its localStorage implementation, plus the last-used nickname (F-3). Swap this file out for the server API in milestone 3.
- `src/App.tsx`: chooses which screen to show, and is the only place a `ScoreRecord` is created and saved (on "결과 보기", guarded by a ref so it is saved only once).
- `src/screens/`: one component and one `.module.css` per screen. `QuizScreen` also renders the feedback and handles keyboard input (1–4, Enter).
- `src/data/questions.json`: the 120-question pool. `src/lib/questions.test.ts` checks its shape (30 per category, unique IDs, 4 distinct options, valid `answerIndex`, `difficulty` present), so new questions must pass it.

## Product summary (from the PRD)

- One game is 20 four-option multiple-choice questions: 5 each from four categories, `history` (한국사), `science` (과학), `geography` (지리) and `general` (일반상식). Each correct answer is worth 5 points, for 100 total. Wrong answers lose no points.
- Questions come in category order (history → science → geography → general). Within a category they are random with no duplicates. Option order is reshuffled every time a question is shown.
- The player's first click on an option is final. Other options are disabled, and repeat clicks are ignored. Feedback appears immediately: green or red, plus ○/× icons and text (never color alone), the correct option highlighted, and a 1–2 sentence explanation. Then a "다음" button appears, which becomes "결과 보기" after question 20.
- There are five screens: Start → Quiz → Feedback (repeated 20 times) → Result → Leaderboard. "다시 하기" starts a new question set with the same nickname.
- Nicknames are 2–10 characters, Korean, English letters or digits only. The start button stays disabled until the nickname is valid. No accounts or login.
- Leaderboard ranking: higher score first, then shorter `durationSec`, then earlier `createdAt`. Unfinished games are never recorded. It shows the top 100, with the player's latest record highlighted.

## Architectural constraints to preserve

- **Score on the server.** The client sends only question IDs and chosen answers. The server checks them against the answers and computes and stores the score. Never send `answerIndex` to the client before that question's answer has been submitted. This shapes the API: fetching questions and checking answers must be separate calls.
- **Questions are data, not code.** Store questions in a JSON file or a DB table that follows the `Question` model (`id` like `hist-001`, `category`, `question`, `options[4]`, `answerIndex`, `explanation`, optional `difficulty`). Adding a question must not require a code change. The target pool is at least 30 per category.
- **Data models:** `Question`, `GameSession` (kept on the client during play) and `ScoreRecord` (holds `correctByCategory` and `durationSec`). Field definitions are in the PRD's "데이터 모델" section.
- **Milestone order:** the MVP uses a local leaderboard, and server scoring with a global leaderboard API comes in milestone 3. Design the leaderboard behind an interface so the storage can be swapped.

## Non-functional requirements that affect implementation

- Must render correctly from a 360px-wide screen up. Body text is at least 16px.
- Keyboard play: keys 1–4 pick an option, and Enter advances.
- First load within 2s. Feedback within 0.3s of picking an answer.
- Leaderboard protection: nickname profanity filter and a limit on rapid repeat submissions from the same device.

## Open questions (do not decide silently)

The PRD leaves these undecided: per-question time limits or speed bonuses, category-ordered vs. fully mixed questions, local vs. server leaderboard at launch, a fixed difficulty mix, and sharing results. Ask the user before implementing anything that depends on one of them.


퀴즈 문제 교차 검증 가이드라인

모든 문제 작성시 확인 사항
1. 정답이 하나뿐인가?
   -다른 해석 가능 시 조건 명시(예: 면적 기준, 2026년 기준)
2. 최상급 표현에 기준이 있는가?
  - '가장 큰','최초의' 등 표현에 측정 기준 명시
3. 시간과 범위가 명확한가?
  - 변할 수 있는 정보는 시점 명시
  - 지리적, 분류적 범위 한정
4. 교차 검증했는가?
  - 의심스러운 정보는 2개 이상 출처 확인
  - 논란 있는 내용은 주류 학설 기준


