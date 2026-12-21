// ff-score: finalizes every week that has locked (Monday noon, league time)
// but hasn't been scored, then moves the season along:
//   regular season → playoffs (seeds from the standings, round 1 scheduled)
//   → each playoff round scheduled as the previous one finishes
//   → complete (champion crowned).
//
// Called by the app when it notices a locked, unscored week. Safe to call any
// number of times, even concurrently: each week is written once (guarded by
// last_scored_week), and every season transition is recomputed from stored
// state and applied idempotently.
// The game math is the same TypeScript core the app uses for live scores.
//
// Build: npm run build:functions  (bundles this + src/core into index.js)

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  bracket,
  playoffRounds,
  resolveWeek,
  standings,
  totalWeeks,
  weekLockTime,
  type GameResult,
  type Pairing,
  type SeasonGoal,
  type SeasonLog,
  type Tier,
} from '../../../src/core/index.ts';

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

class Fail extends Error {}
const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Fail(r.error.message);
  return r.data;
};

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
  try {
    return json(await score(db, seasonId));
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// deno-lint-ignore no-explicit-any
type Db = any;

async function score(db: Db, seasonId: string) {
  const season = must(
    await db
      .from('ff_seasons')
      .select('id, league_id, status, start_date, n_weeks, playoff_size, vs_median, last_scored_week, playoff_seeds, league:ff_leagues(timezone)')
      .eq('id', seasonId)
      .single(),
  ) as {
    league_id: string;
    status: string;
    start_date: string;
    n_weeks: number;
    playoff_size: number;
    vs_median: boolean;
    last_scored_week: number;
    playoff_seeds: string[] | null;
    league: { timezone: string };
  };
  if (season.status !== 'active' && season.status !== 'playoffs') {
    return { scored: [], last_scored_week: season.last_scored_week, status: season.status };
  }

  const tz = season.league.timezone;
  const nWeeks = season.n_weeks;
  const total = totalWeeks(nWeeks, season.playoff_size);

  const [members, goals, logs, matchups, irRows, scoreRows, resultRows] = await Promise.all([
    db.from('ff_league_members').select('user_id').eq('league_id', season.league_id),
    db.from('ff_goals').select('id, user_id, template_id, baseline, target, plan, threshold, tier_override, reviews:ff_goal_reviews(verdict, tier_vote)').eq('season_id', seasonId),
    db.from('ff_logs').select('goal_id, logged_for, value').eq('season_id', seasonId).eq('voided', false),
    db.from('ff_matchups').select('week_index, home_id, away_id').eq('season_id', seasonId).eq('is_playoff', false),
    db.from('ff_ir_weeks').select('user_id, week_index').eq('season_id', seasonId),
    db.from('ff_weekly_scores').select('week_index, user_id, score').eq('season_id', seasonId),
    db.from('ff_game_results').select('week_index, user_id, opponent, outcome, points_for, points_against').eq('season_id', seasonId),
  ]).then((rs) => rs.map((r) => must(r) as Db[]));

  const memberIds: string[] = members.map((m: { user_id: string }) => m.user_id);
  const seasonGoals: SeasonGoal[] = goals.map((g: Db) => ({
    id: g.id,
    userId: g.user_id,
    tierOverride: g.tier_override as Tier | null,
    tierVotes: (g.reviews ?? []).filter((r: Db) => r.verdict === 'approve').map((r: Db) => (r.tier_vote ?? null) as Tier | null),
    spec: {
      templateId: g.template_id,
      baseline: Number(g.baseline),
      target: Number(g.target),
      plan: g.plan ?? undefined,
      threshold: g.threshold === null ? undefined : Number(g.threshold),
    },
  }));
  const seasonLogs: SeasonLog[] = logs.map((l: Db) => ({ goalId: l.goal_id, date: l.logged_for, value: Number(l.value) }));

  // Final scores and results so far (kept up to date as weeks are scored).
  const weekScores = new Map<number, Map<string, number>>();
  const addScore = (w: number, u: string, s: number) => {
    if (!weekScores.has(w)) weekScores.set(w, new Map());
    weekScores.get(w)!.set(u, s);
  };
  for (const r of scoreRows) addScore(r.week_index, r.user_id, Number(r.score));
  const regularResults: GameResult[] = resultRows
    .filter((r: { week_index: number }) => r.week_index < nWeeks)
    .map((r: Db) => ({
      userId: r.user_id,
      opponent: r.opponent,
      outcome: r.outcome,
      pointsFor: Number(r.points_for),
      pointsAgainst: Number(r.points_against),
    }));
  const scoreFor = (w: number, u: string) => weekScores.get(w)?.get(u);

  let last = season.last_scored_week;
  let status = season.status;
  let seeds = season.playoff_seeds;
  const hasPlayoffs = playoffRounds(season.playoff_size) > 0 && memberIds.length >= season.playoff_size;

  /** Apply whatever follows from the weeks scored so far. Idempotent. */
  async function sync() {
    if (last < nWeeks - 1) return;
    if (!hasPlayoffs) {
      const regular = [...weekScores.entries()].filter(([w]) => w < nWeeks).flatMap(([, m]) => [...m].map(([userId, score]) => ({ userId, score })));
      return complete(standings(memberIds, regularResults, regular)[0]?.userId ?? null);
    }
    if (!seeds) {
      const regular = [...weekScores.entries()].filter(([w]) => w < nWeeks).flatMap(([, m]) => [...m].map(([userId, score]) => ({ userId, score })));
      const ranked = standings(memberIds, regularResults, regular).map((r) => r.userId);
      // First writer wins; everyone then reads the stored seeds.
      must(await db.from('ff_seasons').update({ playoff_seeds: ranked.slice(0, season.playoff_size) }).eq('id', seasonId).is('playoff_seeds', null));
      seeds = (must(await db.from('ff_seasons').select('playoff_seeds').eq('id', seasonId).single()) as { playoff_seeds: string[] }).playoff_seeds;
    }
    if (status === 'active') {
      must(await db.from('ff_seasons').update({ status: 'playoffs' }).eq('id', seasonId).eq('status', 'active'));
      status = 'playoffs';
    }
    const b = bracket(seeds!, season.playoff_size, nWeeks, scoreFor);
    const rows = b.rounds.flatMap((r) =>
      r.games.map((g) => ({ season_id: seasonId, week_index: r.week, home_id: g.home, away_id: g.away, is_playoff: true })),
    );
    if (rows.length) must(await db.from('ff_matchups').upsert(rows, { onConflict: 'season_id,week_index,home_id', ignoreDuplicates: true }));
    if (b.champion && last >= total - 1) await complete(b.champion);
  }

  async function complete(champion: string | null) {
    must(
      await db
        .from('ff_seasons')
        .update({ status: 'complete', champion_id: champion, completed_at: new Date().toISOString() })
        .eq('id', seasonId)
        .in('status', ['active', 'playoffs']),
    );
    status = 'complete';
  }

  await sync(); // finish anything a previous call left half-done

  const scored: number[] = [];
  const now = Date.now();
  while (status !== 'complete' && last + 1 < total && now >= weekLockTime(season.start_date, last + 1, tz).getTime()) {
    const w = last + 1;
    const playoff = w >= nWeeks;
    let pairings: Pairing[];
    if (playoff) {
      const round = bracket(seeds!, season.playoff_size, nWeeks, scoreFor).rounds[w - nWeeks];
      if (!round) throw new Fail(`playoff round for week ${w} is not set`);
      pairings = round.games.map((g) => ({ home: g.home, away: g.away }));
    } else {
      pairings = matchups.filter((m: { week_index: number }) => m.week_index === w).map((m: Record<string, string>) => ({ home: m.home_id, away: m.away_id }));
    }
    const irUsers = playoff ? undefined : new Set<string>(irRows.filter((r: { week_index: number }) => r.week_index === w).map((r: { user_id: string }) => r.user_id));

    const { scores, results } = resolveWeek(
      {
        startDate: season.start_date,
        nWeeks,
        totalWeeks: total,
        members: memberIds,
        goals: seasonGoals,
        logs: seasonLogs,
        irUsers,
        // Playoff weeks: bracket games only, no median game.
        vsMedian: playoff ? false : season.vs_median,
        pairings,
      },
      w,
    );

    const computedAt = new Date().toISOString();
    must(
      await db
        .from('ff_weekly_scores')
        .upsert(scores.map((s) => ({ season_id: seasonId, week_index: w, user_id: s.userId, score: s.score, goals: s.goals, computed_at: computedAt }))),
    );
    must(
      await db.from('ff_game_results').upsert(
        results.map((r) => ({
          season_id: seasonId,
          week_index: w,
          user_id: r.userId,
          opponent: r.opponent,
          outcome: r.outcome,
          points_for: r.pointsFor,
          points_against: r.pointsAgainst,
        })),
      ),
    );

    // Advance only from the week before, so concurrent calls can't skip ahead.
    const advanced = must(
      await db.from('ff_seasons').update({ last_scored_week: w }).eq('id', seasonId).eq('last_scored_week', w - 1).select('id'),
    ) as unknown[];
    if (!advanced.length) break; // another call got there first

    last = w;
    for (const s of scores) addScore(w, s.userId, s.score);
    if (!playoff) regularResults.push(...results);
    scored.push(w);
    await sync();
  }
  return { scored, last_scored_week: last, status };
}
