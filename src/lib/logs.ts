import { addDays, localDate, totalWeeks, weekIndexFor, weekLockTime } from '../core';
import type { Season } from './season';
import { supabase } from './supabase';

export interface LogRow {
  id: string;
  season_id: string;
  goal_id: string;
  user_id: string;
  logged_for: string; // YYYY-MM-DD, league time
  value: number;
  note: string | null;
  voided: boolean;
  created_at: string;
}

export interface WeeklyScoreRow {
  week_index: number;
  user_id: string;
  score: number;
}

export interface GameResultRow {
  week_index: number;
  user_id: string;
  opponent: string; // user id or 'median'
  outcome: 'W' | 'L' | 'T';
  points_for: number;
  points_against: number;
}

// ── Logs ─────────────────────────────────────────────────────────────────────

export async function seasonLogs(seasonId: string): Promise<LogRow[]> {
  const { data, error } = await supabase
    .from('ff_logs')
    .select('id, season_id, goal_id, user_id, logged_for, value, note, voided, created_at')
    .eq('season_id', seasonId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((l) => ({ ...l, value: Number(l.value) }));
}

export async function addLog(goalId: string, userId: string, date: string, value: number, note: string | null) {
  const { error } = await supabase.from('ff_logs').insert({ goal_id: goalId, user_id: userId, logged_for: date, value, note });
  if (error) throw error;
}

export async function updateLog(id: string, date: string, value: number, note: string | null) {
  const { data, error } = await supabase.from('ff_logs').update({ logged_for: date, value, note }).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('That week is locked.');
}

export async function deleteLog(id: string) {
  const { data, error } = await supabase.from('ff_logs').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('That week is locked.');
}

/**
 * Calls back (debounced) whenever something in the league's season changes:
 * logs, posts, reactions, flags or IR weeks. RLS limits events to members.
 * Returns an unsubscribe.
 */
export function watchSeason(leagueId: string, seasonId: string, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ping = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, 400);
  };
  const on = (table: string, filter?: string) =>
    ({ event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }) as const;
  const channel = supabase
    .channel(`ff_season:${seasonId}`)
    .on('postgres_changes', on('ff_logs', `season_id=eq.${seasonId}`), ping)
    .on('postgres_changes', on('ff_ir_weeks', `season_id=eq.${seasonId}`), ping)
    .on('postgres_changes', on('ff_posts', `league_id=eq.${leagueId}`), ping)
    .on('postgres_changes', on('ff_reactions', `league_id=eq.${leagueId}`), ping)
    .on('postgres_changes', on('ff_log_flags'), ping)
    .subscribe();
  return () => {
    clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}

// ── Final scores ─────────────────────────────────────────────────────────────

export async function seasonResults(seasonId: string): Promise<{ scores: WeeklyScoreRow[]; results: GameResultRow[] }> {
  const [s, r] = await Promise.all([
    supabase.from('ff_weekly_scores').select('week_index, user_id, score').eq('season_id', seasonId),
    supabase.from('ff_game_results').select('week_index, user_id, opponent, outcome, points_for, points_against').eq('season_id', seasonId),
  ]);
  if (s.error) throw s.error;
  if (r.error) throw r.error;
  return {
    scores: (s.data ?? []).map((x) => ({ ...x, score: Number(x.score) })),
    results: (r.data ?? []).map((x) => ({ ...x, points_for: Number(x.points_for), points_against: Number(x.points_against) })),
  };
}

/** True when a week has locked but the server hasn't written its results yet. */
export function scoringDue(season: Season, timeZone: string, now = new Date()): boolean {
  if (season.status !== 'active' && season.status !== 'playoffs') return false;
  const next = season.last_scored_week + 1;
  return next < totalWeeks(season.n_weeks, season.playoff_size) && now >= weekLockTime(season.start_date, next, timeZone);
}

/** Ask the server to finalize any locked weeks. Anyone in the league can trigger it. */
export async function runScoring(seasonId: string): Promise<void> {
  const { error } = await supabase.functions.invoke('ff-score', { body: { season_id: seasonId } });
  if (error) throw error;
}

// ── Which days can still be logged ───────────────────────────────────────────

/** Days (newest first) a log can be added or moved to right now: in season (playoffs included), not future, week not locked. */
export function openDays(season: Pick<Season, 'start_date' | 'n_weeks' | 'playoff_size' | 'status'>, timeZone: string, now = new Date()): string[] {
  if (season.status !== 'active' && season.status !== 'playoffs') return [];
  const weeks = totalWeeks(season.n_weeks, season.playoff_size);
  const today = localDate(timeZone, now);
  const days: string[] = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(today, -i);
    const w = weekIndexFor(season.start_date, d);
    if (w < 0) break;
    if (w >= weeks) continue;
    if (now < weekLockTime(season.start_date, w, timeZone)) days.push(d);
  }
  return days;
}
