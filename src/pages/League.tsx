import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LeagueLoader } from '../components/LeagueLoader';
import { Avatar, Button, Card, ErrorText, LinkButton, Screen } from '../components/ui';
import { addDays, generateSchedule, getTemplate, localDate, median, weekIndexFor } from '../core';
import { inviteUrl, leaveLeague, removeMember, renameLeague } from '../lib/api';
import { formatDateTime, formatDay, timeUntil } from '../lib/dates';
import { startSeason } from '../lib/season';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';
import { fmtScore, GoalProgress, Who } from '../components/play';
import { formatLog } from '../lib/logInput';
import { opponentOf, weekPhase } from './Matchup';
import { awaitingMyReview } from './Review';

const MIN_MEMBERS = 4;

export default function League() {
  return <LeagueLoader title="League">{(data, reload) => <LeagueView data={data} reload={reload} />}</LeagueLoader>;
}

function LeagueView({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const { league, members, season, isCommish, me } = data;
  const [error, setError] = useState('');
  const rosterLocked = season?.status === 'active' || season?.status === 'playoffs';

  async function act(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen
      title={league.name}
      back="/"
      action={
        isCommish ? (
          <button
            className="text-sm font-semibold text-ink-300 px-2 py-1"
            onClick={() => {
              const name = prompt('Rename league', league.name);
              if (name?.trim()) void act(() => renameLeague(league.id, name));
            }}
          >
            Rename
          </button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <ErrorText>{error}</ErrorText>

        {!season && <NoSeason data={data} />}
        {season?.status === 'draft' && <DraftPanel data={data} act={act} />}
        {season && season.status !== 'draft' && (
          <>
            <ThisWeek data={data} />
            <MyWeek data={data} />
            <Standings data={data} />
            <Activity data={data} />
            <SchedulePanel data={data} />
          </>
        )}

        {!rosterLocked && <InviteCard code={league.invite_code} name={league.name} />}

        <Card>
          <p className="font-bold mb-3">
            Members <span className="text-ink-400 font-normal">{members.length}/{league.max_members}</span>
          </p>
          <ul className="divide-y divide-white/5">
            {members.map((m) => {
              const st = season?.status === 'draft' ? data.draftStatus.get(m.user_id) : undefined;
              return (
                <li key={m.user_id} className="flex items-center gap-3 py-2.5">
                  <Avatar emoji={m.profile?.avatar_emoji ?? '💪'} />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold truncate">
                      {m.profile?.display_name ?? 'Unknown'}
                      {m.user_id === me && <span className="text-ink-400 font-normal"> (you)</span>}
                    </p>
                    <p className="text-xs">
                      {m.role === 'commissioner' && <span className="text-lime-300 font-semibold">Commissioner </span>}
                      {st && (
                        <span className={st.ready ? 'text-lime-300' : 'text-ink-400'}>
                          {st.ready ? '✓ Goals approved' : `${st.goalCount} goal${st.goalCount === 1 ? '' : 's'} · ${st.approvedCount} approved`}
                        </span>
                      )}
                    </p>
                  </div>
                  {isCommish && m.user_id !== me && !rosterLocked && (
                    <button
                      className="text-xs text-red-300 font-semibold px-2 py-1"
                      onClick={() => {
                        if (confirm(`Remove ${m.profile?.display_name ?? 'this member'} from the league?`)) {
                          void act(() => removeMember(league.id, m.user_id));
                        }
                      }}
                    >
                      Remove
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>

        {!isCommish && !rosterLocked && (
          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              if (confirm(`Leave ${league.name}?`)) {
                void (async () => {
                  try {
                    await leaveLeague(league.id);
                    navigate('/', { replace: true });
                  } catch (e) {
                    setError(errorMessage(e));
                  }
                })();
              }
            }}
          >
            Leave league
          </Button>
        )}
      </div>
    </Screen>
  );
}

function InviteCard({ code, name }: { code: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const link = inviteUrl(code);
  async function share() {
    const text = `Join my Fantasy Fitness league "${name}". Code ${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Fantasy Fitness', text, url: link });
        return;
      }
    } catch {
      return; // cancelled
    }
    await navigator.clipboard?.writeText(`${text}\n${link}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <Card>
      <p className="text-sm text-ink-400 font-semibold">Invite friends</p>
      <div className="flex items-center justify-between mt-1">
        <p className="font-mono text-3xl font-black tracking-[0.25em]">{code}</p>
        <Button onClick={share} className="h-10 text-sm">
          {copied ? 'Copied!' : 'Share link'}
        </Button>
      </div>
      <p className="text-xs text-ink-400 mt-2 break-all">{link}</p>
    </Card>
  );
}

function NoSeason({ data }: { data: LeagueData }) {
  const needed = Math.max(0, MIN_MEMBERS - data.members.length);
  return (
    <Card className="text-center py-6">
      <div className="text-4xl mb-2">📅</div>
      <p className="font-bold">No season yet</p>
      <p className="text-sm text-ink-300 mt-1 mb-4">
        {data.isCommish
          ? 'Set the start date and rules, then everyone drafts their goals.'
          : 'Waiting for the commissioner to set up the season.'}
        {needed > 0 && ` You’ll need ${needed} more member${needed === 1 ? '' : 's'} to start.`}
      </p>
      {data.isCommish && (
        <LinkButton to={`/league/${data.league.id}/season`} className="w-full">
          Set up the season
        </LinkButton>
      )}
    </Card>
  );
}

function DraftPanel({ data, act }: { data: LeagueData; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { league, season, members, me, isCommish } = data;
  if (!season) return null;
  const myStatus = data.draftStatus.get(me);
  const waiting = awaitingMyReview(data).length;
  const allReady = members.every((m) => data.draftStatus.get(m.user_id)?.ready);
  const enough = members.length >= MIN_MEMBERS;
  const playoffsFit = season.playoff_size <= members.length;
  const canStart = allReady && enough && playoffsFit;

  async function start() {
    if (!confirm(`Start the season? Goals lock and week 1 begins ${formatDay(season!.start_date)}.`)) return;
    const seed = Math.floor(Math.random() * 2 ** 31);
    const schedule = generateSchedule(
      members.map((m) => m.user_id),
      season!.n_weeks,
      seed,
    ).map((week) => week.map((p) => ({ home: p.home, away: p.away })));
    await act(() => startSeason(season!.id, schedule));
  }

  return (
    <Card className="space-y-4">
      <div>
        <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300">Goal draft open</p>
        <p className="font-bold text-lg mt-1">
          Starts {formatDay(season.start_date)} · {season.n_weeks} weeks
          {season.playoff_size > 0 && ` + playoffs`}
        </p>
        <p className="text-sm text-ink-400">
          Draft closes {formatDateTime(season.draft_deadline)} ({timeUntil(season.draft_deadline)})
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <LinkButton to={`/league/${league.id}/goals`} variant={myStatus?.ready ? 'secondary' : 'primary'} className="flex-col h-auto py-2.5">
          <span>My goals</span>
          <span className="text-xs font-semibold opacity-75">
            {myStatus?.ready ? '✓ All approved' : `${myStatus?.goalCount ?? 0} of ${season.min_goals}–${season.max_goals}`}
          </span>
        </LinkButton>
        <LinkButton to={`/league/${league.id}/review`} variant={waiting > 0 ? 'primary' : 'secondary'} className="flex-col h-auto py-2.5">
          <span>Review goals</span>
          <span className="text-xs font-semibold opacity-75">{waiting > 0 ? `${waiting} waiting for you` : 'All caught up'}</span>
        </LinkButton>
      </div>

      {isCommish && (
        <div className="space-y-2 border-t border-white/5 pt-4">
          {!canStart && (
            <p className="text-sm text-ink-400">
              To start:{' '}
              {[
                !enough && `${MIN_MEMBERS - members.length} more member${MIN_MEMBERS - members.length === 1 ? '' : 's'}`,
                !allReady && 'everyone’s goals approved',
                enough && !playoffsFit && 'fewer playoff spots than members',
              ]
                .filter(Boolean)
                .join(', ')}
              .
            </p>
          )}
          <div className="flex gap-2">
            <LinkButton to={`/league/${league.id}/season`} variant="secondary" className="h-10 text-sm">
              Edit season
            </LinkButton>
            <Button className="flex-1 h-10 text-sm" disabled={!canStart} onClick={() => void start()}>
              Start the season 🏁
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function SchedulePanel({ data }: { data: LeagueData }) {
  const { season, matchups, me, memberById, league } = data;
  const [showAll, setShowAll] = useState(false);
  if (!season) return null;
  const today = localDate(league.timezone);
  const current = weekIndexFor(season.start_date, today);
  const name = (id: string | null) =>
    id ? `${memberById.get(id)?.profile?.avatar_emoji ?? ''} ${memberById.get(id)?.profile?.display_name ?? '?'}` : '📊 League median';

  const weeks = Array.from({ length: season.n_weeks }, (_, w) => ({
    w,
    games: matchups.filter((m) => m.week_index === w && !m.is_playoff),
  }));
  const shown = showAll ? weeks : weeks.filter(({ w }) => w >= Math.max(current, 0) && w <= Math.max(current, 0) + 1);

  return (
    <Card className="space-y-4">
      <p className="font-bold">Schedule</p>
      <div className="space-y-4">
        {shown.map(({ w, games }) => (
          <div key={w}>
            <Link to={`/league/${league.id}/week/${w}`} className="block text-sm font-semibold text-ink-300 mb-1.5">
              Week {w + 1} · {formatDay(addDays(season.start_date, w * 7), { month: 'short', day: 'numeric' })}
              {w === current && <span className="text-lime-300"> · this week</span>}
              {w <= season.last_scored_week && <span className="text-ink-500"> · final</span>} ›
            </Link>
            <ul className="space-y-1.5">
              {games.map((g) => {
                const mine = g.home_id === me || g.away_id === me;
                return (
                  <li
                    key={g.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${mine ? 'bg-lime-300/10 ring-1 ring-lime-300/30' : 'bg-white/5'}`}
                  >
                    <span className="truncate">{name(g.home_id)}</span>
                    <span className="text-ink-500 text-xs px-2">vs</span>
                    <span className="truncate text-right">{name(g.away_id)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <button className="text-sm font-semibold text-ink-300" onClick={() => setShowAll(!showAll)}>
        {showAll ? 'Show less' : 'Full schedule'}
      </button>
    </Card>
  );
}

// ── Season in play ───────────────────────────────────────────────────────────

/** The week to feature: this week, clamped to the season. */
const featuredWeek = (data: LeagueData) => Math.min(Math.max(data.week, 0), data.season!.n_weeks - 1);

function ThisWeek({ data }: { data: LeagueData }) {
  const { season, me, league } = data;
  if (!season) return null;
  const w = featuredWeek(data);
  const scores = data.scoresForWeek(w);
  const byUser = new Map(scores.map((s) => [s.userId, s.score]));
  const med = median(scores.map((s) => s.score));
  const opp = opponentOf(data, w, me);
  const phase = weekPhase(data, w);
  const mine = byUser.get(me);
  const theirs = opp ? byUser.get(opp) : med;
  const label = { upcoming: 'Up first', live: 'This week · live', locking: 'Last week · locking Monday noon', final: 'Final' }[phase];

  return (
    <Link to={`/league/${league.id}/week/${w}`} className="block">
      <Card className="space-y-3 active:bg-white/[0.06]">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300">{label}</p>
          <p className="text-sm text-ink-400 font-semibold">
            Week {w + 1} of {season.n_weeks}
          </p>
        </div>
        {opp === undefined ? (
          <p className="text-sm text-ink-300">You’re not on this week’s schedule.</p>
        ) : (
          <>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Who data={data} id={me} />
              <span className="text-ink-500 text-xs">vs</span>
              <Who data={data} id={opp} align="right" />
            </div>
            <div className="flex items-end justify-between">
              <p className={`text-4xl font-black tabular-nums ${mine !== undefined && theirs !== undefined && mine > theirs ? 'text-lime-300' : ''}`}>
                {phase === 'upcoming' ? '–' : fmtScore(mine)}
              </p>
              <p className={`text-4xl font-black tabular-nums ${mine !== undefined && theirs !== undefined && theirs > mine ? 'text-lime-300' : ''}`}>
                {phase === 'upcoming' ? '–' : fmtScore(theirs)}
              </p>
            </div>
            {season.vs_median && phase !== 'upcoming' && (
              <p className="text-xs text-ink-400">
                League median {fmtScore(med)} ·{' '}
                {mine === undefined ? '' : mine > med ? 'you’re above it' : mine < med ? 'you’re below it' : 'you’re right on it'}
              </p>
            )}
          </>
        )}
        <p className="text-sm font-semibold text-ink-300">See the matchup ›</p>
      </Card>
    </Link>
  );
}

function MyWeek({ data }: { data: LeagueData }) {
  const { season, me, league } = data;
  if (!season) return null;
  const w = featuredWeek(data);
  const mine = data.scoresForWeek(w).find((s) => s.userId === me);
  if (!mine?.goals.length) return null;
  const count = (goalId: string) => data.logs.filter((l) => l.goal_id === goalId && weekIndexFor(season.start_date, l.logged_for) === w).length;
  return (
    <Card>
      <p className="font-bold mb-1">
        Your goals <span className="text-ink-400 font-normal">· week {w + 1}</span>
      </p>
      {mine.goals.map((g) => (
        <GoalProgress
          key={g.goalId}
          templateId={data.goalById.get(g.goalId)?.template_id ?? ''}
          g={g}
          logCount={count(g.goalId)}
          to={`/league/${league.id}/log/${g.goalId}`}
        />
      ))}
    </Card>
  );
}

function Standings({ data }: { data: LeagueData }) {
  const { season } = data;
  if (!season) return null;
  const played = season.last_scored_week + 1;
  return (
    <Card>
      <div className="flex items-baseline justify-between mb-2">
        <p className="font-bold">Standings</p>
        <p className="text-xs text-ink-400">{played ? `After week ${played}` : 'After week 1 locks'}</p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-ink-400 text-xs">
            <th className="text-left font-semibold pb-1 w-6">#</th>
            <th className="text-left font-semibold pb-1">Member</th>
            <th className="text-right font-semibold pb-1">W-L-T</th>
            <th className="text-right font-semibold pb-1">PF</th>
          </tr>
        </thead>
        <tbody>
          {data.table.map((r, i) => {
            const m = data.memberById.get(r.userId);
            return (
              <tr key={r.userId} className={`border-t border-white/5 ${r.userId === data.me ? 'text-lime-300' : ''}`}>
                <td className="py-2 text-ink-400">{i + 1}</td>
                <td className="py-2 truncate max-w-0 w-full">
                  {m?.profile?.avatar_emoji} {m?.profile?.display_name ?? '?'}
                </td>
                <td className="py-2 text-right tabular-nums whitespace-nowrap">
                  {r.wins}-{r.losses}-{r.ties}
                </td>
                <td className="py-2 text-right tabular-nums pl-3">{r.pointsFor.toFixed(0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {season.vs_median && <p className="text-xs text-ink-400 mt-2">Each week counts twice: your matchup and the league median.</p>}
    </Card>
  );
}

function Activity({ data }: { data: LeagueData }) {
  const [more, setMore] = useState(false);
  const recent = data.logs.slice(0, more ? 40 : 8);
  if (!recent.length) {
    return (
      <Card>
        <p className="font-bold mb-1">Activity</p>
        <p className="text-sm text-ink-400">No logs yet. Be the first.</p>
      </Card>
    );
  }
  return (
    <Card>
      <p className="font-bold mb-2">Activity</p>
      <ul className="space-y-2.5">
        {recent.map((l) => {
          const m = data.memberById.get(l.user_id);
          const goal = data.goalById.get(l.goal_id);
          if (!goal) return null;
          const t = getTemplate(goal.template_id);
          return (
            <li key={l.id} className="flex items-start gap-2 text-sm">
              <span className="text-lg leading-5">{t.emoji}</span>
              <div className="flex-1 min-w-0">
                <p>
                  <b>{l.user_id === data.me ? 'You' : (m?.profile?.display_name ?? '?')}</b> · {t.name}: {formatLog(t, l.value)}
                </p>
                <p className="text-xs text-ink-400 truncate">
                  {ago(l.created_at)}
                  {l.logged_for !== data.today && ` · for ${formatDay(l.logged_for)}`}
                  {l.note && ` · “${l.note}”`}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {data.logs.length > 8 && (
        <button className="text-sm font-semibold text-ink-300 mt-3" onClick={() => setMore(!more)}>
          {more ? 'Show less' : 'Show more'}
        </button>
      )}
    </Card>
  );
}

function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
