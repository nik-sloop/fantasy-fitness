import { useState } from 'react';
import { GoalCard } from '../components/GoalCard';
import { LeagueLoader } from '../components/LeagueLoader';
import { Avatar, Button, Card, ErrorText, Screen } from '../components/ui';
import { allowedTiers, maxGoalScore, TIER_LABEL, TIER_ORDER, type Tier } from '../core';
import { TierLadder } from '../components/GoalForm';
import { goalSpec } from '../lib/season';
import { clearReview, commishApprove, commishSetTier, dismissChallenge, setReview } from '../lib/season';
import { tierVotes } from '../lib/useLeague';
import { errorMessage } from '../lib/supabase';
import type { GoalView, LeagueData } from '../lib/useLeague';

export default function Review() {
  return <LeagueLoader title="Review goals">{(data, reload) => <ReviewView data={data} reload={reload} />}</LeagueLoader>;
}

/** Goals of others that still need my verdict. */
export function awaitingMyReview(data: LeagueData): GoalView[] {
  return data.goals.filter((g) => g.user_id !== data.me && !g.myReview && g.approval.state !== 'approved');
}

function ReviewView({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const { league, season, members, me } = data;
  const [error, setError] = useState('');
  const back = `/league/${league.id}`;

  if (!season || season.status !== 'draft') {
    return (
      <Screen title="Review goals" back={back}>
        <ErrorText>{season ? 'The draft is over. The season has started.' : 'No goal draft is open.'}</ErrorText>
      </Screen>
    );
  }

  const act = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const others = members.filter((m) => m.user_id !== me);
  const waiting = awaitingMyReview(data).length;

  return (
    <Screen title="Review goals" back={back}>
      <div className="space-y-6">
        <Card>
          <p className="font-bold">{waiting > 0 ? `${waiting} goal${waiting === 1 ? '' : 's'} waiting for you` : 'You’re caught up 👌'}</p>
          <p className="text-sm text-ink-400 mt-1">
            👍 Approve a goal and vote on its tier: harder tiers are worth more (Maintain max 120 pts/week up to Beast max 180). The goal plays at the
            middle vote. 🚩 Challenge it if the baseline looks off. Say why so they can revise it.
          </p>
        </Card>
        <ErrorText>{error}</ErrorText>

        {others.map((m) => {
          const goals = data.goalsByUser.get(m.user_id) ?? [];
          const st = data.draftStatus.get(m.user_id);
          return (
            <section key={m.user_id} className="space-y-3">
              <div className="flex items-center gap-3">
                <Avatar emoji={m.profile?.avatar_emoji ?? '💪'} />
                <div className="flex-1">
                  <p className="font-bold">{m.profile?.display_name}</p>
                  <p className="text-xs text-ink-400">
                    {goals.length === 0 ? 'No goals yet' : `${st?.approvedCount ?? 0} of ${goals.length} approved`}
                    {st?.ready && ' · ✓ ready'}
                  </p>
                </div>
              </div>
              {goals.map((g) => (
                <GoalCard
                  key={g.id}
                  goal={g}
                  data={data}
                  challengeAction={(reviewerId, dismissed) =>
                    data.isCommish && !dismissed ? (
                      <button className="text-xs font-semibold text-ink-300 pl-6 mt-1" onClick={() => void act(() => dismissChallenge(g.id, reviewerId))}>
                        Dismiss challenge
                      </button>
                    ) : null
                  }
                >
                  <MyVerdict goal={g} me={me} act={act} />
                  {data.isCommish && <CommishTools goal={g} act={act} />}
                </GoalCard>
              ))}
            </section>
          );
        })}
        {others.length === 0 && <p className="text-center text-ink-400 py-8">Invite friends to start reviewing goals.</p>}
      </div>
    </Screen>
  );
}

function MyVerdict({ goal, me, act }: { goal: GoalView; me: string; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [mode, setMode] = useState<'idle' | 'approving' | 'challenging'>('idle');
  const [comment, setComment] = useState('');
  const natural = goal.difficulty.naturalTier;
  const [vote, setVote] = useState<Tier>(goal.myReview?.tier_vote ?? natural);
  const mine = goal.myReview;
  const allowed = allowedTiers(goalSpec(goal));

  if (mode === 'approving') {
    const counts: Partial<Record<Tier, number>> = {};
    for (const v of tierVotes(goal)) counts[v ?? natural] = (counts[v ?? natural] ?? 0) + 1;
    if (mine?.verdict === 'approve') counts[mine.tier_vote ?? natural]! -= 1;
    return (
      <div className="space-y-3 border-t border-white/5 pt-3">
        <p className="text-sm font-semibold">What tier does this goal deserve?</p>
        <TierLadder current={vote} allowed={allowed} onPick={setVote} marker={{ [natural]: 'calc' }} counts={counts} />
        <p className="text-xs text-ink-400">
          {vote === natural
            ? `Agree with the calculated tier: up to ${maxGoalScore(vote)} points a week.`
            : `You think it’s ${TIER_ORDER_WORD(vote, natural)} than calculated: ${TIER_LABEL[vote]}, up to ${maxGoalScore(vote)} points a week.`}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" className="h-10 text-sm" onClick={() => setMode('idle')}>
            Cancel
          </Button>
          <Button
            className="flex-1 h-10 text-sm"
            onClick={() =>
              void act(async () => {
                await setReview(goal.id, me, 'approve', null, !!mine, vote === natural ? null : vote);
                setMode('idle');
              })
            }
          >
            👍 Approve as {TIER_LABEL[vote]}
          </Button>
        </div>
      </div>
    );
  }

  if (mode === 'challenging') {
    return (
      <div className="space-y-2 border-t border-white/5 pt-3">
        <textarea
          autoFocus
          maxLength={280}
          rows={2}
          placeholder="Why? e.g. “You already run 20 mi/week”"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-base placeholder:text-ink-500 focus:outline-none focus:border-lime-300/60"
        />
        <div className="flex gap-2">
          <Button variant="ghost" className="h-10 text-sm" onClick={() => setMode('idle')}>
            Cancel
          </Button>
          <Button
            variant="danger"
            className="flex-1 h-10 text-sm"
            disabled={!comment.trim()}
            onClick={() =>
              void act(async () => {
                await setReview(goal.id, me, 'challenge', comment.trim(), !!mine);
                setMode('idle');
              })
            }
          >
            Send challenge
          </Button>
        </div>
      </div>
    );
  }

  if (mine) {
    return (
      <div className="flex items-center gap-2 text-sm border-t border-white/5 pt-3">
        <span className="flex-1 text-ink-300">
          {mine.verdict === 'approve' ? `You approved this as ${TIER_LABEL[mine.tier_vote ?? natural]}.` : 'You challenged this.'}
          {mine.dismissed && ' (Dismissed)'}
        </span>
        {mine.verdict === 'approve' && (
          <button
            className="text-xs font-semibold text-ink-300 px-2 py-1"
            onClick={() => {
              setVote(mine.tier_vote ?? natural);
              setMode('approving');
            }}
          >
            Change tier
          </button>
        )}
        <button className="text-xs font-semibold text-ink-300 px-2 py-1" onClick={() => void act(() => clearReview(goal.id, me))}>
          Undo
        </button>
      </div>
    );
  }

  return (
    <div className="flex gap-2 border-t border-white/5 pt-3">
      <Button
        className="flex-1 h-10 text-sm"
        onClick={() => {
          setVote(natural);
          setMode('approving');
        }}
      >
        👍 Approve
      </Button>
      <Button variant="secondary" className="flex-1 h-10 text-sm" onClick={() => setMode('challenging')}>
        🚩 Challenge
      </Button>
    </div>
  );
}

const TIER_ORDER_WORD = (vote: Tier, natural: Tier) => (TIER_ORDER.indexOf(vote) > TIER_ORDER.indexOf(natural) ? 'harder' : 'easier');

function CommishTools({ goal, act }: { goal: GoalView; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const natural = goal.difficulty.naturalTier;
  const options = allowedTiers(goalSpec(goal)).filter((t) => t !== natural);

  return (
    <div className="space-y-2 border-t border-dashed border-lime-300/20 pt-3">
      <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300/80">Commissioner</p>
      <div className="flex flex-wrap gap-2 items-center">
        <Button variant="secondary" className="h-9 text-xs" onClick={() => void act(() => commishApprove(goal.id, !goal.commish_approved))}>
          {goal.commish_approved ? 'Undo commissioner approval' : '✓ Approve as commissioner'}
        </Button>
        {options.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-ink-300">
            Tier
            <select
              className="h-9 rounded-lg bg-white/10 px-2 text-sm text-white"
              value={goal.difficulty.source === 'commissioner' ? (goal.tier_override ?? '') : ''}
              onChange={(e) => void act(() => commishSetTier(goal.id, (e.target.value || null) as Tier | null))}
            >
              <option value="">{goal.difficulty.votedTier && goal.difficulty.votedTier !== natural ? `League vote (${TIER_LABEL[goal.difficulty.votedTier]})` : `${TIER_LABEL[natural]} (calculated)`}</option>
              {[natural, ...options].map((t) => (
                <option key={t} value={t}>
                  Set {TIER_LABEL[t]} · max {maxGoalScore(t)}
                  {t === natural ? ' (calculated)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
