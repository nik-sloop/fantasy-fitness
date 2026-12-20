import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Avatar, Button, Card, ErrorText, Screen, Spinner } from '../components/ui';
import { getLeague, inviteUrl, leagueMembers, leaveLeague, removeMember, renameLeague, type League as LeagueT, type Member } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/supabase';

const MIN_MEMBERS = 4;

export default function League() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [league, setLeague] = useState<LeagueT | null | undefined>(undefined);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [l, m] = await Promise.all([getLeague(id), leagueMembers(id)]);
      setLeague(l);
      setMembers(m);
    } catch (e) {
      setError(errorMessage(e));
      setLeague(null);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (league === undefined) {
    return (
      <Screen title="League" back="/">
        <div className="py-16 grid place-items-center">
          <Spinner />
        </div>
      </Screen>
    );
  }
  if (league === null) {
    return (
      <Screen title="League" back="/">
        <ErrorText>{error || 'League not found, or you’re not a member.'}</ErrorText>
      </Screen>
    );
  }

  const me = session?.user.id;
  const isCommish = league.commissioner_id === me;
  const link = inviteUrl(league.invite_code);
  const needed = Math.max(0, MIN_MEMBERS - members.length);

  async function share() {
    const text = `Join my Fantasy Fitness league "${league!.name}". Code ${league!.invite_code}`;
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

  async function act(fn: () => Promise<void>) {
    setError('');
    try {
      await fn();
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
              if (name?.trim()) void act(async () => { await renameLeague(league.id, name); await load(); });
            }}
          >
            Rename
          </button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <ErrorText>{error}</ErrorText>

        <Card>
          <p className="text-sm text-ink-400 font-semibold">Invite friends</p>
          <div className="flex items-center justify-between mt-1">
            <p className="font-mono text-3xl font-black tracking-[0.25em]">{league.invite_code}</p>
            <Button onClick={share} className="h-10 text-sm">
              {copied ? 'Copied!' : 'Share link'}
            </Button>
          </div>
          <p className="text-xs text-ink-400 mt-2 break-all">{link}</p>
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <p className="font-bold">
              Members <span className="text-ink-400 font-normal">{members.length}/{league.max_members}</span>
            </p>
          </div>
          <ul className="divide-y divide-white/5">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 py-2.5">
                <Avatar emoji={m.profile?.avatar_emoji ?? '💪'} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">
                    {m.profile?.display_name ?? 'Unknown'}
                    {m.user_id === me && <span className="text-ink-400 font-normal"> (you)</span>}
                  </p>
                  {m.role === 'commissioner' && <p className="text-xs text-lime-300 font-semibold">Commissioner</p>}
                </div>
                {isCommish && m.user_id !== me && (
                  <button
                    className="text-xs text-red-300 font-semibold px-2 py-1"
                    onClick={() => {
                      if (confirm(`Remove ${m.profile?.display_name ?? 'this member'} from the league?`)) {
                        void act(async () => { await removeMember(league.id, m.user_id); await load(); });
                      }
                    }}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="text-center py-6">
          <div className="text-4xl mb-2">📅</div>
          <p className="font-bold">Season not started</p>
          <p className="text-sm text-ink-300 mt-1">
            {needed > 0
              ? `Invite ${needed} more ${needed === 1 ? 'person' : 'people'} to reach the 4-member minimum.`
              : 'Season setup and the goal draft are coming in the next update.'}
          </p>
        </Card>

        {!isCommish && (
          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              if (confirm(`Leave ${league.name}?`)) void act(async () => { await leaveLeague(league.id); navigate('/', { replace: true }); });
            }}
          >
            Leave league
          </Button>
        )}
      </div>
    </Screen>
  );
}
