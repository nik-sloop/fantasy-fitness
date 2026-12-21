// Goal Draft rules: league approval, tier votes and commissioner tier overrides.
// approvalStatus() must stay in sync with public.ff_goal_approved() in SQL.

import { difficulty, TIER_MULTIPLIER, validateGoal, validateGoalSet } from './goals';
import { PCT_CAP } from './scoring';
import { getTemplate } from './templates';
import type { Difficulty, GoalSpec, Tier } from './types';

export type Verdict = 'approve' | 'challenge';
export type ApprovalState = 'approved' | 'challenged' | 'pending';

export interface ReviewLike {
  verdict: Verdict;
  dismissed: boolean;
}

/** Majority of the *other* members. */
export function approvalsNeeded(otherMembers: number): number {
  return Math.floor(otherMembers / 2) + 1;
}

export interface ApprovalInfo {
  state: ApprovalState;
  approvals: number;
  needed: number;
  openChallenges: number;
}

/**
 * Approved when the commissioner approved it, or when there are no open
 * challenges and either a majority of other members approved or the draft
 * deadline has passed.
 */
export function approvalStatus(opts: {
  reviews: ReviewLike[];
  commishApproved: boolean;
  otherMembers: number;
  deadlinePassed: boolean;
}): ApprovalInfo {
  const approvals = opts.reviews.filter((r) => r.verdict === 'approve').length;
  const openChallenges = opts.reviews.filter((r) => r.verdict === 'challenge' && !r.dismissed).length;
  const needed = approvalsNeeded(opts.otherMembers);
  const approved =
    opts.commishApproved || (openChallenges === 0 && (approvals >= needed || opts.deadlinePassed));
  return {
    state: approved ? 'approved' : openChallenges > 0 ? 'challenged' : 'pending',
    approvals,
    needed,
    openChallenges,
  };
}

export const TIER_ORDER: Tier[] = ['maintain', 'push', 'stretch', 'beast'];

/** Most points one goal can score in a week at this tier (120% cap × multiplier). */
export function maxGoalScore(tier: Tier): number {
  return Math.round(PCT_CAP * TIER_MULTIPLIER[tier]);
}

/** Highest tier a goal can have. Body-measurement goals stop at Stretch. */
export function tierCap(spec: GoalSpec): Tier {
  return getTemplate(spec.templateId).type === 'outcome' ? 'stretch' : 'beast';
}

/** Tiers a goal can be voted or set to. */
export function allowedTiers(spec: GoalSpec): Tier[] {
  return TIER_ORDER.slice(0, TIER_ORDER.indexOf(tierCap(spec)) + 1);
}

/**
 * The league's tier for a goal: the median of the approvers' tier votes.
 * `votes`: one entry per approval; null means "agrees with the calculated tier".
 * With an even number of votes the median falls between two tiers; take the one
 * nearer the calculated tier (the lower one if they're equally near).
 * Returns null when nobody has approved yet.
 */
export function votedTier(natural: Tier, votes: (Tier | null)[], cap: Tier = 'beast'): Tier | null {
  if (!votes.length) return null;
  const max = TIER_ORDER.indexOf(cap);
  const nat = Math.min(TIER_ORDER.indexOf(natural), max);
  const xs = votes.map((v) => Math.min(v ? TIER_ORDER.indexOf(v) : nat, max)).sort((a, b) => a - b);
  const mid = Math.floor(xs.length / 2);
  if (xs.length % 2) return TIER_ORDER[xs[mid]];
  const [lo, hi] = [xs[mid - 1], xs[mid]];
  return TIER_ORDER[Math.abs(hi - nat) < Math.abs(lo - nat) ? hi : lo];
}

export type TierSource = 'calculated' | 'voted' | 'commissioner';

/**
 * The tier a goal scores at: the commissioner's override if set, else the
 * league's vote, else the calculated tier. Capped for body-measurement goals.
 */
export function effectiveDifficulty(
  spec: GoalSpec,
  nWeeks: number,
  tierOverride?: Tier | null,
  tierVotes: (Tier | null)[] = [],
): Difficulty & { overridden: boolean; naturalTier: Tier; source: TierSource; votedTier: Tier | null } {
  const d = difficulty(spec, nWeeks);
  const cap = tierCap(spec);
  const clamp = (t: Tier) => TIER_ORDER[Math.min(TIER_ORDER.indexOf(t), TIER_ORDER.indexOf(cap))];
  const voted = votedTier(d.tier, tierVotes, cap);
  const [tier, source]: [Tier, TierSource] = tierOverride
    ? [clamp(tierOverride), 'commissioner']
    : voted && voted !== d.tier
      ? [voted, 'voted']
      : [d.tier, 'calculated'];
  return {
    ...d,
    tier,
    multiplier: TIER_MULTIPLIER[tier],
    overridden: source === 'commissioner' && tier !== d.tier,
    naturalTier: d.tier,
    source,
    votedTier: voted,
  };
}

export interface MemberDraftStatus {
  goalCount: number;
  approvedCount: number;
  /** Problems with the goal set as a whole or with individual goals. */
  problems: string[];
  /** Goal set is valid and every goal is approved. */
  ready: boolean;
}

export function memberDraftStatus(
  goals: { spec: GoalSpec; state: ApprovalState }[],
  nWeeks: number,
  minGoals: number,
  maxGoals: number,
): MemberDraftStatus {
  const problems = [...validateGoalSet(goals.map((g) => g.spec), maxGoals, minGoals)];
  for (const g of goals) problems.push(...validateGoal(g.spec, nWeeks).errors);
  const approvedCount = goals.filter((g) => g.state === 'approved').length;
  return {
    goalCount: goals.length,
    approvedCount,
    problems,
    ready: problems.length === 0 && approvedCount === goals.length,
  };
}
