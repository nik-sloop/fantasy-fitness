import { useState } from 'react';
import { useParams } from 'react-router';
import { LeagueLoader } from '../components/LeagueLoader';
import { Button, Card, ErrorText, Field, Screen } from '../components/ui';
import { addDays } from '../core';
import { formatDay } from '../lib/dates';
import { cancelIr, declareIr } from '../lib/social';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';

export default function InjuredReserve() {
  const { id = '' } = useParams();
  return (
    <LeagueLoader title="Injured reserve" back={`/league/${id}`}>
      {(data, reload) => <IrView data={data} reload={reload} />}
    </LeagueLoader>
  );
}

function IrView({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const { season, league, me, isCommish, members } = data;
  const [who, setWho] = useState(me);
  const [week, setWeek] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const back = `/league/${league.id}`;

  if (!season || season.status !== 'active') {
    return (
      <Screen title="Injured reserve" back={back}>
        <ErrorText>IR weeks can only be taken during the regular season.</ErrorText>
      </Screen>
    );
  }

  const name = (id: string) => (id === me ? 'You' : (data.memberById.get(id)?.profile?.display_name ?? '?'));
  const taken = data.social.ir.filter((r) => r.user_id === who).sort((a, b) => a.week_index - b.week_index);
  const left = season.ir_weeks_allowed - taken.length;
  // A week can be claimed until it starts (Monday 00:00 league time).
  const future = Array.from({ length: season.n_weeks }, (_, w) => w).filter((w) => w > data.week);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await reload();
      setWeek(null);
      setReason('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Injured reserve" back={back}>
      <div className="space-y-5">
        <Card className="space-y-1">
          <p className="font-bold">🩹 Sick, hurt or traveling?</p>
          <p className="text-sm text-ink-300">
            Take an IR week before it starts. It counts as neither a win nor a loss, and your opponent plays the league median
            instead. Each member gets {season.ir_weeks_allowed} per season.
          </p>
        </Card>

        {isCommish && (
          <label className="block">
            <span className="block text-sm font-semibold text-ink-300 mb-1.5">For</span>
            <select
              value={who}
              onChange={(e) => setWho(e.target.value)}
              className="w-full h-12 px-3 rounded-xl bg-white/5 border border-white/10 text-base focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id} className="bg-ink-900">
                  {m.profile?.display_name ?? '?'}
                  {m.user_id === me ? ' (you)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        {taken.length > 0 && (
          <Card>
            <p className="font-bold mb-2">{who === me ? 'Your' : `${name(who)}’s`} IR weeks</p>
            <ul className="divide-y divide-white/5">
              {taken.map((r) => (
                <li key={r.week_index} className="flex items-center gap-3 py-2">
                  <div className="flex-1">
                    <p className="font-semibold">
                      Week {r.week_index + 1} · {formatDay(addDays(season.start_date, r.week_index * 7), { month: 'short', day: 'numeric' })}
                    </p>
                    {r.reason && <p className="text-xs text-ink-400">{r.reason}</p>}
                  </div>
                  {r.week_index > data.week ? (
                    <Button variant="ghost" className="h-9 text-sm" disabled={busy} onClick={() => void run(() => cancelIr(season.id, who, r.week_index))}>
                      Cancel
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-500">Used</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {left > 0 ? (
          future.length > 0 ? (
            <Card className="space-y-4">
              <p className="font-bold">
                Take a week <span className="text-ink-400 font-normal">· {left} left</span>
              </p>
              <div className="grid grid-cols-4 gap-2">
                {future.map((w) => {
                  const has = taken.some((r) => r.week_index === w);
                  return (
                    <button
                      key={w}
                      disabled={has}
                      onClick={() => setWeek(w)}
                      className={`h-14 rounded-xl text-sm font-semibold flex flex-col items-center justify-center ${
                        week === w ? 'bg-lime-300 text-ink-950' : has ? 'bg-white/5 text-ink-600' : 'bg-white/5 text-ink-300'
                      }`}
                    >
                      <span>Wk {w + 1}</span>
                      <span className="text-[11px] font-normal opacity-75">
                        {formatDay(addDays(season.start_date, w * 7), { month: 'numeric', day: 'numeric' })}
                      </span>
                    </button>
                  );
                })}
              </div>
              <Field label="Reason (optional)" maxLength={140} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Flu, vacation…" />
              <Button
                className="w-full"
                disabled={week === null}
                loading={busy}
                onClick={() => {
                  if (week !== null && confirm(`Put ${who === me ? 'yourself' : name(who)} on IR for week ${week + 1}?`)) {
                    void run(() => declareIr(season.id, who, week, reason.trim() || null));
                  }
                }}
              >
                Take IR week
              </Button>
            </Card>
          ) : (
            <p className="text-sm text-ink-400 text-center">No regular-season weeks left to take.</p>
          )
        ) : (
          <p className="text-sm text-ink-400 text-center">No IR weeks left this season.</p>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Screen>
  );
}
