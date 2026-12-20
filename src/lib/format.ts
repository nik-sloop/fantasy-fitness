import type { GoalSpec, GoalTemplate } from '../core';

/** 1530 → "25:30" */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '–';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "25:30" or "1:02:03" → seconds. Plain numbers are treated as minutes. */
export function parseDuration(text: string): number {
  const parts = text.trim().split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return NaN;
  if (parts.length === 1) return parts[0] * 60;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '–';
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function formatValue(t: GoalTemplate, n: number): string {
  return t.format === 'duration' ? formatDuration(n) : formatNumber(n);
}

/** One-line summary of a goal for lists and review cards. */
export function describeGoal(t: GoalTemplate, s: GoalSpec, nWeeks: number): { headline: string; detail: string } {
  const v = (n: number) => formatValue(t, n);
  switch (t.type) {
    case 'frequency':
      return { headline: `${v(s.target)} ${t.unit}/week`, detail: `Now: ${v(s.baseline)}/week` };
    case 'habit': {
      const th = t.threshold;
      const thr = th ? ` (${th.direction === 'up' ? '≥' : '≤'} ${formatNumber(s.threshold ?? th.default)} ${th.unit})` : '';
      return { headline: `${v(s.target)} days/week${thr}`, detail: `Now: ${v(s.baseline)} days/week` };
    }
    case 'cumulative':
      return {
        headline: `${v(s.target)} ${t.unit} this season`,
        detail: `≈ ${v(s.target / nWeeks)}/week · now ${v(s.baseline)}/week`,
      };
    case 'reduce':
      return { headline: `≤ ${v(s.target)} ${t.unit}/week`, detail: `Now: ${v(s.baseline)}/week` };
    case 'progressive':
      return { headline: `${v(s.baseline)} → ${v(s.target)}${t.format === 'duration' ? '' : ` ${t.unit}`}`, detail: 'Start → end of season' };
    case 'outcome':
      return {
        headline: `${v(s.baseline)} → ${v(s.target)} ${t.unit}`,
        detail: `${formatNumber(Math.abs(s.target - s.baseline) / nWeeks)} ${t.unit}/week`,
      };
  }
}
