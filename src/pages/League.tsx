import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LeagueLoader } from '../components/LeagueLoader';
import { Avatar, Button, Card, ErrorText, LinkButton, Screen } from '../components/ui';
import { addDays, generateSchedule, localDate, median, weekIndexFor } from '../core';
import { inviteUrl, leaveLeague, removeMember, renameLeague } from '../lib/api';
import { formatDateTime, formatDay, timeUntil } from '../lib/dates';
import { startSeason } from '../lib/season';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';
import { fmtScore, GoalProgress, weekName, Who } from '../components/play';
import { FeedList } from './Feed';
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

        {season?.status === 'complete' && (
          <>
            <Recap data={data} />
            {data.bracket && <BracketCard data={data} />}
            <Standings data={data} />
          </>
        )}
        {(!season || season.status === 'complete') && <NoSeason data={data} />}
        {season?.status === 'draft' && <DraftPanel data={data} act={act} />}
        {(season?.status === 'active' || season?.status === 'playoffs') && (
          <>
            <ThisWeek data={data} />
            <MyWeek data={data} />
            {data.bracket && <BracketCard data={data} />}
            <Standings data={data} />
            <FeedPreview data={data} reload={reload} />
            {season.status === 'active' && <IrLink data={data} />}
            {data.week < season.n_weeks && <SchedulePanel data={data} />}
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
  const again = data.season?.status === 'complete';
  return (
    <Card className="text-center py-6">
      <div className="text-4xl mb-2">{again ? '🔁' : '📅'}</div>
      <p className="font-bold">{again ? 'Run it back?' : 'No season yet'}</p>
      <p className="text-sm text-ink-300 mt-1 mb-4">
        {data.isCommish
          ? 'Set the start date and rules, then everyone drafts their goals.'
          : 'Waiting for the commissioner to set up the season.'}
        {needed > 0 && ` You’ll need ${needed} more member${needed === 1 ? '' : 's'} to start.`}
      </p>
      {data.isCommish && (
        <LinkButton to={`/league/${data.league.id}/season`} className="w-full">
          {again ? 'Set up the next season' : 'Set up the season'}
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
const featuredWeek = (data: LeagueData) => Math.min(Math.max(data.week, 0), data.totalWeeks - 1);

function ThisWeek({ data }: { data: LeagueData }) {
  const { season, me, league } = data;
  if (!season) return null;
  const w = featuredWeek(data);
  const scores = data.scoresForWeek(w);
  const byUser = new Map(scores.map((s) => [s.userId, s.score]));
  const med = median(scores.map((s) => s.score));
  const ir = data.irByWeek.get(w) ?? new Set<string>();
  const playoff = w >= season.n_weeks;
  const opp = opponentOf(data, w, me);
  const oppOnIr = !!opp && ir.has(opp);
  const phase = weekPhase(data, w);
  const mine = byUser.get(me);
  const theirs = opp && !oppOnIr ? byUser.get(opp) : med;
  const label = { upcoming: 'Up first', live: 'This week · live', locking: 'Last week · locking Monday noon', final: 'Final' }[phase];
  const myRank = [...scores].sort((a, b) => b.score - a.score).findIndex((s) => s.userId === me) + 1;

  return (
    <Link to={`/league/${league.id}/week/${w}`} className="block">
      <Card className="space-y-3 active:bg-white/[0.06]">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300">{label}</p>
          <p className="text-sm text-ink-400 font-semibold">{playoff ? `🏆 ${weekName(season, w)}` : `Week ${w + 1} of ${season.n_weeks}`}</p>
        </div>
        {ir.has(me) ? (
          <p className="text-sm text-ink-300">🩹 You’re on IR this week. No win, no loss. Rest up.</p>
        ) : opp === undefined ? (
          <p className="text-sm text-ink-300">
            {playoff
              ? season.playoff_seeds?.includes(me)
                ? 'Your playoff opponent is set when last week locks (Monday noon).'
                : `Consolation ladder: you’re #${myRank || '–'} of ${scores.length} this week with ${fmtScore(mine)}.`
              : 'You’re not on this week’s schedule.'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Who data={data} id={me} />
              <span className="text-ink-500 text-xs">vs</span>
              <Who data={data} id={oppOnIr ? null : opp} align="right" />
            </div>
            {oppOnIr && <p className="text-xs text-ink-400">Your opponent is on IR, so you play the league median.</p>}
            <div className="flex items-end justify-between">
              <p className={`text-4xl font-black tabular-nums ${mine !== undefined && theirs !== undefined && mine > theirs ? 'text-lime-300' : ''}`}>
                {phase === 'upcoming' ? '–' : fmtScore(mine)}
              </p>
              <p className={`text-4xl font-black tabular-nums ${mine !== undefined && theirs !== undefined && theirs > mine ? 'text-lime-300' : ''}`}>
                {phase === 'upcoming' ? '–' : fmtScore(theirs)}
              </p>
            </div>
            {season.vs_median && !playoff && phase !== 'upcoming' && (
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
  const count = (goalId: string) => data.logs.filter((l) => l.goal_id === goalId && !l.voided && weekIndexFor(season.start_date, l.logged_for) === w).length;
  return (
    <Card>
      <p className="font-bold mb-1">
        Your goals <span className="text-ink-400 font-normal">· {weekName(season, w).toLowerCase()}</span>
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
  const played = Math.min(season.last_scored_week + 1, season.n_weeks);
  return (
    <Card>
      <div className="flex items-baseline justify-between mb-2">
        <p className="font-bold">Standings</p>
        <p className="text-xs text-ink-400">{played === season.n_weeks ? 'Final regular season' : played ? `After week ${played}` : 'After week 1 locks'}</p>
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


function IrLink({ data }: { data: LeagueData }) {
  const { season, me, league } = data;
  if (!season) return null;
  const used = data.social.ir.filter((r) => r.user_id === me).length;
  const left = season.ir_weeks_allowed - used;
  if (season.ir_weeks_allowed === 0) return null;
  return (
    <Link to={`/league/${league.id}/ir`} className="block">
      <Card className="flex items-center justify-between active:bg-white/[0.06]">
        <p className="font-semibold">🩹 Injured reserve</p>
        <p className="text-sm text-ink-400">
          {left} week{left === 1 ? '' : 's'} left ›
        </p>
      </Card>
    </Link>
  );
}

function FeedPreview({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const posts = data.social.posts.length;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <p className="font-bold">Feed</p>
        <Link to={`/league/${data.league.id}/feed`} className="text-sm font-semibold text-lime-300">
          Open the feed{posts ? ` · ${posts} post${posts === 1 ? '' : 's'}` : ''} ›
        </Link>
      </div>
      <FeedList data={data} reload={reload} limit={3} />
    </div>
  );
}

/** Playoff bracket: final scores where known, live scores for the round in play. */
function BracketCard({ data }: { data: LeagueData }) {
  const { season, bracket: b, league } = data;
  if (!season || !b) return null;
  const name = (id: string) => data.memberById.get(id)?.profile?.display_name ?? '?';
  const seed = (id: string) => b.seeds.indexOf(id) + 1;
  return (
    <Card className="space-y-4">
      <div className="flex items-baseline justify-between">
        <p className="font-bold">🏆 Playoffs</p>
        <p className="text-xs text-ink-400">Top {season.playoff_size} · better seed wins ties</p>
      </div>
      {b.rounds.map((r) => {
        const live = !r.games.every((g) => g.winner) ? new Map(data.scoresForWeek(r.week).map((s) => [s.userId, s.score])) : null;
        return (
          <Link key={r.week} to={`/league/${league.id}/week/${r.week}`} className="block space-y-1.5">
            <p className="text-sm font-semibold text-ink-300">
              {weekName(season, r.week)} · {formatDay(addDays(season.start_date, r.week * 7), { month: 'short', day: 'numeric' })}
              {live && r.week === data.week && <span className="text-lime-300"> · live</span>} ›
            </p>
            {r.games.map((g) => (
              <div key={g.home} className="rounded-xl bg-white/5 px-3 py-2 text-sm space-y-0.5">
                {[g.home, g.away].map((u) => {
                  const score = u === g.home ? g.homeScore : g.awayScore;
                  const shown = score ?? live?.get(u);
                  return (
                    <div key={u} className={`flex items-center gap-2 ${g.winner && g.winner !== u ? 'text-ink-500' : ''} ${u === data.me ? 'text-lime-300' : ''}`}>
                      <span className="w-4 text-xs text-ink-500">{seed(u)}</span>
                      <span className="flex-1 truncate">
                        {name(u)}
                        {g.winner === u && ' ✓'}
                      </span>
                      <span className="tabular-nums font-bold">{score === undefined && r.week > data.week ? '' : fmtScore(shown)}</span>
                    </div>
                  );
                })}
              </div>
            ))}
            {r.byes.length > 0 && <p className="text-xs text-ink-400">Bye: {r.byes.map(name).join(', ')}</p>}
          </Link>
        );
      })}
      {b.champion && (
        <p className="text-center font-bold text-lime-300">
          🏆 {name(b.champion)} {b.champion === data.me ? '(you!)' : ''} wins it all
        </p>
      )}
    </Card>
  );
}

function Recap({ data }: { data: LeagueData }) {
  const { season, table, me } = data;
  if (!season) return null;
  const name = (id: string) => (id === me ? 'You' : (data.memberById.get(id)?.profile?.display_name ?? '?'));
  const emoji = (id: string) => data.memberById.get(id)?.profile?.avatar_emoji ?? '💪';
  const champion = season.champion_id;

  const awards: { icon: string; title: string; who: string; detail: string }[] = [];
  if (data.bracket?.runnerUp) awards.push({ icon: '🥈', title: 'Runner-up', who: data.bracket.runnerUp, detail: 'Made the final' });
  if (table[0]) awards.push({ icon: '👑', title: 'Regular-season champ', who: table[0].userId, detail: `${table[0].wins}-${table[0].losses}-${table[0].ties}` });
  const mostPoints = [...table].sort((a, b) => b.pointsFor - a.pointsFor)[0];
  if (mostPoints?.pointsFor) awards.push({ icon: '📈', title: 'Most points', who: mostPoints.userId, detail: `${mostPoints.pointsFor.toFixed(0)} in the regular season` });
  const best = [...data.finalScores].sort((a, b) => b.score - a.score)[0];
  if (best) awards.push({ icon: '🔥', title: 'Best week', who: best.user_id, detail: `${fmtScore(best.score)} in ${weekName(season, best.week_index).toLowerCase()}` });
  const logCounts = new Map<string, number>();
  for (const l of data.logs) if (!l.voided) logCounts.set(l.user_id, (logCounts.get(l.user_id) ?? 0) + 1);
  const grinder = [...logCounts].sort((a, b) => b[1] - a[1])[0];
  if (grinder) awards.push({ icon: '📝', title: 'Grinder', who: grinder[0], detail: `${grinder[1]} logs` });
  const perfect = new Map<string, number>();
  for (let w = 0; w < data.totalWeeks; w++) {
    for (const s of data.scoresForWeek(w)) if (s.goals.length && s.goals.every((g) => g.pct >= 100)) perfect.set(s.userId, (perfect.get(s.userId) ?? 0) + 1);
  }
  const perfectTop = [...perfect].sort((a, b) => b[1] - a[1])[0];
  if (perfectTop) awards.push({ icon: '🎯', title: 'Perfectionist', who: perfectTop[0], detail: `${perfectTop[1]} weeks with every goal hit` });

  return (
    <Card className="space-y-4 border-lime-300/30 bg-lime-300/[0.06]">
      <div className="text-center space-y-1">
        <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300">Season complete</p>
        {champion ? (
          <>
            <div className="text-5xl">🏆</div>
            <p className="text-2xl font-black">
              {emoji(champion)} {name(champion)}
            </p>
            <p className="text-sm text-ink-300">{champion === me ? 'You’re the champion!' : 'League champion'}</p>
          </>
        ) : (
          <p className="font-bold">Season over</p>
        )}
      </div>
      <ul className="space-y-2">
        {awards.map((a) => (
          <li key={a.title} className="flex items-center gap-3">
            <span className="text-2xl w-8 text-center">{a.icon}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">
                {a.title}: {name(a.who)}
              </p>
              <p className="text-xs text-ink-400">{a.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
