# Fantasy Fitness

Fantasy football, but for fitness. A league of 4–12 friends each set season
goals, the app breaks them into weekly targets, and every week you go
head-to-head against someone in the league.

See **[SPEC.md](SPEC.md)** for the full product design.

## Status

| Phase | What | State |
|---|---|---|
| 1 | App shell, PWA, sign-in, create/join leagues by invite link | ✅ Done |
| 2 | Core engine: 57 goal templates, weekly breakdown, difficulty, scoring, schedule, standings | ✅ Done |
| 3 | Season setup, Goal Draft (approve/challenge, commissioner tools), start season + schedule | ✅ Done (44 engine tests) |
| 4 | Logging, live matchups, weekly lock & scoring, standings, activity | ✅ Done (56 tests) |
| 5 | Feed (posts, comments, reactions), flags & voids, IR weeks, playoffs, season recap | ✅ Done (64 tests) |
| 6 | Later: web push, photos, Expo app, Apple Health / Strava | |

## Stack

- **Vite + React + TypeScript + Tailwind**, a static single-page app with hash routes
- **PWA**: installable to the iPhone home screen (`vite-plugin-pwa`)
- **Supabase**: Postgres + Auth. Every table and function is prefixed `ff_`
  because the project is shared with another app.
- **Supabase Edge Function `ff-score`**: finalizes locked weeks (see below)
- **GitHub Pages**: deployed by `.github/workflows/deploy.yml` on push to `main`

`src/core/` is pure TypeScript (no React/DOM/Supabase) so the future Expo app can
reuse the game logic unchanged.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/fantasy-fitness/
npm test           # core engine unit tests
npm run build      # typecheck + production build into dist/
```

The Supabase URL and publishable key are in `src/lib/supabase.ts`. They're
designed to be public; row-level security protects the data. Override them with
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` if needed.

## Database

Migrations live in `supabase/migrations/` and have been applied to the project.
Apply new ones with the Supabase CLI or dashboard SQL editor.

## One-time setup

1. **Supabase → Authentication → Sign In / Providers → Email:** turn **off**
   "Confirm email". Friends can then sign up without receiving an email
   (Supabase's built-in mailer only sends to project team members).
2. **GitHub Pages:** repo **Settings → Pages → Source: GitHub Actions**. On the
   free GitHub plan the repo must be public for Pages to work.
3. Merge to `main`. The app deploys to
   `https://nik-sloop.github.io/fantasy-fitness/`.

## Weekly scoring

Live scores are computed in the app from the logs, with the same `src/core`
code the server uses. A week locks at **Monday 12:00 league time**; after that
the database refuses new or changed logs for it.

Final results are written by the `ff-score` Edge Function. There's no cron: the
first person to open the league after a week locks triggers it (any member can,
and it's idempotent). The function writes `ff_weekly_scores` and
`ff_game_results`, which drive the standings. It skips IR weeks and voided logs.
After the last regular-season week it seeds the playoffs from the standings,
schedules each round as the previous one finishes, and marks the season
complete with its champion.

To change the function:

```bash
npm run build:functions   # bundles handler.ts + src/core into supabase/functions/ff-score/index.js
```

Commit and push, then redeploy `ff-score` with a one-line `index.ts` that imports
the bundle's raw GitHub URL **pinned to that commit SHA** (`verify_jwt` on).

