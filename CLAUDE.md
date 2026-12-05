# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

The product spec (in Korean) is `상식 퀴즈 게임 PRD.md` at the repo root. Treat it as the source of truth, and cite its IDs (`US-n`, `F-n`) when you implement or discuss features. Milestones 2 (MVP) and 3 (server) are implemented: a Vite + React + TypeScript client styled with CSS Modules, plus an Express + TypeScript + SQLite (better-sqlite3) API in `server/` that scores answers and stores the global leaderboard.

## Commands

- `npm run setup`: install dependencies for both the client and `server/` (they are separate npm packages)
- `npm run dev:all`: start the client (5173) and the API (3001) together. Vite proxies `/api` to the API. `npm run dev` starts the client alone, but then every API call fails.
- `npm run beta`: LAN beta mode (milestone 4). It builds the client, then serves the client and API together on port 3001 for devices on the same Wi-Fi, using `server/data/beta.db`. `npm run beta:report` writes `beta-report.md` (gitignored because it holds tester data). The procedure is in `docs/beta-test.md`.
- `npm run test:all`: client unit tests, server integration tests (supertest) and server type check
- `npm run test:server`, or inside `server/`: `npx vitest run -t "순위표"`
- `npm test`: run all Vitest unit tests once (`npm run test:watch` for watch mode)
- `npx vitest run src/lib/leaderboard.test.ts`: run one test file. Add `-t "동점"` to filter tests by name.
- `npm run build`: type-check with `tsc` (no emit), then build with Vite into `dist/`

## Code layout

The server reuses `src/lib/` by relative import (`../../src/lib/...`), so code there must stay free of React, the DOM and Vite-only features.

- `src/lib/`: all game logic as pure functions, kept free of React and the DOM. This is the only place tests live (`*.test.ts`, the only pattern Vitest includes).
  - Anything random takes an injectable `Rng` (`() => number`). Tests use `seededRng` from `testUtils.ts`.
  - `apiTypes.ts`: request/response types shared by client and server. `PublicQuestion` never has `answerIndex` or `explanation`.
  - `quiz.ts` (used by the server) picks the 20 questions and builds a per-question `optionOrder` permutation. The server sends options already shuffled, so on the wire `choice` and `answerIndex` are **display** positions. The server maps them back through `optionOrder`.
  - `game.ts` is a `useReducer` state machine with phases `idle` → `playing` → `finished`. `answers[i]` holds the server's `AnswerResult`. "Feedback" is not a separate phase: it is `playing` with `answers[index] !== null`. The reducer ignores repeat answers, results for other questions, and any `next` before an answer.
  - `scoring.ts`, `review.ts` (wrong-answer list for F-15), `leaderboard.ts` (tie-break sort, top 100, `filterByPeriod` for F-18, where "this week" starts Monday 00:00 local time) and `nickname.ts` (validation) are independent of each other.
  - The rank on the result screen is always the all-time rank.
- `src/api/client.ts`: `fetch` wrapper for `/api`. It throws `ApiError`. `retryable` (network, 429, 5xx) decides whether a screen shows "다시 시도". A 409 `already_answered` carries the original result, so the client recovers when only the response was lost.
- `src/storage/localStore.ts`: the last-used nickname (F-3). Its localStorage leaderboard is from milestone 2 and is no longer used.
- `src/App.tsx`: chooses which screen to show and makes every API call (create session, answer, finish). A ref blocks double submits.
- `server/src/`: `app.ts` (Express routes, `createApp` with injectable `now`/`rng` for tests), `store.ts` (all SQL), `db.ts` (schema), `content.ts` (questions and banned-word loading), `index.ts` (env: `PORT`, `DB_PATH`, `QUESTIONS_PATH`, `BANNED_WORDS_PATH`). Tests are in `server/test/` and use an in-memory DB.
  - The duration runs from session creation to the 20th answer, in server time. `finish` is idempotent: one record per session.
  - Leaderboard order in SQL is `score DESC, duration_sec ASC, created_at ASC, rowid ASC`. Keep it in sync with `compareRecords`. "This week" uses the server's local time.
  - Rate limit: at most 10 sessions per IP per rolling minute (counted from the `sessions` table). `trust proxy` is `loopback`, so the Vite proxy's `X-Forwarded-For` is trusted.
  - Beta (milestone 4): `POST /api/sessions/:id/reports` takes problem reports, only after that question is answered and once per question per session. `sessions.is_replay` marks games started from "다시 하기", for the replay rate. `db.ts` `migrate()` adds new columns to existing DB files. `betaReport.ts` builds the report: PRD metrics, plus per-question accuracy flags with thresholds in `THRESHOLDS`.
- `server/data/banned-words.txt`: nickname blocklist, one word per line, substring match, case-insensitive. Restart the server to apply changes.
- `src/screens/`: one component and one `.module.css` per screen. `QuizScreen` also renders the feedback and handles keyboard input (1–4, Enter).
- `src/data/questions.json`: the 120-question pool. The server loads it at startup. The client must **not** import it, or the answers end up in the bundle. `src/lib/questions.test.ts` checks its shape (30 per category, unique IDs, 4 distinct options, valid `answerIndex`, `difficulty` present), so new questions must pass it.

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
- **Milestone order:** milestone 3 is done. The milestone 4 tooling (LAN beta mode, problem reports, beta report) is in place. Next: real testers play, then questions are adjusted from `beta-report.md`.

## Non-functional requirements that affect implementation

- Must render correctly from a 360px-wide screen up. Body text is at least 16px.
- Keyboard play: keys 1–4 pick an option, and Enter advances.
- First load within 2s. Feedback within 0.3s of picking an answer.
- Leaderboard protection: nickname profanity filter and a limit on rapid repeat submissions from the same device.

## Open questions (do not decide silently)

The PRD leaves these undecided: per-question time limits or speed bonuses, category-ordered vs. fully mixed questions, a fixed difficulty mix, and sharing results. (The user chose a server leaderboard in milestone 3.) Ask the user before implementing anything that depends on one of them.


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


