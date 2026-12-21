import { useMemo, useState, type ReactNode } from 'react';
import {
  MAX_SEASON_WEEKS,
  MIN_SEASON_WEEKS,
  TIER_LABEL,
  TIER_MULTIPLIER,
  TIER_ORDER,
  allowedTiers,
  defaultPlan,
  maxGoalScore,
  difficulty,
  validateGoal,
  weeklyTargets,
  type ApprovalState,
  type CumulativePlan,
  type GoalSpec,
  type GoalTemplate,
  type Tier,
} from '../core';
import { formatValue, parseDuration } from '../lib/format';
import { Card, ErrorText, Field } from './ui';

const TIER_STYLE: Record<Tier, string> = {
  maintain: 'bg-white/10 text-ink-200',
  push: 'bg-sky-400/15 text-sky-300',
  stretch: 'bg-violet-400/15 text-violet-300',
  beast: 'bg-orange-400/15 text-orange-300',
};

export type TierMark = 'voted' | 'raised' | 'lowered';
const MARK: Record<TierMark, [string, string]> = {
  voted: ['🗳', 'Set by league vote'],
  raised: ['↑', 'Raised by the commissioner'],
  lowered: ['↓', 'Lowered by the commissioner'],
};

export function TierBadge({ tier, multiplier, mark, showMax }: { tier: Tier; multiplier?: number; mark?: TierMark; showMax?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-black ${TIER_STYLE[tier]}`}>
      {TIER_LABEL[tier]}
      {multiplier !== undefined && <span className="font-semibold opacity-80">{multiplier.toFixed(2)}×</span>}
      {showMax && <span className="font-semibold opacity-80">· max {maxGoalScore(tier)}</span>}
      {mark && <span title={MARK[mark][1]}>{MARK[mark][0]}</span>}
    </span>
  );
}

/**
 * The four tiers side by side with their multiplier and max weekly points, so
 * it's obvious harder goals can earn more. With `onPick` it's a tier picker.
 */
export function TierLadder({
  current,
  marker,
  allowed = TIER_ORDER,
  onPick,
  counts,
}: {
  /** Highlighted tier. */
  current?: Tier;
  /** Small caption under a tier, e.g. "calc". */
  marker?: Partial<Record<Tier, string>>;
  allowed?: Tier[];
  onPick?: (t: Tier) => void;
  /** Vote counts per tier. */
  counts?: Partial<Record<Tier, number>>;
}) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {TIER_ORDER.map((t) => {
        const ok = allowed.includes(t);
        const on = t === current;
        const cls = `rounded-xl px-1 py-2 text-center border transition ${
          on ? `${TIER_STYLE[t]} border-current` : 'border-white/5 bg-white/[0.03] text-ink-300'
        } ${ok ? '' : 'opacity-30'}`;
        const body = (
          <>
            <p className="text-[11px] font-black uppercase tracking-wide">{TIER_LABEL[t]}</p>
            <p className="text-lg font-black leading-tight">{maxGoalScore(t)}</p>
            <p className="text-[10px] opacity-80">max pts · {TIER_MULTIPLIER[t].toFixed(2)}×</p>
            {(marker?.[t] || counts?.[t]) && (
              <p className="text-[10px] font-semibold mt-0.5">
                {[marker?.[t], counts?.[t] ? `🗳 ${counts[t]}` : ''].filter(Boolean).join(' · ')}
              </p>
            )}
          </>
        );
        return onPick ? (
          <button key={t} type="button" disabled={!ok} className={cls} onClick={() => onPick(t)} aria-pressed={on}>
            {body}
          </button>
        ) : (
          <div key={t} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

const STATUS_STYLE: Record<ApprovalState, [string, string]> = {
  approved: ['bg-lime-300/15 text-lime-300', '✓ Approved'],
  pending: ['bg-white/10 text-ink-300', 'Awaiting review'],
  challenged: ['bg-red-500/15 text-red-300', '🚩 Challenged'],
};

export function StatusChip({ state }: { state: ApprovalState }) {
  const [cls, label] = STATUS_STYLE[state];
  return <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-bold ${cls}`}>{label}</span>;
}

function parse(t: GoalTemplate, text: string): number {
  if (text.trim() === '') return NaN;
  return t.format === 'duration' ? parseDuration(text) : Number(text);
}

const show = (t: GoalTemplate, n: number) => (t.format === 'duration' ? formatValue(t, n) : String(n));

