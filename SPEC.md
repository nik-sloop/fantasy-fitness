# Fantasy Fitness — Product Spec (v1: Friends PWA)

Fantasy football, but for fitness. A league of 4–12 friends each set season goals.
The app turns those into weekly targets. Every week you're matched head-to-head
against another member, and you score points based on how much of your weekly
targets you hit.

**v1 scope:** a mobile-first web app (PWA) shared by link and added to the iPhone
home screen. It's for one friend group, not a public product. We convert to Expo /
React Native later, so business logic must stay platform-agnostic.

---

## 1. Decisions so far

| Topic | Decision |
|---|---|
| Platform | Mobile web app (PWA), installable to home screen. Expo later. |
| Audience | Friends only. Invite link, no public signup or discovery. |
| Anti-sandbagging | League approval **and** difficulty multipliers |
| Goals | Template-based, with a large catalog (§4) |
| Outcome goals | Allowed. Weight loss capped at **1 lb/week**. |
| Tracking | Manual logging (honor system plus visibility and flagging) |

---

## 2. Season lifecycle

```
Setup ──► Goal Draft ──► Regular Season ──► Playoffs ──► Complete
          (approval)     (weekly matchups)   (top 4)
```

1. **Setup:** The commissioner creates the league and season: start date, length,
   playoff size, and options. Friends join via the invite link.
2. **Goal Draft (about 1 week before start):** Each member picks 3–5 goals from
   templates, enters a baseline and a target, and submits them. The league
   reviews them (§5). The season can't start until every member's goals are
   approved.
3. **Regular season:** 4–12 weeks (default 10). With playoffs the shortest season is 6 weeks: 4 regular + 2 playoff. One matchup per week.
4. **Playoffs:** Top 4 by record (configurable: 0, 4 or 6), single elimination
   over 2 weeks (3 for 6 teams: seeds 1–2 get a bye, then the bracket re-seeds).
   No median game; the better seed is home and wins a tie. Non-playoff members keep logging and scoring for a
   "consolation" ladder so they stay engaged.
5. **Complete:** Champion crowned, season recap, trophies.

### Week boundaries
- Weeks run **Monday 00:00 → Sunday 23:59** in the league's timezone.
- **Grace period:** Logs for the previous week can be added or edited until
  **Monday 12:00**. Then the week **locks** and becomes final.

### League settings (commissioner)
- Season length (4–12 regular-season weeks), playoff size (0/4/6)
- **Vs. median game** (default ON): Each week you also play the league median, so
  there are 2 results per week. This reduces schedule luck. With an odd member
  count, the person without an opponent just plays the median.
- **IR weeks** (default 1 per member per season): Declare one *before* the week
  starts, for illness, injury or travel. The week counts as neither a win nor a
  loss. Your opponent plays the median that week instead.
- Max goals per member (default 5, min 3)

---

## 3. Scoring

### 3.1 Goal score (per goal, per week)
```
pct        = completion % for the week (see goal types below)
pct        = 0 if pct < 25             // floor: no points for barely showing up
pct        = min(pct, 120)             // cap: overachieving helps, but only a little
goal_score = pct × difficulty_multiplier
```

### 3.2 Weekly score
```
weekly_score = average(goal_score for each active goal)      // range 0 – 180
```
Averaging (not summing) means 3 goals vs 5 goals is fair. Each goal has equal
weight in v1.

### 3.3 Matchup
- Higher weekly score wins. Scores equal to one decimal place are a tie.
- Record: W-L-T. If vs. median is on, each week adds two results.
- **Standings tiebreakers:** (1) win %, (2) total points scored, (3) head-to-head.

### 3.4 Example
| Goal | Target | Actual | pct | Mult | Score |
|---|---|---|---|---|---|
| Workouts | 4 | 3 | 75 | 1.15 | 86.3 |
| Run miles | 20 | 23 | 115 | 1.30 | 149.5 |
| Sleep 7h+ nights | 5 | 5 | 100 | 1.00 | 100.0 |
| **Weekly score** | | | | | **111.9** |

### 3.5 Schedule
- Round-robin (circle method), generated when the season starts. It repeats if
  the season has more weeks than opponents. A random seed prevents everyone
  facing the same order.

---

## 4. Goals

