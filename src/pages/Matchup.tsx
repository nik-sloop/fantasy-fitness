import { useState } from 'react';
import { useParams } from 'react-router';
import { fmtScore, GoalProgress, weekName, Who } from '../components/play';
import { LeagueLoader } from '../components/LeagueLoader';
import { Card, ErrorText, Screen } from '../components/ui';
import { addDays, median, weekIndexFor, weekLockTime, type MemberWeekScore } from '../core';
import { formatDateTime, formatDay } from '../lib/dates';
import type { LeagueData } from '../lib/useLeague';

export default function Matchup() {
  const { id = '' } = useParams();
  return (
    <LeagueLoader title="Matchup" back={`/league/${id}`}>
      {(data) => <MatchupView data={data} />}
    </LeagueLoader>
  );
}

/**
 * A member's opponent in week w: a user id, or null for the median (bye).
 * undefined if not scheduled (out of the playoffs, or the round isn't set yet).
 */
export function opponentOf(data: LeagueData, w: number, userId: string): string | null | undefined {
  const playoff = w >= (data.season?.n_weeks ?? 0);
  const g = data.matchups.find(
    (m) => m.week_index === w && m.is_playoff === playoff && (m.home_id === userId || m.away_id === userId),
  );
  if (!g) return undefined;
  return g.home_id === userId ? g.away_id : g.home_id;
}

/** Week state, for labels. */
export function weekPhase(data: LeagueData, w: number): 'upcoming' | 'live' | 'locking' | 'final' {
  const s = data.season!;
  if (w <= s.last_scored_week) return 'final';
  if (w > data.week) return 'upcoming';
  if (w === data.week) return 'live';
  return Date.now() < weekLockTime(s.start_date, w, data.league.timezone).getTime() ? 'locking' : 'final';
}

