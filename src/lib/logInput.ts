import { MIN_WEIGH_INS, type GoalSpec, type GoalTemplate, type GoalWeekScore } from '../core';
import { formatDuration, formatNumber, formatValue, parseDuration } from './format';

/** How a single log entry is entered for a goal. */
export interface LogInput {
  /** 'check' = one tap, value 1. 'count' = stepper. 'number' = decimal. 'duration' = m:ss. */
  kind: 'check' | 'count' | 'number' | 'duration';
  label: string;
  unit: string;
  initial: number;
  /** Reduce goals: offer a one-tap "none today" (value 0). */
  allowZero: boolean;
}

export function logInput(t: GoalTemplate, s: GoalSpec): LogInput {
  switch (t.type) {
    case 'frequency':
      return { kind: 'count', label: `How many ${t.unit}?`, unit: t.unit, initial: 1, allowZero: false };
    case 'cumulative':
      return { kind: 'number', label: `How many ${t.unit}?`, unit: t.unit, initial: NaN, allowZero: false };
    case 'habit':
      return t.threshold
        ? { kind: 'number', label: t.threshold.label, unit: t.threshold.unit, initial: s.threshold ?? t.threshold.default, allowZero: true }
        : { kind: 'check', label: 'Did it today?', unit: '', initial: 1, allowZero: false };
    case 'reduce':
      return { kind: 'count', label: `How many ${t.unit}?`, unit: t.unit, initial: 1, allowZero: true };
    case 'progressive':
      return t.format === 'duration'
        ? { kind: 'duration', label: 'Your time', unit: '', initial: NaN, allowZero: false }
        : { kind: 'number', label: `Your best (${t.unit})`, unit: t.unit, initial: NaN, allowZero: false };
    case 'outcome':
      return { kind: 'number', label: `Weigh-in (${t.unit})`, unit: t.unit, initial: NaN, allowZero: false };
  }
}

/** How one log entry reads in a list ("3.1 miles", "7:45", "✓"). */
export function formatLog(t: GoalTemplate, value: number): string {
  if (t.type === 'habit' && !t.threshold) return '✓ Done';
  if (t.type === 'habit' && t.threshold) return `${formatNumber(value)} ${t.threshold.unit}`;
  if (t.format === 'duration') return formatValue(t, value);
  return `${formatNumber(value)} ${unitFor(t.unit, value)}`;
}

/** "workouts" → "workout" for exactly 1. */
export const unitFor = (unit: string, n: number) => (n === 1 && unit.endsWith('s') && !unit.endsWith('ss') ? unit.slice(0, -1) : unit);

/** One-line progress for a goal this week ("12 / 20 miles", "3 of 5 days"). */
export function progressText(t: GoalTemplate, g: GoalWeekScore, logCount: number): string {
  const v = (n: number) => (t.format === 'duration' ? formatValue(t, n) : formatNumber(Math.round(n * 10) / 10));
  const has = Number.isFinite(g.actual);
  switch (t.type) {
    case 'frequency':
    case 'cumulative':
      return `${v(g.actual)} / ${v(g.weekTarget)} ${t.unit}`;
    case 'habit':
      return `${g.actual} / ${formatNumber(g.weekTarget)} days`;
    case 'reduce':
      return has ? `${v(g.actual)} ${t.unit} · limit ${v(g.weekTarget)}` : `Log your week (even 0) · limit ${v(g.weekTarget)}`;
    case 'progressive':
      return has ? `Best ${v(g.actual)} · aim ${v(g.weekTarget)}` : `Aim for ${v(g.weekTarget)}${t.format === 'duration' ? '' : ` ${t.unit}`}`;
    case 'outcome':
      return logCount < MIN_WEIGH_INS
        ? `${logCount} / ${MIN_WEIGH_INS} weigh-ins needed`
        : `Avg ${formatNumber(Math.round(g.actual * 10) / 10)} ${t.unit} · aim ${t.direction === 'down' ? '−' : '+'}${formatNumber(g.weekTarget)}/wk`;
  }
}

/** Parse the text in a log input. NaN when invalid. */
export function parseLogValue(input: LogInput, text: string): number {
  if (input.kind === 'check') return 1;
  if (input.kind === 'duration') {
    const v = parseDuration(text);
    return text.trim() && v >= 0 ? v : NaN;
  }
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function valueText(input: LogInput, value: number): string {
  if (!Number.isFinite(value)) return '';
  if (input.kind === 'duration') return formatDuration(value);
  return String(value);
}