### 4.1 Goal types

Every template has one of these **types**, which determine logging, weekly
breakdown and scoring:

| Type | Example | Logging | Weekly target | Weekly pct |
|---|---|---|---|---|
| **Frequency** | Work out 4×/week | Check-in (optional detail) | Same every week | count ÷ target |
| **Habit** | 7+ hrs sleep, 5 nights/week | Daily value or yes/no; a day "hits" if it meets the threshold | Same every week | hit days ÷ target days |
| **Cumulative** | 150 miles this season | Numeric amount | Steady or ramp (§4.3) | amount ÷ week target |
| **Reduce** | ≤ 7 drinks/week | Numeric amount | Same every week | see §4.4 |
| **Progressive** | Bench 155 → 185 lbs | Record a test or attempt | Linear steps from baseline to target | see §4.4 |
| **Outcome** | Lose 10 lbs | Weigh-ins (≥ 3/week required) | Planned weekly change | see §4.4 |

**Limits:** max **1 outcome goal** per member. That outcome goal must be paired
with at least 2 behavior goals (frequency, habit or cumulative), so the score is
mostly about actions you control.

### 4.2 Template catalog (v1 launch set)

Templates live in code as typed config (not in the DB), so adding one is a small
code change. Each template defines: id, name, category, type, unit, direction
(up/down), allowed target range, a baseline prompt, and a stretch floor (§5.2).

**Cardio**
| Template | Type | Unit |
|---|---|---|
| Run distance | Cumulative | miles |
| Bike distance | Cumulative | miles |
| Swim distance | Cumulative | yards |
| Row distance | Cumulative | meters |
| Walk / hike distance | Cumulative | miles |
| Cardio minutes | Cumulative | minutes |
| Runs per week | Frequency | runs |
| Zone 2 minutes | Cumulative | minutes |
| 5K time | Progressive | mm:ss (down) |
| Mile time | Progressive | mm:ss (down) |

**Strength**
| Template | Type | Unit |
|---|---|---|
| Strength sessions | Frequency | sessions |
| Bench press 1RM / 5RM | Progressive | lbs |
| Squat 1RM / 5RM | Progressive | lbs |
| Deadlift 1RM / 5RM | Progressive | lbs |
| Overhead press | Progressive | lbs |
| Max pull-ups | Progressive | reps |
| Max push-ups | Progressive | reps |
| Total push-ups | Cumulative | reps |
| Plank hold | Progressive | seconds |

**General activity**
| Template | Type | Unit |
|---|---|---|
| Workouts per week (any) | Frequency | workouts |
| Daily steps | Habit | days ≥ N steps |
| Active minutes | Cumulative | minutes |
| Classes attended (yoga, spin, etc.) | Frequency | classes |
| Sport sessions (pickleball, hoops…) | Frequency | sessions |

**Mobility & recovery**
| Template | Type | Unit |
|---|---|---|
| Stretching / mobility | Habit | days ≥ N min |
| Yoga sessions | Frequency | sessions |
| Rest days taken | Frequency | days |
| Cold plunge / sauna | Frequency | sessions |

**Nutrition**
| Template | Type | Unit |
|---|---|---|
| Hit protein target | Habit | days ≥ N g |
| Log all food | Habit | days |
| Stay under calorie target | Habit | days |
| Water intake | Habit | days ≥ N oz |
| Fruit & veg servings | Habit | days ≥ N |
| Home-cooked meals | Frequency | meals |
| No added sugar | Habit | days |

**Sleep**
| Template | Type | Unit |
|---|---|---|
| Sleep duration | Habit | nights ≥ N hrs |
| Consistent bedtime | Habit | nights in bed by HH:MM |
| No screens before bed | Habit | nights |

**Mind**
| Template | Type | Unit |
|---|---|---|
| Meditation | Habit | days ≥ N min |
| Journaling | Habit | days |
| Time outdoors | Cumulative | minutes |

**Reduce / quit**
| Template | Type | Unit |
|---|---|---|
| Alcoholic drinks | Reduce | drinks/week |
| Screen time | Reduce | hrs/day avg |
| Fast food / takeout meals | Reduce | meals/week |
| Sugary drinks | Reduce | drinks/week |
| Nicotine-free days | Habit | days |

