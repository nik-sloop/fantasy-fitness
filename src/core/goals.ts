import { BEHAVIOR_TYPES, getTemplate } from './templates';
import type { CumulativePlan, Difficulty, GoalSpec, GoalTemplate, Tier } from './types';

export const MIN_SEASON_WEEKS = 4;
export const MAX_SEASON_WEEKS = 12;

const round2 = (n: number) => Math.round(n * 100) / 100;

// ── Weekly breakdown ─────────────────────────────────────────────────────────

/** Ramp kicks in when the weekly average is more than 20% over baseline. */
export function defaultPlan(spec: GoalSpec, nWeeks: number): CumulativePlan {
  const avg = spec.target / nWeeks;
  return avg > spec.baseline * 1.2 ? 'ramp' : 'steady';
}

/**
 * Turns a season goal into a target for each week (index 0 = week 1).
 * Missed weeks never carry over. Each week's target is fixed up front.
 */
export function weeklyTargets(spec: GoalSpec, nWeeks: number, template = getTemplate(spec.templateId)): number[] {
  const weeks = Array.from({ length: nWeeks }, (_, i) => i);

  switch (template.type) {
    case 'frequency':
    case 'habit':
    case 'reduce':
      return weeks.map(() => spec.target);

    case 'cumulative': {
      const avg = spec.target / nWeeks;
      const plan = spec.plan ?? defaultPlan(spec, nWeeks);
      if (plan === 'steady' || nWeeks === 1) return weeks.map(() => round2(avg));
      // Linear ramp: week 1 starts halfway between baseline and the average,
      // and the season still sums to the target.
      const w1 = Math.min((spec.baseline + avg) / 2, avg);
      const wN = 2 * avg - w1;
      return weeks.map((k) => round2(w1 + ((wN - w1) * k) / (nWeeks - 1)));
    }

    case 'progressive':
      // Linear steps from baseline to target, hitting target in the final week.
      return weeks.map((k) => round2(spec.baseline + ((spec.target - spec.baseline) * (k + 1)) / nWeeks));

    case 'outcome':
      // The weekly *change* expected (always positive, in the goal's direction).
      return weeks.map(() => round2(Math.abs(spec.target - spec.baseline) / nWeeks));
  }
}

// ── Validation ───────────────────────────────────────────────────────────────

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const inRange = (v: number, t: GoalTemplate) => v >= t.range.min && v <= t.range.max;

export function validateGoal(spec: GoalSpec, nWeeks: number): ValidationResult {
  const t = getTemplate(spec.templateId);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(spec.baseline) || !Number.isFinite(spec.target)) {
    return { errors: ['Enter a number for both your current level and your goal.'], warnings };
  }
  if (spec.baseline < 0 || spec.target < 0) errors.push('Values can’t be negative.');

  switch (t.type) {
    case 'frequency':
    case 'habit':
      if (!inRange(spec.target, t)) errors.push(`Weekly goal must be between ${t.range.min} and ${t.range.max}.`);
      if (spec.baseline > t.range.max) errors.push(`Current level can’t be more than ${t.range.max}.`);
      if (t.threshold && spec.threshold !== undefined) {
        const r = t.threshold.range;
        if (spec.threshold < r.min || spec.threshold > r.max) {
          errors.push(`${t.threshold.label} must be between ${r.min} and ${r.max}.`);
        }
      }
      break;

    case 'reduce':
      if (!inRange(spec.target, t)) errors.push(`Weekly limit must be between ${t.range.min} and ${t.range.max}.`);
      if (spec.target >= spec.baseline) errors.push('Your limit has to be lower than what you do now.');
      break;

    case 'cumulative': {
      const avg = spec.target / nWeeks;
      if (avg < t.range.min || avg > t.range.max) {
        errors.push(`That's ${round2(avg)} ${t.unit}/week. It needs to be between ${t.range.min} and ${t.range.max}.`);
      }
      break;
    }

    case 'progressive': {
      if (!inRange(spec.target, t) || !inRange(spec.baseline, t)) {
        errors.push(`Values must be between ${t.range.min} and ${t.range.max}.`);
      }
      const improves = t.direction === 'up' ? spec.target > spec.baseline : spec.target < spec.baseline;
      if (!improves) errors.push(t.direction === 'up' ? 'Your goal has to be higher than today.' : 'Your goal time has to be faster than today.');
      break;
    }

    case 'outcome': {
      if (!inRange(spec.target, t) || !inRange(spec.baseline, t)) {
        errors.push(`Values must be between ${t.range.min} and ${t.range.max}.`);
      }
      const delta = spec.target - spec.baseline;
      const rightWay = t.direction === 'down' ? delta < 0 : delta > 0;
      if (!rightWay) errors.push(t.direction === 'down' ? 'Your goal has to be lower than your start.' : 'Your goal has to be higher than your start.');
      const rate = Math.abs(delta) / nWeeks;
      if (t.maxWeeklyRate !== undefined && rate > t.maxWeeklyRate + 1e-9) {
        const maxTotal = round2(t.maxWeeklyRate * nWeeks);
        errors.push(
          `That's ${round2(rate)} ${t.unit}/week. The safe max is ${t.maxWeeklyRate} ${t.unit}/week (${maxTotal} ${t.unit} over ${nWeeks} weeks).`,
        );
      }
      break;
    }
  }

  if (errors.length === 0 && difficulty(spec, nWeeks).belowBaseline) {
    warnings.push('This goal is easier than what you already do. Your league may challenge it.');
  }
  return { errors, warnings };
}

