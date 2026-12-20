import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { GoalProgress, weekName } from '../components/play';
import { LeagueLoader } from '../components/LeagueLoader';
import { Button, Card, ErrorText, Field, Screen } from '../components/ui';
import { addDays, getTemplate, weekIndexFor } from '../core';
import { formatDay } from '../lib/dates';
import { addLog, deleteLog, openDays, updateLog, type LogRow } from '../lib/logs';
import { formatLog, logInput, parseLogValue, valueText, type LogInput } from '../lib/logInput';
import { goalSpec } from '../lib/season';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';

export default function LogGoal() {
  const { id = '' } = useParams();
  return (
    <LeagueLoader title="Log" back={`/league/${id}`}>
      {(data, reload) => <LogGoalView data={data} reload={reload} />}
    </LeagueLoader>
  );
}

function dayLabel(d: string, today: string) {
  if (d === today) return 'Today';
  if (d === addDays(today, -1)) return 'Yesterday';
  return formatDay(d, { weekday: 'short', month: 'numeric', day: 'numeric' });
}

function LogGoalView({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const { goalId = '' } = useParams();
  const { season, league, me, today } = data;
  const goal = data.goalById.get(goalId);
  const back = `/league/${league.id}`;

  if (!season || season.status === 'draft' || !goal) {
    return (
      <Screen title="Log" back={back}>
        <ErrorText>Goal not found.</ErrorText>
      </Screen>
    );
  }

  const t = getTemplate(goal.template_id);
  const spec = goalSpec(goal);
  const input = logInput(t, spec);
  const mine = goal.user_id === me;
  const days = openDays(season, league.timezone);
  const goalLogs = data.logs.filter((l) => l.goal_id === goal.id);
  const week = Math.min(Math.max(data.week, 0), data.totalWeeks - 1);
  const myWeek = data.scoresForWeek(week).find((s) => s.userId === goal.user_id)?.goals.find((g) => g.goalId === goal.id);
  const weekLogs = goalLogs.filter((l) => !l.voided && weekIndexFor(season.start_date, l.logged_for) === week);

  return (
    <Screen title={`${t.emoji} ${t.name}`} back={back}>
      <div className="space-y-5">
        {myWeek && (
          <Card>
            <p className="text-sm text-ink-400 font-semibold mb-1">{weekName(season, week)}</p>
            <GoalProgress templateId={goal.template_id} g={myWeek} logCount={weekLogs.length} />
          </Card>
        )}

        {mine && days.length > 0 && <LogForm key={goal.id} goalId={goal.id} me={me} input={input} days={days} today={today} reload={reload} />}
        {mine && days.length === 0 && (
          <Card>
            <p className="text-sm text-ink-300">
              {data.week < 0 ? `Logging opens when the season starts on ${formatDay(season.start_date)}.` : 'The season is over. No more logging.'}
            </p>
          </Card>
        )}

        <LogList
          logs={goalLogs}
          editable={mine ? new Set(days) : new Set()}
          input={input}
          format={(v) => formatLog(t, v)}
          today={today}
          reload={reload}
        />
      </div>
    </Screen>
  );
}

function LogForm({
  goalId,
  me,
  input,
  days,
  today,
  reload,
}: {
  goalId: string;
  me: string;
  input: LogInput;
  days: string[];
  today: string;
  reload: () => Promise<void>;
}) {
  const [day, setDay] = useState(days[0]);
  const [text, setText] = useState(valueText(input, input.initial));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const value = parseLogValue(input, text);

  async function save(v: number) {
    setBusy(true);
    setError('');
    try {
      await addLog(goalId, me, day, v, note.trim() || null);
      await reload();
      setSaved(`Logged for ${dayLabel(day, today).toLowerCase()} ✓`);
      setNote('');
      if (input.kind === 'number' || input.kind === 'duration') setText(valueText(input, input.initial));
      setTimeout(() => setSaved(''), 2500);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDay(d)}
            className={`shrink-0 h-9 px-3 rounded-full text-sm font-semibold ${d === day ? 'bg-lime-300 text-ink-950' : 'bg-white/5 text-ink-300'}`}
          >
            {dayLabel(d, today)}
          </button>
        ))}
      </div>

      {input.kind === 'check' ? (
        <Button className="w-full" loading={busy} onClick={() => void save(1)}>
          ✓ Mark done
        </Button>
      ) : (
        <>
          {input.kind === 'count' ? (
            <div>
              <span className="block text-sm font-semibold text-ink-300 mb-1.5">{input.label}</span>
              <div className="flex items-center gap-3">
                <Button variant="secondary" className="w-12 px-0 shrink-0 text-xl" onClick={() => setText(String(Math.max(0, (value || 0) - 1)))} aria-label="Less">
                  −
                </Button>
                <input
                  inputMode="numeric"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="flex-1 min-w-0 h-12 rounded-xl bg-white/5 border border-white/10 text-center text-2xl font-bold tabular-nums focus:outline-none focus:border-lime-300/60"
                  aria-label={input.label}
                />
                <Button variant="secondary" className="w-12 px-0 shrink-0 text-xl" onClick={() => setText(String((value || 0) + 1))} aria-label="More">
                  +
                </Button>
              </div>
              <p className="text-xs text-ink-400 mt-1.5 text-center">{input.unit}</p>
            </div>
          ) : (
            <Field
              label={input.label}
              inputMode={input.kind === 'duration' ? 'text' : 'decimal'}
              placeholder={input.kind === 'duration' ? 'm:ss' : input.unit}
              value={text}
              onChange={(e) => setText(e.target.value)}
              hint={input.kind === 'duration' ? 'Like 24:30, or 1:02:15' : undefined}
              className="text-lg font-bold"
            />
          )}
          <Field label="Note (optional)" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Easy 5K with the dog" />
          <div className="flex gap-2">
            {input.allowZero && (
              <Button variant="secondary" loading={busy} onClick={() => void save(0)}>
                None today
              </Button>
            )}
            <Button className="flex-1" loading={busy} disabled={!Number.isFinite(value) || (value === 0 && !input.allowZero)} onClick={() => void save(value)}>
              Log it
            </Button>
          </div>
        </>
      )}
      {saved && <p className="text-sm text-lime-300 font-semibold text-center">{saved}</p>}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function LogList({
  logs,
  editable,
  input,
  format,
  today,
  reload,
}: {
  logs: LogRow[];
  editable: Set<string>;
  input: LogInput;
  format: (v: number) => string;
  today: string;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const sorted = useMemo(
    () => [...logs].sort((a, b) => b.logged_for.localeCompare(a.logged_for) || b.created_at.localeCompare(a.created_at)),
    [logs],
  );
  if (!logs.length) return <p className="text-sm text-ink-400 text-center py-4">Nothing logged yet.</p>;

  async function run(fn: () => Promise<void>) {
    setError('');
    try {
      await fn();
      setEditing(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card>
      <p className="font-bold mb-2">History</p>
      <ErrorText>{error}</ErrorText>
      <ul className="divide-y divide-white/5">
        {sorted.map((l) => {
          const open = editable.has(l.logged_for);
          const v = parseLogValue(input, text);
          return (
            <li key={l.id} className="py-2.5">
              {editing === l.id ? (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    inputMode={input.kind === 'duration' ? 'text' : 'decimal'}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-lg bg-white/5 border border-white/10 focus:outline-none focus:border-lime-300/60"
                    aria-label="New value"
                  />
                  <Button className="h-10 text-sm" disabled={!Number.isFinite(v)} onClick={() => void run(() => updateLog(l.id, l.logged_for, v, l.note))}>
                    Save
                  </Button>
                  <Button variant="ghost" className="h-10 text-sm px-2" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className={`font-semibold ${l.voided ? 'line-through text-ink-500' : ''}`}>
                      {format(l.value)}
                      {l.voided && <span className="no-underline text-xs text-red-300 font-semibold"> voided</span>}
                    </p>
                    <p className="text-xs text-ink-400 truncate">
                      {dayLabel(l.logged_for, today)}
                      {l.note && ` · ${l.note}`}
                    </p>
                  </div>
                  {open ? (
                    <>
                      {input.kind !== 'check' && (
                        <button
                          className="text-xs font-semibold text-ink-300 px-2 py-1"
                          onClick={() => {
                            setText(valueText(input, l.value));
                            setEditing(l.id);
                          }}
                        >
                          Edit
                        </button>
                      )}
                      <button
                        className="text-xs font-semibold text-red-300 px-2 py-1"
                        onClick={() => {
                          if (confirm('Delete this log?')) void run(() => deleteLog(l.id));
                        }}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    editable.size > 0 && <span className="text-xs text-ink-500">🔒</span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