**Body / outcome** (max 1 per member)
| Template | Type | Unit | Cap |
|---|---|---|---|
| Lose weight | Outcome | lbs | **≤ 1.0 lb/week** |
| Gain weight (lean bulk) | Outcome | lbs | ≤ 0.5 lb/week |
| Reduce waist measurement | Outcome | inches | ≤ 0.25 in/week |
| Body fat % | Outcome | % | ≤ 0.5 %/week |

57 templates at launch (`src/core/templates.ts`). A **"Custom (frequency)"** template can be a later
addition, for "do X, N times/week" goals that need league approval.

### 4.3 Weekly breakdown

- **Frequency / Habit / Reduce:** The target is already weekly, so it's the same
  every week.
- **Cumulative:** The member enters a **season total** (or a weekly average) and a
  baseline weekly amount, then picks a plan:
  - **Steady:** `week_target = season_total / n_weeks`
  - **Ramp (default when target avg > 1.2 × baseline):** Linear build-up.
    Week 1 starts halfway between baseline and the average, and the total
    still sums to the season goal:
    ```
    avg = season_total / n
    w1  = (baseline + avg) / 2
    wN  = 2·avg − w1
    w_k = w1 + (wN − w1)·(k−1)/(n−1)
    ```
    Example: baseline 8 mi/wk, 150 mi over 10 wks → 11.5, 12.3, … 18.5.
- **Progressive:** Linear steps from baseline to target across the season.
  Week k target = `baseline + (target − baseline)·k/n`.
- **Outcome:** Planned rate = `(target − start) / n`, validated against the cap.
  Weight loss of 10 lbs over 10 weeks = 1.0 lb/week ✅. 12 lbs over 10 weeks ✗
  (rejected at goal entry).
- **Playoff weeks** reuse the final regular-season week's targets.
- **No carry-over:** Missing a week never adds to future weeks' targets.

### 4.4 Scoring details for non-trivial types

- **Reduce:** `pct = 100` if at or under target. Otherwise
  `pct = max(0, 100 − 100·(actual − target)/(baseline − target))`, so being at
  your old baseline scores 0.
- **Progressive:** You must log at least one test in the week.
  `pct = (best − baseline) / (week_target − baseline) × 100`, which credits
  progress made from where you started. For "down" units (run times) the
  direction is inverted.
- **Outcome (weight):** Uses the **7-day average** of weigh-ins, not a single
  reading, to smooth out water-weight noise.
  `pct = (prev_week_avg − this_week_avg) / planned_weekly_change × 100`.
  Gaining = 0. Fewer than 3 weigh-ins that week = 0.
  The universal 120% cap means losing faster than planned earns **almost
  nothing extra**, so there is no incentive to crash diet.
  Week 1 compares against the baseline weigh-in average from Draft week.

---

## 5. Anti-sandbagging

### 5.1 League approval (Goal Draft)

- Each goal shows its **baseline, target, weekly breakdown and difficulty tier**
  to the whole league.
- Every other member can **👍 Approve** or **🚩 Challenge** (with a comment, e.g.
  "you already run 20 mi/wk, that's not a stretch").
- A goal is **approved** when a majority of other members approve and no open
  challenges remain, **or** the commissioner approves it directly.
- A challenge returns the goal to the owner to **revise** (or reply). The
  commissioner can dismiss a challenge.
- **Auto-approve** at the draft deadline if there are no open challenges.
- **Editing a goal** during the draft clears its reviews, commissioner approval
  and tier override, so the league re-reviews the new version.
- **Commissioner's own goals** need approval from the other members like anyone
  else's (the commissioner can't approve their own).
- **Starting the season** requires ≥ 4 members, each with a valid 3–max goal set,
  every goal approved. Goals and the roster then lock: no joining, leaving or
  removing members until the season ends.
- **Mid-season:** One goal change per member per season, which goes through the
  same approval flow and applies from the next week. *(Later phase.)*

### 5.2 Difficulty multipliers

Computed automatically from baseline vs. target, shown during goal setup and
during review:

```
stretch = (target − baseline) / max(baseline, template.stretch_floor)
          // Reduce goals: (baseline − target) / baseline
          // Cumulative: uses average weekly target vs baseline weekly
```
`stretch_floor` stops a baseline of 0 from producing infinite stretch (e.g. floor
of 2 for "workouts/week").

