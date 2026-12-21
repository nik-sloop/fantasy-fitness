import type { GoalSpec, Tier, Verdict } from '../core';
import { supabase } from './supabase';

export type SeasonStatus = 'draft' | 'active' | 'playoffs' | 'complete';

export interface Season {
  id: string;
  league_id: string;
  status: SeasonStatus;
  start_date: string;
  n_weeks: number;
  playoff_size: number;
  vs_median: boolean;
  ir_weeks_allowed: number;
  min_goals: number;
  max_goals: number;
  draft_deadline: string;
  started_at: string | null;
  /** Last week the server has finalized (-1 = none). */
  last_scored_week: number;
  /** Set when the regular season ends: top `playoff_size` by the standings. */
  playoff_seeds: string[] | null;
  champion_id: string | null;
  completed_at: string | null;
}

export interface ReviewRow {
  goal_id: string;
  reviewer_id: string;
  verdict: Verdict;
  comment: string | null;
  dismissed: boolean;
  /** Approver's tier vote; null = agrees with the calculated tier. */
  tier_vote: Tier | null;
  updated_at: string;
}

export interface GoalRow {
  id: string;
  season_id: string;
  user_id: string;
  template_id: string;
  baseline: number;
  target: number;
  plan: 'steady' | 'ramp' | null;
  threshold: number | null;
  commish_approved: boolean;
  tier_override: Tier | null;
  updated_at: string;
  reviews: ReviewRow[];
}

export interface MatchupRow {
  id: string;
  week_index: number;
  home_id: string;
  away_id: string | null;
  is_playoff: boolean;
}

export interface SeasonSettings {
  start: string; // YYYY-MM-DD Monday
  weeks: number;
  playoffs: number;
  vsMedian: boolean;
  irWeeks: number;
  maxGoals: number;
  deadline: string; // ISO timestamp
}

export function goalSpec(g: Pick<GoalRow, 'template_id' | 'baseline' | 'target' | 'plan' | 'threshold'>): GoalSpec {
  return {
    templateId: g.template_id,
    baseline: Number(g.baseline),
    target: Number(g.target),
    plan: g.plan ?? undefined,
    threshold: g.threshold === null ? undefined : Number(g.threshold),
  };
}

const specColumns = (s: GoalSpec) => ({
  template_id: s.templateId,
  baseline: s.baseline,
  target: s.target,
  plan: s.plan ?? null,
  threshold: s.threshold ?? null,
});

const settingsArgs = (s: SeasonSettings) => ({
  p_start: s.start,
  p_weeks: s.weeks,
  p_playoffs: s.playoffs,
  p_vs_median: s.vsMedian,
  p_ir_weeks: s.irWeeks,
  p_max_goals: s.maxGoals,
  p_deadline: s.deadline,
});

async function rpc<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// ── Seasons ──────────────────────────────────────────────────────────────────

/** The open season, or else the most recently completed one (for its recap). */
export async function currentSeason(leagueId: string): Promise<Season | null> {
  const { data, error } = await supabase
    .from('ff_seasons')
    .select('*')
    .eq('league_id', leagueId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export const createSeason = (leagueId: string, s: SeasonSettings) =>
  rpc<Season>('ff_create_season', { p_league: leagueId, ...settingsArgs(s) });
export const updateSeason = (seasonId: string, s: SeasonSettings) =>
  rpc<Season>('ff_update_season', { p_season: seasonId, ...settingsArgs(s) });
export const cancelSeason = (seasonId: string) => rpc('ff_cancel_season', { p_season: seasonId });
export const startSeason = (seasonId: string, schedule: { home: string; away: string | null }[][]) =>
  rpc('ff_start_season', { p_season: seasonId, p_schedule: schedule });

// ── Goals ────────────────────────────────────────────────────────────────────

export async function seasonGoals(seasonId: string): Promise<GoalRow[]> {
  const { data, error } = await supabase
    .from('ff_goals')
    .select('*, reviews:ff_goal_reviews(*)')
    .eq('season_id', seasonId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as GoalRow[];
}

export async function addGoal(seasonId: string, userId: string, spec: GoalSpec): Promise<void> {
  const { error } = await supabase.from('ff_goals').insert({ season_id: seasonId, user_id: userId, ...specColumns(spec) });
  if (error) throw error;
}

export async function updateGoal(goalId: string, spec: GoalSpec): Promise<void> {
  const { error } = await supabase.from('ff_goals').update(specColumns(spec)).eq('id', goalId);
  if (error) throw error;
}

export async function deleteGoal(goalId: string): Promise<void> {
  const { error } = await supabase.from('ff_goals').delete().eq('id', goalId);
  if (error) throw error;
}

// ── Reviews ──────────────────────────────────────────────────────────────────

/** Insert or change my review (insert/update are separate: column grants differ). */
export async function setReview(
  goalId: string,
  reviewerId: string,
  verdict: Verdict,
  comment: string | null,
  existing: boolean,
  tierVote: Tier | null = null,
) {
  const tier_vote = verdict === 'approve' ? tierVote : null;
  const { error } = existing
    ? await supabase.from('ff_goal_reviews').update({ verdict, comment, tier_vote }).eq('goal_id', goalId).eq('reviewer_id', reviewerId)
    : await supabase.from('ff_goal_reviews').insert({ goal_id: goalId, reviewer_id: reviewerId, verdict, comment, tier_vote });
  if (error) throw error;
}

export async function clearReview(goalId: string, reviewerId: string) {
  const { error } = await supabase.from('ff_goal_reviews').delete().eq('goal_id', goalId).eq('reviewer_id', reviewerId);
  if (error) throw error;
}

export const commishApprove = (goalId: string, approved: boolean) =>
  rpc('ff_commish_approve_goal', { p_goal: goalId, p_approved: approved });
export const commishSetTier = (goalId: string, tier: Tier | null) => rpc('ff_commish_set_tier', { p_goal: goalId, p_tier: tier });
export const dismissChallenge = (goalId: string, reviewerId: string) =>
  rpc('ff_commish_dismiss_challenge', { p_goal: goalId, p_reviewer: reviewerId });

// ── Schedule ─────────────────────────────────────────────────────────────────

export async function seasonMatchups(seasonId: string): Promise<MatchupRow[]> {
  const { data, error } = await supabase.from('ff_matchups').select('*').eq('season_id', seasonId).order('week_index');
  if (error) throw error;
  return data ?? [];
}
