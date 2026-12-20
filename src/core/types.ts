// Core domain types. This folder must stay free of React/DOM/Supabase imports
// so it can be reused unchanged by the future Expo app.

export type GoalType =
  | 'frequency' // do X, N times a week
  | 'habit' // N days a week where a daily value meets a threshold (or a yes/no check)
  | 'cumulative' // accumulate a total over the season (miles, minutes…)
  | 'reduce' // keep a weekly total at or under a limit
  | 'progressive' // improve a measured performance (1RM, 5K time…)
  | 'outcome'; // change a body measurement (weight, waist…)

export type Category =
  | 'cardio'
  | 'strength'
  | 'activity'
  | 'recovery'
  | 'nutrition'
  | 'sleep'
  | 'mind'
  | 'reduce'
  | 'body';

/** 'up' = bigger numbers are better. */
export type Direction = 'up' | 'down';

export interface NumberRange {
  min: number;
  max: number;
  step: number;
}

export interface HabitThreshold {
  /** e.g. "Hours of sleep" */
  label: string;
  unit: string;
  default: number;
  range: NumberRange;
  /** 'up': day counts if total ≥ threshold. 'down': day counts if total ≤ threshold. */
  direction: Direction;
}

export interface GoalTemplate {
  id: string;
  name: string;
  emoji: string;
  category: Category;
  type: GoalType;
  description: string;
  /** Unit a single log entry records ("miles", "sessions", "lbs", "seconds"). */
  unit: string;
  direction: Direction;
  /** How values are shown. 'duration' = seconds shown as m:ss. */
  format?: 'number' | 'duration';
  /**
   * Allowed baseline/target values.
   *  - frequency / habit / reduce: per week (habit = days per week)
   *  - cumulative: weekly average (the season total is weekly × weeks)
   *  - progressive / outcome: the measured value itself
   */
  range: NumberRange;
  /** Habit only. Omit for a yes/no daily check. */
  threshold?: HabitThreshold;
  /** Stops a baseline of 0 producing infinite stretch. */
  stretchFloor: number;
  /** Multiplies raw stretch, for goals where small % changes are hard (lifts, race times). */
  stretchScale?: number;
  /** Outcome only: max allowed change per week (absolute units). */
  maxWeeklyRate?: number;
  /** Prompts shown in the goal form. */
  baselinePrompt: string;
  targetPrompt: string;
}

export type CumulativePlan = 'steady' | 'ramp';

/** What a member chooses when creating a goal. */
export interface GoalSpec {
  templateId: string;
  /** Current level (same units as template.range). Outcome: starting measurement. */
  baseline: number;
  /**
   * frequency / habit / reduce: weekly target.
   * cumulative: SEASON TOTAL.
   * progressive / outcome: end-of-season value.
   */
  target: number;
  /** Cumulative only. Defaults by heuristic (see breakdown.ts). */
  plan?: CumulativePlan;
  /** Habit only: the daily threshold (e.g. 7 hrs). Defaults to template.threshold.default. */
  threshold?: number;
}

export interface LogEntry {
  /** Local calendar date the activity counts for, 'YYYY-MM-DD'. */
  date: string;
  value: number;
}

export type Tier = 'maintain' | 'push' | 'stretch' | 'beast';

export interface Difficulty {
  /** Raw stretch ratio after scaling (0.2 = 20% harder than baseline). */
  stretch: number;
  tier: Tier;
  multiplier: number;
  /** True when the target is easier than the member's own baseline. */
  belowBaseline: boolean;
}