/** Sensible starting values so the preview is interesting immediately. */
function defaults(t: GoalTemplate, nWeeks: number): { baseline: string; target: string } {
  const snap = (n: number) => Math.round(n / t.range.step) * t.range.step;
  switch (t.type) {
    case 'frequency':
    case 'habit':
      return { baseline: '2', target: String(Math.min(4, t.range.max)) };
    case 'reduce':
      return { baseline: String(Math.max(4, Math.round(t.range.max / 4))), target: String(Math.max(1, Math.round(t.range.max / 8))) };
    case 'cumulative': {
      const base = snap(Math.max(t.stretchFloor, t.range.min));
      return { baseline: String(base), target: String(snap(base * 1.5) * nWeeks) };
    }
    case 'progressive': {
      const base =
        t.format === 'duration' && t.direction === 'down'
          ? snap(t.range.min * 2.5) // race times: well above the fastest allowed
          : t.format === 'duration'
            ? 60 // holds: 1 minute
            : snap(Math.max(t.range.max * 0.25, t.range.min));
      const target =
        t.direction === 'up' ? Math.max(snap(base * 1.15), base + t.range.step) : Math.min(snap(base * 0.92), base - t.range.step);
      return { baseline: show(t, base), target: show(t, target) };
    }
    case 'outcome': {
      const base = t.id === 'body_fat' ? 25 : t.id === 'waist' ? 36 : 200;
      const delta = (t.maxWeeklyRate ?? 1) * 0.75 * nWeeks;
      return { baseline: String(base), target: String(snap(t.direction === 'down' ? base - delta : base + delta)) };
    }
  }
}

export interface GoalFormProps {
  template: GoalTemplate;
  nWeeks: number;
  /** Pre-fill from an existing goal. */
  initial?: GoalSpec;
  /** When given, shows a season-length slider (goal lab). */
  onWeeksChange?: (n: number) => void;
  /** Extra problems to show (e.g. goal-set rules). */
  extraErrors?: string[];
  /** Rendered under the preview, given the current spec and whether it's valid. */
  footer?: (spec: GoalSpec, valid: boolean) => ReactNode;
}

