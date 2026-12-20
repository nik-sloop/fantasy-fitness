import { useMemo, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { LeagueLoader } from '../components/LeagueLoader';
import { fmtScore, weekName } from '../components/play';
import { Avatar, Button, Card, ErrorText, Screen } from '../components/ui';
import { getTemplate, weekLockTime } from '../core';
import { formatDay } from '../lib/dates';
import { formatLog } from '../lib/logInput';
import { openDays, type LogRow } from '../lib/logs';
import { addPost, deletePost, flagLog, REACTIONS, toggleReaction, unflagLog, voidLog, type IrRow, type PostRow, type Reaction } from '../lib/social';
import { errorMessage } from '../lib/supabase';
import type { LeagueData } from '../lib/useLeague';

export default function Feed() {
  const { id = '' } = useParams();
  return (
    <LeagueLoader title="Feed" back={`/league/${id}`}>
      {(data, reload) => (
        <Screen title="Feed" back={`/league/${data.league.id}`}>
          <div className="space-y-4">
            <Composer data={data} reload={reload} />
            <FeedList data={data} reload={reload} />
          </div>
        </Screen>
      )}
    </LeagueLoader>
  );
}

type Item =
  | { kind: 'log'; at: string; log: LogRow }
  | { kind: 'post'; at: string; post: PostRow }
  | { kind: 'week'; at: string; week: number }
  | { kind: 'ir'; at: string; ir: IrRow };

/** Everything in the feed, newest first. */
export function feedItems(data: LeagueData): Item[] {
  const { season, league } = data;
  const items: Item[] = [
    ...data.logs.map((log): Item => ({ kind: 'log', at: log.created_at, log })),
    ...data.social.posts.filter((p) => !p.log_id).map((post): Item => ({ kind: 'post', at: post.created_at, post })),
    ...data.social.ir.map((ir): Item => ({ kind: 'ir', at: ir.created_at, ir })),
  ];
  if (season) {
    for (let w = 0; w <= season.last_scored_week; w++) {
      items.push({ kind: 'week', at: weekLockTime(season.start_date, w, league.timezone).toISOString(), week: w });
    }
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function FeedList({ data, reload, limit }: { data: LeagueData; reload: () => Promise<void>; limit?: number }) {
  const [shown, setShown] = useState(limit ?? 30);
  const [error, setError] = useState('');
  const items = useMemo(() => feedItems(data), [data]);
  const act = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!items.length) {
    return (
      <Card>
        <p className="text-sm text-ink-400">Nothing yet. Log something, or talk some trash.</p>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <ErrorText>{error}</ErrorText>
      {items.slice(0, shown).map((it) =>
        it.kind === 'log' ? (
          <LogItem key={`l${it.log.id}`} data={data} log={it.log} act={act} />
        ) : it.kind === 'post' ? (
          <PostItem key={`p${it.post.id}`} data={data} post={it.post} act={act} />
        ) : it.kind === 'week' ? (
          <WeekItem key={`w${it.week}`} data={data} week={it.week} />
        ) : (
          <IrItem key={`i${it.ir.user_id}${it.ir.week_index}`} data={data} ir={it.ir} />
        ),
      )}
      {limit === undefined && items.length > shown && (
        <Button variant="secondary" className="w-full" onClick={() => setShown(shown + 30)}>
          Show more
        </Button>
      )}
    </div>
  );
}

type Act = (fn: () => Promise<unknown>) => Promise<void>;

const nameOf = (data: LeagueData, id: string) => (id === data.me ? 'You' : (data.memberById.get(id)?.profile?.display_name ?? 'Someone'));

function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

function Composer({ data, reload }: { data: LeagueData; reload: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true);
    setError('');
    try {
      await addPost(data.league.id, data.me, text);
      setText('');
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="space-y-2">
      <textarea
        value={text}
        maxLength={280}
        rows={2}
        onChange={(e) => setText(e.target.value)}
        placeholder="Talk some trash…"
        className="w-full rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-base placeholder:text-ink-500 focus:outline-none focus:border-lime-300/60 resize-none"
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-ink-500">{text.length ? `${280 - text.length} left` : ''}</span>
        <Button className="h-10 text-sm" disabled={!text.trim()} loading={busy} onClick={() => void send()}>
          Post
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function Reactions({
  data,
  target,
  act,
  children,
}: {
  data: LeagueData;
  target: { log_id: string } | { post_id: string };
  act: Act;
  children?: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const key = 'log_id' in target ? target.log_id : target.post_id;
  const mine = data.social.reactions.filter((r) => (r.log_id ?? r.post_id) === key);
  const counts = REACTIONS.map((e) => ({ e, n: mine.filter((r) => r.emoji === e).length, me: mine.find((r) => r.emoji === e && r.user_id === data.me) }));
  const toggle = (e: Reaction) => {
    setPicking(false);
    void act(() => toggleReaction(data.league.id, data.me, target, e, counts.find((c) => c.e === e)?.me));
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {counts
        .filter((c) => c.n > 0)
        .map((c) => (
          <button
            key={c.e}
            onClick={() => toggle(c.e)}
            className={`h-7 px-2 rounded-full text-sm tabular-nums ${c.me ? 'bg-lime-300/20 ring-1 ring-lime-300/40' : 'bg-white/5'}`}
            title={mine.filter((r) => r.emoji === c.e).map((r) => nameOf(data, r.user_id)).join(', ')}
          >
            {c.e} {c.n}
          </button>
        ))}
      {picking ? (
        REACTIONS.map((e) => (
          <button key={e} onClick={() => toggle(e)} className="h-7 w-8 rounded-full bg-white/10 text-sm" aria-label={`React ${e}`}>
            {e}
          </button>
        ))
      ) : (
        <button onClick={() => setPicking(true)} className="h-7 px-2 rounded-full bg-white/5 text-sm text-ink-400" aria-label="Add reaction">
          ☺︎+
        </button>
      )}
      {children && <div className="ml-auto flex gap-3 text-xs font-semibold text-ink-400">{children}</div>}
    </div>
  );
}

function LogItem({ data, log, act }: { data: LeagueData; log: LogRow; act: Act }) {
  const [thread, setThread] = useState(false);
  const goal = data.goalById.get(log.goal_id);
  const member = data.memberById.get(log.user_id);
  if (!goal || !data.season) return null;
  const t = getTemplate(goal.template_id);
  const comments = data.social.posts.filter((p) => p.log_id === log.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const flags = data.social.flags.filter((f) => f.log_id === log.id);
  const myFlag = flags.find((f) => f.user_id === data.me);
  const open = openDays(data.season, data.league.timezone).includes(log.logged_for);
  const mine = log.user_id === data.me;

  return (
    <Card className={`space-y-2 py-3 ${log.voided ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        <Avatar emoji={member?.profile?.avatar_emoji ?? '💪'} />
        <div className="flex-1 min-w-0">
          <p className="text-sm">
            <b>{nameOf(data, log.user_id)}</b> <span className="text-ink-400">· {ago(log.created_at)}</span>
          </p>
          <p className={`font-semibold ${log.voided ? 'line-through' : ''}`}>
            {t.emoji} {t.name}: {formatLog(t, log.value)}
          </p>
          <p className="text-xs text-ink-400">
            for {formatDay(log.logged_for)}
            {log.note && <span className="text-ink-300"> · “{log.note}”</span>}
          </p>
          {(log.voided || flags.length > 0) && (
            <p className="text-xs mt-1">
              {log.voided && <span className="text-red-300 font-semibold">Voided by the commissioner. </span>}
              {flags.length > 0 && (
                <span className="text-amber-300">
                  👀 Flagged by {flags.map((f) => nameOf(data, f.user_id)).join(', ')}
                  {flags.some((f) => f.reason) && `: ${flags.filter((f) => f.reason).map((f) => `“${f.reason}”`).join(' ')}`}
                </span>
              )}
            </p>
          )}
        </div>
      </div>
      <Reactions data={data} target={{ log_id: log.id }} act={act}>
        <button onClick={() => setThread(!thread)} aria-label={`Comments (${comments.length})`}>
          💬{comments.length ? ` ${comments.length}` : ''}
        </button>
        {!mine &&
          (myFlag ? (
            <button onClick={() => void act(() => unflagLog(log.id, data.me))}>Unflag</button>
          ) : (
            <button
              aria-label="Flag"
              onClick={() => {
                const reason = prompt('Flag this log? Add a reason (optional).');
                if (reason !== null) void act(() => flagLog(log.id, data.me, reason.trim().slice(0, 140) || null));
              }}
            >
              👀
            </button>
          ))}
        {data.isCommish && open && (flags.length > 0 || log.voided) && (
          <button
            className={log.voided ? 'text-lime-300' : 'text-red-300'}
            onClick={() => {
              if (confirm(log.voided ? 'Restore this log?' : 'Void this log? It won’t count toward the score.')) void act(() => voidLog(log.id, !log.voided));
            }}
          >
            {log.voided ? 'Restore' : 'Void'}
          </button>
        )}
      </Reactions>
      {thread && <Thread data={data} logId={log.id} comments={comments} act={act} />}
    </Card>
  );
}

function Thread({ data, logId, comments, act }: { data: LeagueData; logId: string; comments: PostRow[]; act: Act }) {
  const [text, setText] = useState('');
  return (
    <div className="space-y-2 border-t border-white/5 pt-2.5">
      {comments.map((c) => (
        <div key={c.id} className="text-sm flex gap-2">
          <p className="flex-1">
            <b>{nameOf(data, c.user_id)}</b> {c.body} <span className="text-xs text-ink-500">{ago(c.created_at)}</span>
          </p>
          {(c.user_id === data.me || data.isCommish) && (
            <button className="text-xs text-ink-500" onClick={() => void act(() => deletePost(c.id))} aria-label="Delete comment">
              ✕
            </button>
          )}
        </div>
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const body = text;
          setText('');
          void act(() => addPost(data.league.id, data.me, body, logId));
        }}
      >
        <input
          value={text}
          maxLength={280}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a comment"
          className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white/5 border border-white/10 text-base focus:outline-none focus:border-lime-300/60"
        />
        <Button className="h-10 text-sm" disabled={!text.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}

function PostItem({ data, post, act }: { data: LeagueData; post: PostRow; act: Act }) {
  const member = data.memberById.get(post.user_id);
  return (
    <Card className="space-y-2.5">
      <div className="flex items-start gap-3">
        <Avatar emoji={member?.profile?.avatar_emoji ?? '💪'} />
        <div className="flex-1 min-w-0">
          <p className="text-sm">
            <b>{nameOf(data, post.user_id)}</b> <span className="text-ink-400">· {ago(post.created_at)}</span>
          </p>
          <p className="whitespace-pre-wrap break-words">{post.body}</p>
        </div>
        {(post.user_id === data.me || data.isCommish) && (
          <button
            className="text-xs text-ink-500 p-1"
            aria-label="Delete post"
            onClick={() => {
              if (confirm('Delete this post?')) void act(() => deletePost(post.id));
            }}
          >
            ✕
          </button>
        )}
      </div>
      <Reactions data={data} target={{ post_id: post.id }} act={act} />
    </Card>
  );
}

function WeekItem({ data, week }: { data: LeagueData; week: number }) {
  const season = data.season!;
  const results = data.finalResults.filter((r) => r.week_index === week && r.opponent !== 'median' && r.outcome !== 'L');
  const seen = new Set<string>();
  const games = results.filter((r) => {
    const k = [r.user_id, r.opponent].sort().join();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const scores = data.finalScores.filter((s) => s.week_index === week).sort((a, b) => b.score - a.score);
  const top = scores[0];
  return (
    <Card className="border-lime-300/20 bg-lime-300/[0.05] space-y-2">
      <p className="text-[11px] uppercase tracking-wider font-bold text-lime-300">{weekName(season, week)} · final</p>
      <ul className="space-y-1 text-sm">
        {games.map((g) => (
          <li key={g.user_id}>
            <b>{nameOf(data, g.user_id)}</b> {g.outcome === 'T' ? 'tied' : 'beat'} <b>{nameOf(data, g.opponent)}</b>{' '}
            <span className="text-ink-400 tabular-nums">
              {fmtScore(g.points_for)}–{fmtScore(g.points_against)}
            </span>
          </li>
        ))}
      </ul>
      {top && (
        <p className="text-xs text-ink-300">
          🔥 Top score: {nameOf(data, top.user_id)} with {fmtScore(top.score)}
        </p>
      )}
    </Card>
  );
}

function IrItem({ data, ir }: { data: LeagueData; ir: IrRow }) {
  return (
    <Card>
      <p className="text-sm">
        🩹 <b>{nameOf(data, ir.user_id)}</b> {ir.user_id === data.me ? 'are' : 'is'} on IR for {weekName(data.season!, ir.week_index).toLowerCase()}
        {ir.reason && <span className="text-ink-400"> · “{ir.reason}”</span>}
        {ir.declared_by !== ir.user_id && <span className="text-ink-400"> (set by the commissioner)</span>}
      </p>
    </Card>
  );
}