/**
 * Rules for a member's full goal set for a season.
 * An outcome goal must be paired with at least 2 behavior goals.
 */
export function validateGoalSet(specs: GoalSpec[], maxGoals = 5, minGoals = 3): string[] {
  const errors: string[] = [];
  if (specs.length < minGoals) errors.push(`Pick at least ${minGoals} goals.`);
  if (specs.length > maxGoals) errors.push(`Pick at most ${maxGoals} goals.`);
  const types = specs.map((s) => getTemplate(s.templateId).type);
  const outcomes = types.filter((t) => t === 'outcome').length;
  if (outcomes > 1) errors.push('Only one body-measurement goal per season.');
  if (outcomes === 1 && types.filter((t) => BEHAVIOR_TYPES.includes(t)).length < 2) {
    errors.push('A body-measurement goal needs at least 2 activity or habit goals alongside it.');
  }
  const ids = specs.map((s) => s.templateId);
  if (new Set(ids).size !== ids.length) errors.push('Each goal template can only be used once.');
  return errors;
}

// ── Difficulty ───────────────────────────────────────────────────────────────

export const TIER_MULTIPLIER: Record<Tier, number> = {
  maintain: 1.0,
  push: 1.15,
  stretch: 1.3,
  beast: 1.5,
};

export const TIER_LABEL: Record<Tier, string> = {
  maintain: 'Maintain',
  push: 'Push',
  stretch: 'Stretch',
  beast: 'Beast',
};

/** Stretch thresholds: <10% maintain, <35% push, <75% stretch, else beast. */
export function tierForStretch(stretch: number): Tier {
  if (stretch < 0.1) return 'maintain';
  if (stretch < 0.35) return 'push';
  if (stretch < 0.75) return 'stretch';
  return 'beast';
}

/**
 * Outcome goals are scored by rate relative to the template's safe max, and
 * top out at 1.30× so choosing the fastest allowed rate is never optimal.
 */
function outcomeTier(rate: number, maxRate: number): Tier {
  const frac = rate / maxRate;
  if (frac <= 0.25 + 1e-9) return 'maintain';
  if (frac <= 0.5 + 1e-9) return 'push';
  return 'stretch';
}

export function difficulty(spec: GoalSpec, nWeeks: number, template = getTemplate(spec.templateId)): Difficulty {
  const t = template;
  const floor = (b: number) => Math.max(b, t.stretchFloor);
  let stretch: number;

  switch (t.type) {
    case 'frequency':
    case 'habit':
      stretch = (spec.target - spec.baseline) / floor(spec.baseline);
      break;
    case 'cumulative':
      stretch = (spec.target / nWeeks - spec.baseline) / floor(spec.baseline);
      break;
    case 'reduce':
      stretch = (spec.baseline - spec.target) / floor(spec.baseline);
      break;
    case 'progressive': {
      const gain = t.direction === 'up' ? spec.target - spec.baseline : spec.baseline - spec.target;
      stretch = (gain / floor(spec.baseline)) * (t.stretchScale ?? 1);
      break;
    }
    case 'outcome': {
      const rate = Math.abs(spec.target - spec.baseline) / nWeeks;
      const tier = outcomeTier(rate, t.maxWeeklyRate ?? 1);
      return { stretch: round2(rate / (t.maxWeeklyRate ?? 1)), tier, multiplier: TIER_MULTIPLIER[tier], belowBaseline: false };
    }
  }

  const tier = tierForStretch(stretch);
  return { stretch: round2(stretch), tier, multiplier: TIER_MULTIPLIER[tier], belowBaseline: stretch < 0 };
}
