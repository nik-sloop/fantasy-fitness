// Scoring a whole league week. Used live by the app and, once the week locks,
// by the server to write final results, so both always agree.

import { weekIndexFor } from './dates';
import { effectiveDifficulty } from './draft';
import { weeklyTargets } from './goals';
import { weekResults, type GameResult, type Pairing } from './league';
import { outcomeReference, scoreGoalWeek, weeklyScore, type GoalWeekResult } from './scoring';
import { getTemplate } from './templates';
import type { GoalSpec, LogEntry, Tier } from './types';

export interface SeasonGoal {
  id: string;
  userId: string;
  spec: GoalSpec;
  tierOverride?: Tier | null;
  /** Approvers' tier votes from the draft (null = agreed with the calculated tier). */
  tierVotes?: (Tier | null)[];
}

export interface SeasonLog {
  goalId: string;
  date: string; // YYYY-MM-DD
  value: number;
}

export interface GoalWeekScore extends GoalWeekResult {
  goalId: string;
  weekTarget: number;
}

export interface MemberWeekScore {
  userId: string;
  score: number;
  goals: GoalWeekScore[];
}

export interface WeekInput {
  startDate: string;
  nWeeks: number;
  members: string[];
  goals: SeasonGoal[];
  logs: SeasonLog[];
  /** Members on injured reserve this week (no score, no games). */
  irUsers?: Set<string>;
  /** Weeks including playoffs (default nWeeks). Playoff weeks reuse the last week's targets. */
  totalWeeks?: number;
}

/** Logs per goal, split into weeks (index = week). Logs outside the season are dropped. */
function logsByGoalAndWeek(input: WeekInput): Map<string, LogEntry[][]> {
  const out = new Map<string, LogEntry[][]>();
  const total = Math.max(input.totalWeeks ?? input.nWeeks, input.nWeeks);
  for (const g of input.goals) out.set(g.id, Array.from({ length: total }, () => []));
  for (const l of input.logs) {
    const w = weekIndexFor(input.startDate, l.date);
    const weeks = out.get(l.goalId);
    if (weeks && w >= 0 && w < total) weeks[w].push({ date: l.date, value: Number(l.value) });
  }
  return out;
}

/** Every active member's score for one week (works mid-week for live scores). */
export function scoreSeasonWeek(input: WeekInput, weekIndex: number): MemberWeekScore[] {
  const byGoal = logsByGoalAndWeek(input);
  return input.members
    .filter((u) => !input.irUsers?.has(u))
    .map((userId) => {
      const goals = input.goals
        .filter((g) => g.userId === userId)
        .map((g): GoalWeekScore => {
          const t = getTemplate(g.spec.templateId);
          const weekly = byGoal.get(g.id) ?? [];
          const weekTarget = weeklyTargets(g.spec, input.nWeeks, t)[Math.min(weekIndex, input.nWeeks - 1)];
          const reference = t.type === 'outcome' ? outcomeReference(weekly, weekIndex, g.spec.baseline) : undefined;
          const multiplier = effectiveDifficulty(g.spec, input.nWeeks, g.tierOverride, g.tierVotes).multiplier;
          const r = scoreGoalWeek({ spec: g.spec, weekTarget, logs: weekly[weekIndex] ?? [], reference }, input.nWeeks, multiplier);
          return { ...r, goalId: g.id, weekTarget };
        });
      return { userId, score: weeklyScore(goals.map((g) => g.score)), goals };
    });
}

/** Scores plus game results (head-to-head and median) for one week. */
export function resolveWeek(
  input: WeekInput & { vsMedian: boolean; pairings: Pairing[] },
  weekIndex: number,
): { scores: MemberWeekScore[]; results: GameResult[] } {
  const scores = scoreSeasonWeek(input, weekIndex);
  const map = new Map<string, number | null>(input.members.map((u) => [u, null]));
  for (const s of scores) map.set(s.userId, s.score);
  return { scores, results: weekResults(input.pairings, map, input.vsMedian) };
}
