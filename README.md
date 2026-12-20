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
| 4 | Logging, live matchups, weekly lock & scoring, standings | Next |
| 5 | Feed, IR weeks, playoffs, recaps | |

## Stack

- **Vite + React + TypeScript + Tailwind**, a static single-page app with hash routes
- **PWA**: installable to the iPhone home screen (`vite-plugin-pwa`)
- **Supabase**: Postgres + Auth. Every table and function is prefixed `ff_`
  because the project is shared with another app.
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
