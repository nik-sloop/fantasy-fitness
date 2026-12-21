import { Link } from 'react-router';
import { getTemplate, PCT_CAP, PCT_FLOOR, playoffRounds, type GoalWeekScore } from '../core';
import { progressText } from '../lib/logInput';
import type { LeagueData } from '../lib/useLeague';
import { Avatar } from './ui';

/** Score with one decimal, or a dash. */
export const fmtScore = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toFixed(1));

/** Completion bar: 100% at the tick, overflow to the 120% cap shown brighter. */
export function PctBar({ pct, rawPct }: { pct: number; rawPct: number }) {
  const width = Math.min(rawPct, PCT_CAP) / PCT_CAP;
  const color = rawPct >= 100 ? 'bg-lime-300' : rawPct >= PCT_FLOOR ? 'bg-sky-400' : 'bg-ink-500';
  return (
    <div className="relative h-2 rounded-full bg-white/10 overflow-hidden" aria-label={`${Math.round(pct)}%`}>
      <div className={`absolute inset-y-0 left-0 rounded-full ${color}`} style={{ width: `${width * 100}%` }} />
      <div className="absolute inset-y-0 w-px bg-white/40" style={{ left: `${(100 / PCT_CAP) * 100}%` }} />
    </div>
  );
}

/** One goal's progress this week. */
export function GoalProgress({
  templateId,
  g,
  logCount,
  to,
  compact,
}: {
  templateId: string;
  g: GoalWeekScore;
  logCount: number;
  to?: string;
  compact?: boolean;
}) {
  const t = getTemplate(templateId);
  const body = (
    <div className="flex items-center gap-3">
      <span className={compact ? 'text-lg w-6 text-center' : 'text-2xl w-8 text-center'}>{t.emoji}</span>
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className={`font-semibold truncate ${compact ? 'text-sm' : ''}`}>{t.name}</p>
          <p className="text-sm font-bold tabular-nums shrink-0">
            {fmtScore(g.score)}
            <span className="text-[11px] font-semibold text-ink-400"> / {Math.round(PCT_CAP * g.multiplier)}</span>
          </p>
        </div>
        <PctBar pct={g.pct} rawPct={g.rawPct} />
        <p className="text-xs text-ink-400 flex justify-between gap-2">
          <span className="truncate">{progressText(t, g, logCount)}</span>
          <span className="shrink-0 tabular-nums">
            {Math.round(g.pct)}%{g.multiplier !== 1 && ` × ${g.multiplier}`}
          </span>
        </p>
      </div>
      {to && <span className="text-lime-300 font-bold text-sm shrink-0">+ Log</span>}
    </div>
  );
  return to ? (
    <Link to={to} className="block rounded-xl px-1 py-2 active:bg-white/5">
      {body}
    </Link>
  ) : (
    <div className="px-1 py-2">{body}</div>
  );
}

/** Name + avatar for a member, or the league median. */
export function Who({ data, id, align = 'left' }: { data: LeagueData; id: string | null; align?: 'left' | 'right' }) {
  const m = id ? data.memberById.get(id) : undefined;
  const name = id ? (m?.profile?.display_name ?? 'Unknown') : 'League median';
  return (
    <div className={`flex items-center gap-2 min-w-0 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <Avatar emoji={id ? (m?.profile?.avatar_emoji ?? '💪') : '📊'} />
      <p className="font-semibold truncate">
        {name}
        {id === data.me && <span className="text-ink-400 font-normal"> (you)</span>}
      </p>
    </div>
  );
}

/** "Week 3", "Semifinals", "Final". */
export function weekName(season: { n_weeks: number; playoff_size: number }, w: number): string {
  if (w < season.n_weeks) return `Week ${w + 1}`;
  const rounds = playoffRounds(season.playoff_size);
  const fromEnd = rounds - (w - season.n_weeks);
  return fromEnd === 1 ? 'Final' : fromEnd === 2 ? 'Semifinals' : 'Quarterfinals';
}
