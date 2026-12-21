import { useState, type ReactNode } from 'react';
import { getTemplate, maxGoalScore, TIER_LABEL, TIER_ORDER, weeklyTargets } from '../core';
import { describeGoal, formatValue } from '../lib/format';
import { goalSpec } from '../lib/season';
import type { GoalView, LeagueData } from '../lib/useLeague';
import { StatusChip, TierBadge, WeeklyBars, type TierMark } from './GoalForm';
import { Card } from './ui';

/** A drafted goal: summary, tier, approval state, and who said what. */
export function GoalCard({
  goal,
  data,
  children,
  showReviews = true,
  challengeAction,
}: {
  goal: GoalView;
  data: LeagueData;
  children?: ReactNode;
  showReviews?: boolean;
  /** Extra control under an open challenge (commissioner: dismiss). */
  challengeAction?: (reviewerId: string, dismissed: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const t = getTemplate(goal.template_id);
  const nWeeks = data.season?.n_weeks ?? 10;
  const spec = goalSpec(goal);
  const { headline, detail } = describeGoal(t, spec, nWeeks);
  const name = (id: string) => data.memberById.get(id)?.profile?.display_name ?? 'Someone';
  const approvers = goal.reviews.filter((r) => r.verdict === 'approve');
  const challenges = goal.reviews.filter((r) => r.verdict === 'challenge');
  const weeks = open ? weeklyTargets(spec, nWeeks, t) : [];

  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="text-2xl w-8 text-center">{t.emoji}</span>
        <div className="flex-1 min-w-0">
          <p className="font-bold">{t.name}</p>
          <p className="text-sm">{headline}</p>
          <p className="text-xs text-ink-400">{detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <TierBadge tier={goal.difficulty.tier} multiplier={goal.difficulty.multiplier} mark={tierMark(goal)} showMax />
        {data.season?.status === 'draft' && <StatusChip state={goal.approval.state} />}
        {data.season?.status === 'draft' && goal.approval.state !== 'approved' && (
          <span className="text-xs text-ink-400">
            {goal.approval.approvals}/{goal.approval.needed} approvals
          </span>
        )}
        {goal.commish_approved && <span className="text-xs text-lime-300">Commissioner approved</span>}
        <button type="button" className="ml-auto text-xs font-semibold text-ink-300" onClick={() => setOpen(!open)}>
          {open ? 'Hide weeks' : 'Weekly targets'}
        </button>
      </div>

      {open && (
        <WeeklyBars
          weeks={weeks}
          max={Math.max(...weeks)}
          label={(v) =>
            t.type === 'outcome' ? `${t.direction === 'down' ? '−' : '+'}${formatValue(t, v)}` : t.type === 'reduce' ? `≤ ${formatValue(t, v)}` : formatValue(t, v)
          }
        />
      )}

      {showReviews && (approvers.length > 0 || challenges.length > 0) && (
        <div className="space-y-1.5 text-sm border-t border-white/5 pt-3">
          {approvers.length > 0 && (
            <p className="text-ink-300">
              👍{' '}
              {approvers
                .map((r) => name(r.reviewer_id) + (r.tier_vote && r.tier_vote !== goal.difficulty.naturalTier ? ` (${TIER_LABEL[r.tier_vote]})` : ''))
                .join(', ')}
            </p>
          )}
          {tierNote(goal) && <p className="text-xs text-ink-400">{tierNote(goal)}</p>}
          {challenges.map((r) => (
            <div key={r.reviewer_id} className={r.dismissed ? 'opacity-50' : ''}>
              <p>
                🚩 <span className="font-semibold">{name(r.reviewer_id)}</span>
                {r.dismissed && <span className="text-xs text-ink-400"> · dismissed by commissioner</span>}
              </p>
              <p className="text-ink-300 pl-6">“{r.comment}”</p>
              {challengeAction?.(r.reviewer_id, r.dismissed)}
            </div>
          ))}
        </div>
      )}

      {children}
    </Card>
  );
}

export function tierMark(goal: GoalView): TierMark | undefined {
  const d = goal.difficulty;
  if (d.source === 'voted') return 'voted';
  if (d.source === 'commissioner' && d.tier !== d.naturalTier)
    return TIER_ORDER.indexOf(d.tier) > TIER_ORDER.indexOf(d.naturalTier) ? 'raised' : 'lowered';
  return undefined;
}

/** One line on why a goal is at its tier, when it isn't simply the calculated one. */
export function tierNote(goal: GoalView): string | null {
  const d = goal.difficulty;
  const calc = `calculated ${TIER_LABEL[d.naturalTier]}`;
  if (d.source === 'commissioner' && d.tier !== d.naturalTier) return `Tier set to ${TIER_LABEL[d.tier]} by the commissioner (${calc}).`;
  if (d.source === 'voted') return `League voted ${TIER_LABEL[d.tier]} (${calc}) · max ${maxGoalScore(d.tier)} pts/week.`;
  return null;
}
