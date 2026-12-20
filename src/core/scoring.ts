import { difficulty, weeklyTargets } from './goals';
import { getTemplate } from './templates';
import type { GoalSpec, GoalTemplate, LogEntry } from './types';

export const PCT_FLOOR = 25;
export const PCT_CAP = 120;
/** Outcome goals need this many weigh-ins in a week to score. */
export const MIN_WEIGH_INS = 3;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Floor at 25% (below = 0) and cap at 120%. */
export function finalizePct(raw: number): number {
  if (!Number.isFinite(raw) || raw < PCT_FLOOR) return 0;
  return Math.min(raw, PCT_CAP);
}

/** Sum of values per date. */
function dailyTotals(logs: LogEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of logs) m.set(l.date, (m.get(l.date) ?? 0) + l.value);
  return m;
}

const sum = (logs: LogEntry[]) => logs.reduce((a, l) => a + l.value, 0);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Days in the week that "hit" the habit. A yes/no habit counts any logged day. */
export function habitHitDays(template: GoalTemplate, spec: GoalSpec, logs: LogEntry[]): number {
  const th = template.threshold;
  const threshold = spec.threshold ?? th?.default;
  let hits = 0;
  for (const total of dailyTotals(logs).values()) {
    if (!th || threshold === undefined) hits += total > 0 ? 1 : 0;
    else if (th.direction === 'up') hits += total >= threshold ? 1 : 0;
    else hits += total <= threshold ? 1 : 0;
  }
  return Math.min(hits, 7);
}

/** Average of the measurements logged (outcome goals). NaN if none. */
export function averageMeasurement(logs: LogEntry[]): number {
  return mean(logs.map((l) => l.value));
}

/**
 * The comparison point for an outcome goal in week `weekIndex`: the most recent
 * earlier week's average (with any weigh-ins), else the baseline.
 */
export function outcomeReference(weeklyLogs: LogEntry[][], weekIndex: number, baseline: number): number {
  for (let w = weekIndex - 1; w >= 0; w--) {
    const avg = averageMeasurement(weeklyLogs[w] ?? []);
    if (Number.isFinite(avg)) return avg;
  }
  return baseline;
}

export interface GoalWeekInput {
  spec: GoalSpec;
  /** Target for this week from weeklyTargets(). */
  weekTarget: number;
  /** This week's logs for this goal (already filtered to the week; voided logs removed). */
  logs: LogEntry[];
  /** Outcome only: see outcomeReference(). */
  reference?: number;
}

export interface GoalWeekResult {
  /** What the member did, in display terms (count, total, best, avg…). NaN if nothing to show. */
  actual: number;
  /** Uncapped completion %. */
  rawPct: number;
  /** After floor/cap. */
  pct: number;
  multiplier: number;
  /** pct × multiplier. */
  score: number;
}

/** Raw completion % for one goal in one week. */
export function rawPercent(template: GoalTemplate, input: GoalWeekInput): { actual: number; rawPct: number } {
  const { spec, weekTarget, logs } = input;

  switch (template.type) {
    case 'frequency':
    case 'cumulative': {
      const actual = sum(logs);
      return { actual, rawPct: weekTarget > 0 ? (actual / weekTarget) * 100 : 0 };
    }

    case 'habit': {
      const actual = habitHitDays(template, spec, logs);
      return { actual, rawPct: weekTarget > 0 ? (actual / weekTarget) * 100 : 0 };
    }

    case 'reduce': {
      // Must log at least once (0 is fine) to confirm the week.
      if (logs.length === 0) return { actual: NaN, rawPct: 0 };
      const actual = sum(logs);
      if (actual <= weekTarget) return { actual, rawPct: 100 };
      const span = spec.baseline - weekTarget;
      const rawPct = span > 0 ? Math.max(0, 100 - (100 * (actual - weekTarget)) / span) : 0;
      return { actual, rawPct };
    }

    case 'progressive': {
      if (logs.length === 0) return { actual: NaN, rawPct: 0 };
      const values = logs.map((l) => l.value);
      const up = template.direction === 'up';
      const best = up ? Math.max(...values) : Math.min(...values);
      const gained = up ? best - spec.baseline : spec.baseline - best;
      const needed = up ? weekTarget - spec.baseline : spec.baseline - weekTarget;
      return { actual: best, rawPct: needed > 0 ? Math.max(0, (gained / needed) * 100) : 0 };
    }

    case 'outcome': {
      const avg = averageMeasurement(logs);
      if (logs.length < MIN_WEIGH_INS) return { actual: avg, rawPct: 0 };
      const ref = input.reference ?? spec.baseline;
      const change = template.direction === 'down' ? ref - avg : avg - ref;
      return { actual: avg, rawPct: weekTarget > 0 ? Math.max(0, (change / weekTarget) * 100) : 0 };
    }
  }
}

export function scoreGoalWeek(input: GoalWeekInput, nWeeks: number, multiplier?: number): GoalWeekResult {
  const template = getTemplate(input.spec.templateId);
  const { actual, rawPct } = rawPercent(template, input);
  const pct = finalizePct(rawPct);
  const m = multiplier ?? difficulty(input.spec, nWeeks, template).multiplier;
  return { actual, rawPct: round1(rawPct), pct: round1(pct), multiplier: m, score: round1(pct * m) };
}

/** Weekly score = average of goal scores (so 3 goals vs 5 is fair). Range 0–180. */
export function weeklyScore(goalScores: number[]): number {
  if (goalScores.length === 0) return 0;
  return round1(mean(goalScores));
}

/**
 * Convenience: score a member's whole week.
 * `logsByGoal[i]` holds, per week, the logs for goal i (needed for outcome references).
 */
export function scoreMemberWeek(
  goals: { spec: GoalSpec; multiplier?: number }[],
  logsByGoal: LogEntry[][][],
  weekIndex: number,
  nWeeks: number,
): { total: number; goals: GoalWeekResult[] } {
  const results = goals.map((g, i) => {
    const t = getTemplate(g.spec.templateId);
    const targets = weeklyTargets(g.spec, nWeeks, t);
    const weekly = logsByGoal[i] ?? [];
    const reference = t.type === 'outcome' ? outcomeReference(weekly, weekIndex, g.spec.baseline) : undefined;
    return scoreGoalWeek(
      { spec: g.spec, weekTarget: targets[Math.min(weekIndex, nWeeks - 1)], logs: weekly[weekIndex] ?? [], reference },
      nWeeks,
      g.multiplier,
    );
  });
  return { total: weeklyScore(results.map((r) => r.score)), goals: results };
}