function MatchupView({ data }: { data: LeagueData }) {
  const { w: wParam = '0', user } = useParams();
  const { season, league, me } = data;
  const w = Number(wParam);
  const [focus, setFocus] = useState(user ?? me);

  if (!season || season.status === 'draft' || !Number.isInteger(w) || w < 0 || w >= data.totalWeeks) {
    return (
      <Screen title="Matchup" back={`/league/${league.id}`}>
        <ErrorText>Week not found.</ErrorText>
      </Screen>
    );
  }

  const scores = data.scoresForWeek(w);
  const byUser = new Map(scores.map((s) => [s.userId, s]));
  const med = median(scores.map((s) => s.score));
  const phase = weekPhase(data, w);
  const playoff = w >= season.n_weeks;
  const ir = data.irByWeek.get(w) ?? new Set<string>();
  const opp = opponentOf(data, w, focus);
  const oppOnIr = !!opp && ir.has(opp);
  const games = data.matchups.filter((m) => m.week_index === w && m.is_playoff === playoff);
  const showScore = (id: string | null) => (id && ir.has(id) ? 'IR' : fmtScore(id ? byUser.get(id)?.score : med));
  const logCount = (goalId: string) =>
    data.logs.filter((l) => l.goal_id === goalId && !l.voided && weekIndexFor(season.start_date, l.logged_for) === w).length;

  const lock = weekLockTime(season.start_date, w, league.timezone);
  const phaseText = {
    upcoming: `Starts ${formatDay(addDays(season.start_date, w * 7))}`,
    live: `Live · logs lock ${formatDateTime(lock.toISOString())}`,
    locking: `Week over · last chance to log until ${formatDateTime(lock.toISOString())}`,
    final: 'Final',
  }[phase];

  return (
    <Screen title={weekName(season, w)} back={`/league/${league.id}`}>
      <div className="space-y-5">
        <p className={`text-sm font-semibold ${phase === 'final' ? 'text-ink-300' : 'text-lime-300'}`}>{phaseText}</p>

        {ir.has(focus) ? (
          <Card>
            <p className="font-semibold">
              🩹 {focus === me ? 'You’re' : `${data.memberById.get(focus)?.profile?.display_name ?? 'They'}’s`} on IR this week. No win, no loss.
            </p>
          </Card>
        ) : opp === undefined ? (
          <Card>
            <p className="text-sm text-ink-300">
              {playoff
                ? data.season?.playoff_seeds?.includes(focus)
                  ? 'This round’s matchups are set when the previous week locks (Monday noon).'
                  : 'Not in the playoffs. Your scores still count toward the consolation ladder.'
                : 'Not on this week’s schedule.'}
            </p>
          </Card>
        ) : (
          <Card className="space-y-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Who data={data} id={focus} />
              <span className="text-ink-500 text-xs">vs</span>
              <Who data={data} id={oppOnIr ? null : opp} align="right" />
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
              <BigScore s={byUser.get(focus)?.score} other={opp && !oppOnIr ? byUser.get(opp)?.score : med} />
              <span />
              <BigScore s={opp && !oppOnIr ? byUser.get(opp)?.score : med} other={byUser.get(focus)?.score} right />
            </div>
            {oppOnIr && (
              <p className="text-xs text-ink-400 text-center">
                {data.memberById.get(opp!)?.profile?.display_name ?? 'Your opponent'} is on IR, so you play the league median.
              </p>
            )}
            {playoff && <p className="text-xs text-ink-400 text-center">Win and advance. Ties go to the better seed.</p>}
            {!playoff && season.vs_median && opp && !oppOnIr && (
              <p className="text-xs text-ink-400 text-center">Also playing the league median: {fmtScore(med)}</p>
            )}
          </Card>
        )}

        <Side data={data} s={byUser.get(focus)} logCount={logCount} />
        {opp && !oppOnIr && <Side data={data} s={byUser.get(opp)} logCount={logCount} />}

        <Card>
          <p className="font-bold mb-2">All games</p>
          <ul className="space-y-1.5">
            {games.map((g) => {
              const mine = g.home_id === focus || g.away_id === focus;
              return (
                <li key={g.id}>
                  <button
                    onClick={() => setFocus(g.home_id)}
                    className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${mine ? 'bg-lime-300/10 ring-1 ring-lime-300/30' : 'bg-white/5'}`}
                  >
                    <span className="flex-1 truncate text-left">{name(data, g.home_id)}</span>
                    <span className="font-bold tabular-nums">{showScore(g.home_id)}</span>
                    <span className="text-ink-500 text-xs">–</span>
                    <span className="font-bold tabular-nums">{showScore(g.away_id)}</span>
                    <span className="flex-1 truncate text-right">{name(data, g.away_id)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {games.length === 0 && <p className="text-sm text-ink-400">Not set yet.</p>}
          {!playoff && <p className="text-xs text-ink-400 mt-3">League median this week: {fmtScore(med)}</p>}
          {ir.size > 0 && (
            <p className="text-xs text-ink-400 mt-1">
              On IR: {[...ir].map((u) => data.memberById.get(u)?.profile?.display_name ?? '?').join(', ')}
            </p>
          )}
        </Card>
      </div>
    </Screen>
  );
}

const name = (data: LeagueData, id: string | null) => (id ? (data.memberById.get(id)?.profile?.display_name ?? '?') : '📊 Median');

function BigScore({ s, other, right }: { s: number | undefined; other: number | undefined; right?: boolean }) {
  const ahead = s !== undefined && other !== undefined && s > other;
  return (
    <p className={`text-4xl font-black tabular-nums ${right ? 'text-right' : ''} ${ahead ? 'text-lime-300' : ''}`}>{fmtScore(s)}</p>
  );
}

function Side({ data, s, logCount }: { data: LeagueData; s: MemberWeekScore | undefined; logCount: (goalId: string) => number }) {
  if (!s) return null;
  const m = data.memberById.get(s.userId);
  return (
    <Card>
      <p className="font-bold mb-1">
        {m?.profile?.avatar_emoji} {s.userId === data.me ? 'You' : (m?.profile?.display_name ?? '?')}
        <span className="text-ink-400 font-normal"> · avg of {s.goals.length} goals</span>
      </p>
      {s.goals.map((g) => (
        <GoalProgress
          key={g.goalId}
          templateId={data.goalById.get(g.goalId)?.template_id ?? ''}
          g={g}
          logCount={logCount(g.goalId)}
          compact
        />
      ))}
    </Card>
  );
}
