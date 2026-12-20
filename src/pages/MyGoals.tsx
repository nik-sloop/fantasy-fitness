import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { GoalCard } from '../components/GoalCard';
import { GoalForm } from '../components/GoalForm';
import { LeagueLoader } from '../components/LeagueLoader';
import { TemplateList } from '../components/TemplateList';
import { Button, Card, ErrorText, LinkButton, Screen } from '../components/ui';
import { findTemplate, getTemplate, TEMPLATES, validateGoalSet, type GoalSpec } from '../core';
import { formatDateTime, timeUntil } from '../lib/dates';
import { addGoal, deleteGoal, goalSpec, updateGoal } from '../lib/season';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';

// ── My goals ────────────────────────────────────────────────────────────────

export default function MyGoals() {
  return <LeagueLoader title="My goals">{(data, reload) => <MyGoalsView data={data} reload={reload} />}</LeagueLoader>;
}

function MyGoalsView({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const { league, season, me } = data;
  const [error, setError] = useState('');
  const back = `/league/${league.id}`;
  if (!season) {
    return (
      <Screen title="My goals" back={back}>
        <ErrorText>The commissioner hasn’t set up a season yet.</ErrorText>
      </Screen>
    );
  }
  const mine = data.goalsByUser.get(me) ?? [];
  const status = data.draftStatus.get(me);
  const inDraft = season.status === 'draft';

  async function remove(id: string) {
    if (!confirm('Delete this goal?')) return;
    try {
      await deleteGoal(id);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen title="My goals" back={back}>
      <div className="space-y-4">
        {inDraft && (
          <Card>
            <p className="font-bold">
              {mine.length} of {season.min_goals}–{season.max_goals} goals · {status?.approvedCount ?? 0} approved
            </p>
            <p className="text-sm text-ink-400">
              Draft closes {formatDateTime(season.draft_deadline)} ({timeUntil(season.draft_deadline)})
            </p>
            {status?.ready && <p className="text-sm text-lime-300 font-semibold mt-1">✓ You’re all set for the season</p>}
            {status && status.problems.length > 0 && (
              <ul className="mt-2 text-sm text-amber-200 list-disc pl-5">
                {status.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </Card>
        )}
        <ErrorText>{error}</ErrorText>

        {mine.map((g) => (
          <GoalCard key={g.id} goal={g} data={data}>
            {inDraft && (
              <div className="flex gap-2 pt-1">
                <LinkButton to={`/league/${league.id}/goals/edit/${g.id}`} variant="secondary" className="flex-1 h-10 text-sm">
                  {g.approval.state === 'challenged' ? 'Revise' : 'Edit'}
                </LinkButton>
                <Button variant="ghost" className="h-10 text-sm" onClick={() => void remove(g.id)}>
                  Delete
                </Button>
              </div>
            )}
          </GoalCard>
        ))}

        {mine.length === 0 && (
          <Card className="text-center py-8">
            <div className="text-5xl mb-3">🎯</div>
            <p className="font-bold">Pick your season goals</p>
            <p className="text-sm text-ink-300 mt-1">
              Choose {season.min_goals}–{season.max_goals}. Your league reviews each one before the season starts.
            </p>
          </Card>
        )}

        {inDraft && mine.length < season.max_goals && (
          <LinkButton to={`/league/${league.id}/goals/new`} className="w-full">
            + Add a goal
          </LinkButton>
        )}
      </div>
    </Screen>
  );
}

// ── Pick a template ─────────────────────────────────────────────────────────

export function PickGoal() {
  return (
    <LeagueLoader title="Add a goal">
      {(data) => {
        const mine = data.goalsByUser.get(data.me) ?? [];
        const used = new Set(mine.map((g) => g.template_id));
        const hasOutcome = mine.some((g) => getTemplate(g.template_id).type === 'outcome');
        const disabled = new Map<string, string>();
        for (const t of TEMPLATES) {
          if (used.has(t.id)) disabled.set(t.id, 'Already one of your goals');
          else if (hasOutcome && t.type === 'outcome') disabled.set(t.id, 'Only one body-measurement goal per season');
        }
        return (
          <Screen title="Add a goal" back={`/league/${data.league.id}/goals`}>
            <TemplateList linkFor={(t) => `/league/${data.league.id}/goals/new/${t.id}`} disabled={disabled} />
          </Screen>
        );
      }}
    </LeagueLoader>
  );
}

// ── Create / edit a goal ────────────────────────────────────────────────────

export function EditGoal() {
  const { templateId, goalId } = useParams();
  return (
    <LeagueLoader title="Goal">
      {(data, reload) => <EditGoalView data={data} reload={reload} templateId={templateId} goalId={goalId} />}
    </LeagueLoader>
  );
}

function EditGoalView({
  data,
  reload,
  templateId,
  goalId,
}: {
  data: LeagueData;
  reload: () => Promise<void>;
  templateId?: string;
  goalId?: string;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { league, season, me } = data;
  const back = `/league/${league.id}/goals`;
  const mine = data.goalsByUser.get(me) ?? [];
  const existing = goalId ? mine.find((g) => g.id === goalId) : undefined;
  const t = findTemplate(existing?.template_id ?? templateId ?? '');

  if (!season || season.status !== 'draft' || !t || (goalId && !existing)) {
    return (
      <Screen title="Goal" back={back}>
        <ErrorText>{!t || (goalId && !existing) ? 'Goal not found.' : 'Goals can only be changed during the draft.'}</ErrorText>
      </Screen>
    );
  }

  // Set-level rules that block saving. ("Needs 2 activity goals alongside" is
  // shown on My Goals instead, so you can add the outcome goal first.)
  const setErrors = (spec: GoalSpec) => {
    const others = mine.filter((g) => g.id !== existing?.id).map(goalSpec);
    return validateGoalSet([...others, spec], season.max_goals, 0).filter((e) => !e.includes('alongside'));
  };
  const reviewed = existing && (existing.reviews.length > 0 || existing.commish_approved);

  async function save(spec: GoalSpec) {
    setBusy(true);
    setError('');
    try {
      if (existing) await updateGoal(existing.id, spec);
      else await addGoal(season!.id, me, spec);
      await reload();
      navigate(back, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen title={`${t.emoji} ${t.name}`} back={existing ? back : `/league/${league.id}/goals/new`}>
      <GoalForm
        template={t}
        nWeeks={season.n_weeks}
        initial={existing ? goalSpec(existing) : undefined}
        footer={(spec, valid) => {
          const extra = setErrors(spec);
          return (
            <div className="space-y-3">
              {extra.map((e) => (
                <ErrorText key={e}>{e}</ErrorText>
              ))}
              {reviewed && (
                <p className="text-sm text-amber-200 bg-amber-400/10 rounded-lg px-3 py-2">
                  Changing this goal resets its reviews. Your league will need to approve it again.
                </p>
              )}
              <ErrorText>{error}</ErrorText>
              <Button className="w-full" loading={busy} disabled={!valid || extra.length > 0} onClick={() => void save(spec)}>
                {existing ? 'Save changes' : 'Add goal'}
              </Button>
            </div>
          );
        }}
      />
    </Screen>
  );
}