| Tier | Stretch | Multiplier | Max pts/week (120% × mult) |
|---|---|---|---|
| Maintain | < 10% | 1.00× | 120 |
| Push | 10–35% | 1.15× | 138 |
| Stretch | 35–75% | 1.30× | 156 |
| Beast | ≥ 75% | 1.50× | 180 |

The app shows this ladder on the goal form, the review screen and each goal
card, so it's clear that harder goals can earn more.

**Outcome goals use rate-based tiers, capped at 1.30×**, so choosing the fastest
allowed weight loss is never the optimal strategy:

| Weight-loss rate | Multiplier |
|---|---|
| ≤ 0.25 lb/wk | 1.00× |
| 0.26–0.5 lb/wk | 1.15× |
| 0.51–1.0 lb/wk | 1.30× |

Reviewers can see the tier. Part of approval is judging whether the **baseline is
honest**, since the multiplier depends on it.

**Tier voting.** Each approval carries a tier vote (it defaults to the calculated
tier). The goal plays at the **median vote**; with an even number of votes, the
middle tier nearer the calculated one wins (the lower if equally near). Until
someone approves, the calculated tier applies. Body-measurement goals stay capped
at Stretch. The commissioner can set any allowed tier, up or down, which beats
the vote. Editing a goal clears its reviews, votes and override.

Tiers and weekly targets are **always computed from the goal's baseline/target
by the TypeScript core**, never stored, so they can't drift. Only the votes
(`ff_goal_reviews.tier_vote`) and the commissioner's `tier_override` are stored.

### 5.3 Logging integrity (honor system plus visibility)
- All logs are visible to the league (e.g. "Alex logged 5.2 mi run").
- Optional photo attachment on any log.
- 👀 **Flag** someone else's log (with an optional reason). The commissioner can
  void a flagged log, or restore it, before the week locks. Voided logs don't count.
- Edits after the fact are timestamped and visible.

---

## 6. Screens (mobile-first)

1. **Join / Sign in:** Email + password (see §7 for why not magic links or codes).
2. **Home / This Week:** Live matchup scoreboard (you vs. opponent, per-goal
   progress bars, days left), vs-median result, big **+ Log** button.
3. **Quick Log:** Pick a goal, enter a value (pre-filled steppers), optional
   note or photo. Two taps for check-in goals.
4. **My Goals:** Season goals, weekly targets, history chart.
5. **Goal Draft:** Template picker (search + categories), baseline/target form
   with a live difficulty tier and breakdown preview, then a review queue for
   everyone else's goals.
6. **League:** Standings, schedule, past matchup results, playoff bracket.
7. **Feed:** Logs, wins, flags, trash talk (comments + emoji reactions), weekly
   recap posts.
8. **Matchup detail:** Day-by-day breakdown for both sides.
9. **Commissioner / Settings:** Season config, members, dismiss challenges, void
   logs, IR declarations.

---

## 7. Tech plan

| Layer | Choice | Why |
|---|---|---|
| Framework | **Vite + React + TypeScript** (static SPA) | GitHub Pages only serves static files, so no SSR or API routes |
| Routing | React Router with **hash routes** (`/#/league/…`) | Deep links and refreshes work on Pages without a 404 workaround |
| Styling | Tailwind CSS | Fast mobile UI |
| PWA | Web app manifest + service worker (`vite-plugin-pwa`) | Home-screen install, standalone mode, icons |
| Backend | **Supabase** (Postgres, Auth, Realtime, Storage) | All server logic lives here; realtime for live scoreboards; works with Expo later |
| Weekly scoring | Lock enforced in SQL (RLS); Edge Function `ff-score` writes final results, triggered by the first app open after the lock | No cron to run or monitor; the same `src/core` code scores live and final |
| Hosting | **GitHub Pages**, deployed by a GitHub Actions workflow on push to `main` | Free, no extra account. URL: `https://nik-sloop.github.io/fantasy-fitness/` |
| Push (later) | Web Push (iOS 16.4+ supports it for home-screen apps) | "Your opponent just logged a run 👀" |

