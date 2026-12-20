import type { GoalTemplate } from '../core';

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
