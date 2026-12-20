import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { Card, ErrorText, Field, Screen } from '../components/ui';
import {
  MAX_SEASON_WEEKS,
  MIN_SEASON_WEEKS,
  TIER_LABEL,
  defaultPlan,
  difficulty,
  findTemplate,
  validateGoal,
  weeklyTargets,
  type CumulativePlan,
  type GoalSpec,
  type GoalTemplate,
  type Tier,
} from '../core';
import { formatValue, parseDuration } from '../lib/format';

const TIER_STYLE: Record<Tier, string> = {
  maintain: 'bg-white/10 text-ink-200',
  push: 'bg-sky-400/15 text-sky-300',
  stretch: 'bg-violet-400/15 text-violet-300',
  beast: 'bg-orange-400/15 text-orange-300',
};

function parse(t: GoalTemplate, text: string): number {
  if (text.trim() === '') return NaN;
  return t.format === 'duration' ? parseDuration(text) : Number(text);
}

/** Sensible starting values so the preview is interesting immediately. */
function defaults(t: GoalTemplate, nWeeks: number): { baseline: string; target: string } {
  const show = (n: number) => (t.format === 'duration' ? formatValue(t, n) : String(n));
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
      return { baseline: show(base), target: show(target) };
    }
    case 'outcome': {
      const base = t.id === 'body_fat' ? 25 : t.id === 'waist' ? 36 : 200;
      const delta = (t.maxWeeklyRate ?? 1) * 0.75 * nWeeks;
      return { baseline: String(base), target: String(snap(t.direction === 'down' ? base - delta : base + delta)) };
    }
  }
}

export default function GoalLab() {
  const { templateId = '' } = useParams();
  const t = findTemplate(templateId);
  if (!t) {
    return (
      <Screen title="Goal" back="/goals">
        <ErrorText>Unknown goal.</ErrorText>
      </Screen>
    );
  }
  return <Lab key={t.id} t={t} />;
}

function Lab({ t }: { t: GoalTemplate }) {
  const [nWeeks, setNWeeks] = useState(10);
  const init = useMemo(() => defaults(t, 10), [t]);
  const [baseline, setBaseline] = useState(init.baseline);
  const [target, setTarget] = useState(init.target);
  const [threshold, setThreshold] = useState(t.threshold ? String(t.threshold.default) : '');
  const [plan, setPlan] = useState<CumulativePlan | 'auto'>('auto');

  const spec: GoalSpec = {
    templateId: t.id,
    baseline: parse(t, baseline),
    target: parse(t, target),
    threshold: t.threshold ? Number(threshold) : undefined,
    plan: plan === 'auto' ? undefined : plan,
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
    <Screen title={`${t.emoji} ${t.name}`} back="/goals">
      <div className="space-y-5">
        <p className="text-ink-300 text-sm">{t.description}</p>

        <Card className="space-y-4">
          <div>
            <span className="block text-sm font-semibold text-ink-300 mb-1.5">Season length: {nWeeks} weeks</span>
            <input
              type="range"
              min={MIN_SEASON_WEEKS}
              max={MAX_SEASON_WEEKS}
              value={nWeeks}
              onChange={(e) => setNWeeks(Number(e.target.value))}
              className="w-full accent-lime-300"
            />
          </div>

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
          />
          <Field
            label={`${t.targetPrompt} (${unitLabel})`}
            inputMode={isDuration ? 'text' : 'decimal'}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            hint={
              t.type === 'cumulative' && Number.isFinite(spec.target)
                ? `≈ ${formatValue(t, spec.target / nWeeks)} ${t.unit}/week on average`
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

        {errors.map((e) => (
          <ErrorText key={e}>{e}</ErrorText>
        ))}
        {warnings.map((w) => (
          <p key={w} className="text-sm text-amber-200 bg-amber-400/10 rounded-lg px-3 py-2">
            {w}
          </p>
        ))}

        {diff && (
          <Card className="flex items-center gap-4">
            <span className={`px-3 py-1.5 rounded-lg font-black text-sm ${TIER_STYLE[diff.tier]}`}>{TIER_LABEL[diff.tier]}</span>
            <div className="flex-1">
              <p className="font-bold">{diff.multiplier.toFixed(2)}× points</p>
              <p className="text-xs text-ink-400">
                {t.type === 'outcome'
                  ? `${Math.round(diff.stretch * 100)}% of the safe max rate`
                  : `${Math.round(diff.stretch * 100)}% stretch over your current level`}
              </p>
            </div>
          </Card>
        )}

        {ok && (
          <Card>
            <p className="font-bold mb-3">Weekly targets</p>
            <ul className="space-y-1.5">
              {weeks.map((v, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="w-12 text-ink-400 shrink-0">Wk {i + 1}</span>
                  <span className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
                    <span
                      className="block h-full rounded-full bg-lime-300/80"
                      style={{ width: `${maxWeek > 0 ? Math.max(4, (v / maxWeek) * 100) : 0}%` }}
                    />
                  </span>
                  <span className="w-24 text-right font-semibold tabular-nums">{weekLabel(v)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-ink-400 mt-3">
              Score each week = % of target hit (0 under 25%, max 120%) × {diff?.multiplier.toFixed(2)}.
            </p>
          </Card>
        )}
      </div>
    </Screen>
  );
}
