import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { LeagueLoader, Segmented } from '../components/LeagueLoader';
import { Button, Card, ErrorText, Field, Screen } from '../components/ui';
import { addDays, MAX_SEASON_WEEKS, MIN_SEASON_WEEKS, playoffRounds, totalWeeks, weekday } from '../core';
import { defaultDeadline, defaultSeasonStart, formatDay, fromLocalInput, toLocalInput } from '../lib/dates';
import { cancelSeason, createSeason, updateSeason, type SeasonSettings } from '../lib/season';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';

export default function SeasonSetup() {
  return <LeagueLoader title="Season setup">{(data) => <SetupForm data={data} />}</LeagueLoader>;
}

function SetupForm({ data }: { data: LeagueData }) {
  const navigate = useNavigate();
  const { league, members, isCommish } = data;
  // A finished season's settings seed the next one.
  const last = data.season;
  const season = last?.status === 'complete' ? null : last;
  const editing = !!season;
  const back = `/league/${league.id}`;

  const initialStart = season?.start_date ?? defaultSeasonStart();
  const base = season ?? last;
  const [start, setStart] = useState(initialStart);
  const [weeks, setWeeks] = useState(base?.n_weeks ?? 10);
  const [playoffs, setPlayoffs] = useState(base?.playoff_size ?? 4);
  const [vsMedian, setVsMedian] = useState(base?.vs_median ?? true);
  const [irWeeks, setIrWeeks] = useState(base?.ir_weeks_allowed ?? 1);
  const [maxGoals, setMaxGoals] = useState(base?.max_goals ?? 5);
  const [deadline, setDeadline] = useState(season ? toLocalInput(season.draft_deadline) : defaultDeadline(initialStart));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isCommish) {
    return (
      <Screen title="Season setup" back={back}>
        <ErrorText>Only the commissioner can set up the season.</ErrorText>
      </Screen>
    );
  }
  if (season && season.status !== 'draft') {
    return (
      <Screen title="Season setup" back={back}>
        <ErrorText>The season has already started.</ErrorText>
      </Screen>
    );
  }

  const isMonday = /^\d{4}-\d{2}-\d{2}$/.test(start) && weekday(start) === 0;
  const deadlineOk = !!deadline && new Date(deadline).getTime() <= new Date(`${start}T23:59:59`).getTime();
  const problems = [
    !isMonday && 'Seasons start on a Monday.',
    isMonday && !deadlineOk && 'The goal draft has to close before the season starts.',
  ].filter(Boolean) as string[];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problems.length) return;
    setBusy(true);
    setError('');
    const settings: SeasonSettings = { start, weeks, playoffs, vsMedian, irWeeks, maxGoals, deadline: fromLocalInput(deadline) };
    try {
      if (season) await updateSeason(season.id, settings);
      else await createSeason(league.id, settings);
      navigate(back, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function cancel() {
    if (!season || !confirm('Cancel this season? Everyone’s draft goals and reviews will be deleted.')) return;
    setBusy(true);
    try {
      await cancelSeason(season.id);
      navigate(back, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Screen title={editing ? 'Edit season' : 'Set up the season'} back={back}>
      <form onSubmit={submit} className="space-y-5">
        <Card className="space-y-4">
          <Field
            label="Season starts (a Monday)"
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (!editing) setDeadline(defaultDeadline(e.target.value));
            }}
            hint={
              isMonday
                ? `${formatDay(start)} → ${formatDay(addDays(start, totalWeeks(weeks, playoffs) * 7 - 1))}${playoffs ? ' (playoffs included)' : ''}`
                : undefined
            }
          />
          <Segmented
            label="Regular-season weeks"
            value={weeks}
            options={Array.from({ length: MAX_SEASON_WEEKS - MIN_SEASON_WEEKS + 1 }, (_, i) => MIN_SEASON_WEEKS + i)}
            onChange={setWeeks}
          />
          <Segmented
            label="Playoff teams"
            value={playoffs}
            options={[0, 4, 6]}
            onChange={setPlayoffs}
            format={(v) => (v === 0 ? 'None' : `Top ${v}`)}
          />
          <p className="text-sm text-ink-300">
            {playoffs === 0
              ? `${weeks} weeks total, no playoffs.`
              : `${weeks} regular-season weeks + ${playoffRounds(playoffs)} playoff weeks = ${totalWeeks(weeks, playoffs)} weeks total.`}
          </p>
        </Card>

        <Card className="space-y-4">
          <Field
            label="Goal draft closes"
            type="datetime-local"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            hint="Everyone sets goals and reviews each other’s before this. Unchallenged goals are auto-approved when it closes."
          />
          <Segmented label="Goals per person (min 3)" value={maxGoals} options={[3, 4, 5]} onChange={setMaxGoals} format={(v) => `up to ${v}`} />
        </Card>

        <Card className="space-y-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={vsMedian} onChange={(e) => setVsMedian(e.target.checked)} className="mt-1 w-5 h-5 accent-lime-300" />
            <span>
              <span className="font-semibold">Also play the league median each week</span>
              <span className="block text-sm text-ink-400">Two results a week: one vs your opponent, one vs the middle score. Cuts down on schedule luck.</span>
            </span>
          </label>
          <Segmented label="Injured reserve (IR) weeks per person" value={irWeeks} options={[0, 1, 2]} onChange={setIrWeeks} />
        </Card>

        {problems.map((p) => (
          <ErrorText key={p}>{p}</ErrorText>
        ))}
        <ErrorText>{error}</ErrorText>
        {members.length < 4 && (
          <p className="text-sm text-amber-200 bg-amber-400/10 rounded-lg px-3 py-2">
            You have {members.length} member{members.length === 1 ? '' : 's'}. You can open the draft now, but you’ll need at least 4 to start the season.
          </p>
        )}

        <Button type="submit" loading={busy} disabled={problems.length > 0} className="w-full">
          {editing ? 'Save changes' : 'Open the goal draft'}
        </Button>
        {editing && (
          <Button type="button" variant="danger" className="w-full" onClick={cancel} disabled={busy}>
            Cancel season
          </Button>
        )}
      </form>
    </Screen>
  );
}