**Shared Supabase project:** The app uses the existing project
`fvogpbastdtmiawkljmh` (shared with a golf side project). To stay isolated:
- All tables are prefixed **`ff_`** in `public` (e.g. `ff_leagues`), and so are
  functions and Edge Functions. Nothing touches the golf tables.
- `auth.users` is shared. The golf app doesn't use logins (0 users), so
  project-wide auth settings can be changed freely for now.
- Only the public anon key ships in the client. RLS on every `ff_` table is
  the security boundary.

**Auth: email + password.** Two constraints rule out email links and codes:
1. On iPhone, a home-screen app has **separate storage from Safari**. A magic
   link opens in Safari and logs in *there*, not in the installed app.
2. Supabase's built-in email service only delivers to the project's team
   members, at a few emails an hour. Codes for friends would need a custom SMTP
   provider.

So v1 uses email + password with **"Confirm email" turned off** in Supabase
Auth settings. No email is ever sent, and iOS Keychain autofill works in the
installed app. Trade-off: no self-serve password reset until custom SMTP is
set up (a later item).

**Expo-readiness:** All game logic (templates, weekly breakdown, difficulty,
scoring, schedule generation) lives in a pure TypeScript module (`src/core/`) with
no React or DOM imports and full unit tests. The Expo app later reuses it
unchanged, along with the same Supabase backend.

### 7.1 Data model (Postgres)

```
-- all tables below are prefixed ff_ in the database
profiles          id (= auth user), display_name, avatar_emoji, timezone
leagues           id, name, commissioner_id, invite_code, timezone, created_at
league_members    league_id, user_id, joined_at, role (commissioner|member)
seasons           id, league_id, status (setup|draft|active|playoffs|complete),
                  start_date, n_weeks, playoff_size, vs_median, ir_weeks_allowed,
                  max_goals, draft_deadline
goals             id, season_id, user_id, template_id, baseline, target,
                  plan (steady|ramp), params jsonb, difficulty_tier, multiplier,
                  status (draft|pending|challenged|approved|retired),
                  replaced_goal_id, effective_from_week
goal_reviews      goal_id, reviewer_id, verdict (approve|challenge), comment,
                  resolved_at
weekly_targets    goal_id, week_number, target_value
log_entries       id, goal_id, user_id, logged_for (date), value, note, photo_url,
                  created_at, updated_at, voided_by, flagged
weeks             season_id, week_number, starts_on, locks_at, status (open|locked)
matchups          id, season_id, week_number, home_user_id, away_user_id (nullable
                  → vs median), home_score, away_score, result, is_playoff
weekly_scores     season_id, week_number, user_id, score, goal_breakdown jsonb,
                  is_ir
ir_declarations   season_id, user_id, week_number, reason
feed_items        id, league_id, actor_id, kind, payload jsonb, created_at
comments/reactions on feed_items
```
Row-level security: Users can only read data for leagues they belong to, and can
only write their own logs and goals. Commissioner actions are checked against
`leagues.commissioner_id`.

Live scores are computed on the fly from `log_entries` during an open week.
`ff_weekly_scores` and `ff_game_results` are written once, after the week locks,
by the `ff-score` Edge Function (called by the first member to open the league
after Monday noon).

---

## 8. Build phases

1. **Foundation:** Vite + React + Tailwind + PWA shell, GitHub Pages deploy, Supabase project, email/password auth,
   create/join league via invite link.
2. **Core engine:** `src/core/` templates, breakdown, difficulty, scoring,
   schedule, with unit tests.
3. **Goal Draft:** Template picker, goal form with live tier and breakdown
   preview, review/approve/challenge flow, season start.
4. **Play:** Quick log, Home scoreboard (realtime), weekly lock and scoring job,
   standings, schedule.
5. **Social & polish:** Feed, reactions, flags, IR weeks, playoffs, season recap.
6. **Later:** Web push, photos, mid-season goal change, Expo app, Apple Health /
   Strava integrations.

---

## 9. Open questions

- ~~Supabase / hosting~~ → shared Supabase project + GitHub Pages (decided)
- App name / branding?
- Should weekly goals be equally weighted, or can members weight a "main" goal?
  (v1: equal)
- Stakes or punishment for last place: in-app tracking, or keep it offline?
