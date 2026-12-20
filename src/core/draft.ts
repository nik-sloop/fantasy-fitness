// Goal Draft rules: league approval and commissioner tier overrides.
// approvalStatus() must stay in sync with public.ff_goal_approved() in SQL.

import { difficulty, TIER_MULTIPLIER, validateGoal, validateGoalSet } from './goals';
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

const TIER_ORDER: Tier[] = ['maintain', 'push', 'stretch', 'beast'];

/** The commissioner can only lower a tier, never raise it. */
export function effectiveDifficulty(
  spec: GoalSpec,
  nWeeks: number,
  tierOverride?: Tier | null,
): Difficulty & { overridden: boolean; naturalTier: Tier } {
  const d = difficulty(spec, nWeeks);
  if (!tierOverride || TIER_ORDER.indexOf(tierOverride) >= TIER_ORDER.indexOf(d.tier)) {
    return { ...d, overridden: false, naturalTier: d.tier };
  }
  return { ...d, tier: tierOverride, multiplier: TIER_MULTIPLIER[tierOverride], overridden: true, naturalTier: d.tier };
}

/** Tiers the commissioner may lower a goal to. */
export function lowerTiers(tier: Tier): Tier[] {
  return TIER_ORDER.slice(0, TIER_ORDER.indexOf(tier));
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
