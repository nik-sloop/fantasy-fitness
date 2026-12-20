// ff-score: writes final scores and game results for every week that has
// locked (Monday noon, league time) but hasn't been scored yet.
//
// Called by the app when it notices a locked, unscored week. Safe to call any
// number of times: each week is written once, guarded by last_scored_week.
// The game math is the same TypeScript core the app uses for live scores.
//
// Build: npm run build:functions  (bundles this + src/core into index.js)

import { createClient } from 'npm:@supabase/supabase-js@2';
import { resolveWeek, weekLockTime, type SeasonGoal, type SeasonLog, type Tier } from '../../../src/core/index.ts';

declare const Deno: {
  env: { get(k: string): string | undefined };
  serve(h: (req: Request) => Promise<Response>): void;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let seasonId: string;
  try {
    seasonId = String((await req.json()).season_id ?? '');
  } catch {
    return json({ error: 'body must be JSON with season_id' }, 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return json({ error: 'season_id required' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  // Only league members may trigger scoring: read the season as the caller (RLS).
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: visible, error: visErr } = await asCaller.from('ff_seasons').select('id').eq('id', seasonId).maybeSingle();
  if (visErr) return json({ error: visErr.message }, 401);
  if (!visible) return json({ error: 'season not found' }, 404);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: season, error: sErr } = await db
    .from('ff_seasons')
    .select('id, league_id, status, start_date, n_weeks, vs_median, last_scored_week, league:ff_leagues(timezone)')
    .eq('id', seasonId)
    .single();
  if (sErr || !season) return json({ error: sErr?.message ?? 'season not found' }, 500);
  if (season.status !== 'active') return json({ scored: [], last_scored_week: season.last_scored_week });

  const tz = (season.league as unknown as { timezone: string }).timezone;
  const now = Date.now();
  const due: number[] = [];
  for (let w = season.last_scored_week + 1; w < season.n_weeks && now >= weekLockTime(season.start_date, w, tz).getTime(); w++) due.push(w);
  if (due.length === 0) return json({ scored: [], last_scored_week: season.last_scored_week });

  const [members, goals, logs, matchups] = await Promise.all([
    db.from('ff_league_members').select('user_id').eq('league_id', season.league_id),
    db.from('ff_goals').select('id, user_id, template_id, baseline, target, plan, threshold, tier_override').eq('season_id', seasonId),
    db.from('ff_logs').select('goal_id, logged_for, value').eq('season_id', seasonId),
    db.from('ff_matchups').select('week_index, home_id, away_id').eq('season_id', seasonId).eq('is_playoff', false),
  ]);
  const failed = [members, goals, logs, matchups].find((r) => r.error);
  if (failed) return json({ error: failed.error!.message }, 500);

  const memberIds = members.data!.map((m) => m.user_id as string);
  const seasonGoals: SeasonGoal[] = goals.data!.map((g) => ({
    id: g.id,
    userId: g.user_id,
    tierOverride: g.tier_override as Tier | null,
    spec: {
      templateId: g.template_id,
      baseline: Number(g.baseline),
      target: Number(g.target),
      plan: g.plan ?? undefined,
      threshold: g.threshold === null ? undefined : Number(g.threshold),
    },
  }));
  const seasonLogs: SeasonLog[] = logs.data!.map((l) => ({ goalId: l.goal_id, date: l.logged_for, value: Number(l.value) }));

  const scored: number[] = [];
  for (const w of due) {
    const pairings = matchups.data!.filter((m) => m.week_index === w).map((m) => ({ home: m.home_id, away: m.away_id }));
    const { scores, results } = resolveWeek(
      { startDate: season.start_date, nWeeks: season.n_weeks, members: memberIds, goals: seasonGoals, logs: seasonLogs, vsMedian: season.vs_median, pairings },
      w,
    );

    const s1 = await db.from('ff_weekly_scores').upsert(
      scores.map((s) => ({ season_id: seasonId, week_index: w, user_id: s.userId, score: s.score, goals: s.goals, computed_at: new Date().toISOString() })),
    );
    if (s1.error) return json({ error: s1.error.message, scored }, 500);
    const s2 = await db.from('ff_game_results').upsert(
      results.map((r) => ({
        season_id: seasonId,
        week_index: w,
        user_id: r.userId,
        opponent: r.opponent,
        outcome: r.outcome,
        points_for: r.pointsFor,
        points_against: r.pointsAgainst,
      })),
    );
    if (s2.error) return json({ error: s2.error.message, scored }, 500);

    // Advance only from the week before, so concurrent calls can't skip ahead.
    const s3 = await db.from('ff_seasons').update({ last_scored_week: w }).eq('id', seasonId).eq('last_scored_week', w - 1);
    if (s3.error) return json({ error: s3.error.message, scored }, 500);
    scored.push(w);
  }
  return json({ scored, last_scored_week: due[due.length - 1] });
});