export function GoalForm({ template: t, nWeeks, initial, onWeeksChange, extraErrors = [], footer }: GoalFormProps) {
  const init = useMemo(
    () => (initial ? { baseline: show(t, initial.baseline), target: show(t, initial.target) } : defaults(t, nWeeks)),
    // Only on first render: later season-length changes shouldn't wipe edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );
  const [baseline, setBaseline] = useState(init.baseline);
  const [target, setTarget] = useState(init.target);
  const [threshold, setThreshold] = useState(t.threshold ? String(initial?.threshold ?? t.threshold.default) : '');
  const [plan, setPlan] = useState<CumulativePlan | 'auto'>(initial?.plan ?? 'auto');

  const spec: GoalSpec = {
    templateId: t.id,
    baseline: parse(t, baseline),
    target: parse(t, target),
    threshold: t.threshold ? Number(threshold) : undefined,
    plan: t.type === 'cumulative' && plan !== 'auto' ? plan : undefined,
  };
  const { errors, warnings } = validateGoal(spec, nWeeks);
  const ok = errors.length === 0;
  const diff = ok ? difficulty(spec, nWeeks) : null;
  const weeks = ok ? weeklyTargets(spec, nWeeks) : [];
  const maxWeek = Math.max(...weeks, 0);
  const effectivePlan = t.type === 'cumulative' && ok ? (spec.plan ?? defaultPlan(spec, nWeeks)) : null;
  const isDuration = t.format === 'duration';

  const unitLabel = t.type === 'habit' ? 'days/week' : t.type === 'cumulative' ? t.unit : isDuration ? 'm:ss' : t.unit;
  const weekLabel = (v: number) => {
    if (t.type === 'outcome') return `${t.direction === 'down' ? '−' : '+'}${formatValue(t, v)} ${t.unit}`;
    if (t.type === 'habit') return `${v} days`;
    if (t.type === 'reduce') return `≤ ${formatValue(t, v)}`;
    return formatValue(t, v);
  };

  return (
    <div className="space-y-5">
      <p className="text-ink-300 text-sm">{t.description}</p>

      <Card className="space-y-4">
        {onWeeksChange && (
          <div>
            <span className="block text-sm font-semibold text-ink-300 mb-1.5">Season length: {nWeeks} weeks</span>
            <input
              type="range"
              min={MIN_SEASON_WEEKS}
              max={MAX_SEASON_WEEKS}
              value={nWeeks}
              onChange={(e) => onWeeksChange(Number(e.target.value))}
              className="w-full accent-lime-300"
              aria-label="Season length in weeks"
            />
          </div>
        )}

        {t.threshold && (
          <Field
            label={t.threshold.label}
            inputMode="decimal"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            hint={`A day counts if you’re ${t.threshold.direction === 'up' ? 'at or above' : 'at or under'} this.`}
          />
        )}

        <Field
          label={`${t.baselinePrompt} (${t.type === 'cumulative' ? `${t.unit}/week` : unitLabel})`}
          inputMode={isDuration ? 'text' : 'decimal'}
          value={baseline}
          onChange={(e) => setBaseline(e.target.value)}
          hint="Be honest: your league sees this, and your multiplier depends on it."
        />
        <Field
          label={`${t.targetPrompt} (${unitLabel})`}
          inputMode={isDuration ? 'text' : 'decimal'}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          hint={
            t.type === 'cumulative' && Number.isFinite(spec.target)
              ? `≈ ${formatValue(t, spec.target / nWeeks)} ${t.unit}/week on average over ${nWeeks} weeks`
              : t.type === 'outcome'
                ? `Max ${t.maxWeeklyRate} ${t.unit}/week = ${formatValue(t, (t.maxWeeklyRate ?? 0) * nWeeks)} ${t.unit} over ${nWeeks} weeks`
                : undefined
          }
        />

        {t.type === 'cumulative' && (
          <div>
            <span className="block text-sm font-semibold text-ink-300 mb-1.5">Weekly plan</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/5">
              {(['auto', 'steady', 'ramp'] as const).map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPlan(p)}
                  className={`h-9 rounded-lg text-sm font-semibold capitalize ${plan === p ? 'bg-white/10 text-white' : 'text-ink-400'}`}
                >
                  {p === 'auto' && effectivePlan ? `Auto (${effectivePlan})` : p}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {[...errors, ...extraErrors].map((e) => (
        <ErrorText key={e}>{e}</ErrorText>
      ))}
      {warnings.map((w) => (
        <p key={w} className="text-sm text-amber-200 bg-amber-400/10 rounded-lg px-3 py-2">
          {w}
        </p>
      ))}

      {diff && (
        <Card className="space-y-3">
          <div className="flex items-center gap-4">
            <TierBadge tier={diff.tier} />
            <div className="flex-1">
              <p className="font-bold">
                {diff.multiplier.toFixed(2)}× points · up to {maxGoalScore(diff.tier)} a week
              </p>
              <p className="text-xs text-ink-400">
                {t.type === 'outcome'
                  ? `${Math.round(diff.stretch * 100)}% of the safe max rate`
                  : `${Math.round(diff.stretch * 100)}% stretch over your current level`}
              </p>
            </div>
          </div>
          <TierLadder current={diff.tier} allowed={allowedTiers(spec)} />
          <p className="text-xs text-ink-400">
            Harder goals can score more: a Beast goal is worth up to {maxGoalScore('beast')} points a week, a Maintain goal {maxGoalScore('maintain')}.
            {t.type === 'outcome' && ' Body-measurement goals top out at Stretch.'}
            {' '}The league can vote a goal up or down a tier during the draft.
          </p>
        </Card>
      )}

      {ok && (
        <Card>
          <p className="font-bold mb-3">Weekly targets</p>
          <WeeklyBars weeks={weeks} max={maxWeek} label={weekLabel} />
          <p className="text-xs text-ink-400 mt-3">
            Score each week = % of target hit (0 under 25%, max 120%) × {diff?.multiplier.toFixed(2)}{diff && ` = up to ${maxGoalScore(diff.tier)} points`}.
          </p>
        </Card>
      )}

      {footer?.(spec, ok && extraErrors.length === 0)}
    </div>
  );
}

export function WeeklyBars({ weeks, max, label }: { weeks: number[]; max: number; label: (v: number) => string }) {
  return (
    <ul className="space-y-1.5">
      {weeks.map((v, i) => (
        <li key={i} className="flex items-center gap-3 text-sm">
          <span className="w-12 text-ink-400 shrink-0">Wk {i + 1}</span>
          <span className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
            <span className="block h-full rounded-full bg-lime-300/80" style={{ width: `${max > 0 ? Math.max(4, (v / max) * 100) : 0}%` }} />
          </span>
          <span className="w-24 text-right font-semibold tabular-nums">{label(v)}</span>
        </li>
      ))}
    </ul>
  );
}

export { MIN_SEASON_WEEKS, MAX_SEASON_WEEKS };
