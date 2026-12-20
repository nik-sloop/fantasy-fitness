import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { Card, ErrorText, LinkButton, Screen, Spinner } from '../components/ui';
import { myLeagues, type League } from '../lib/api';
import { pendingInvite, useAuth } from '../lib/auth';
import { errorMessage } from '../lib/supabase';

export default function Home() {
  const { session } = useAuth();
  const [leagues, setLeagues] = useState<(League & { member_count: number })[] | null>(null);
  const [error, setError] = useState('');
  const pending = pendingInvite.get();

  useEffect(() => {
    if (!session) return;
    myLeagues(session.user.id).then(setLeagues, (e) => setError(errorMessage(e)));
  }, [session]);

  // Finish an invite that started before sign-in.
  if (pending) return <Navigate to={`/join/${pending}`} replace />;

  return (
    <Screen title="Your leagues">
      <ErrorText>{error}</ErrorText>
      {leagues === null && !error && (
        <div className="py-16 grid place-items-center">
          <Spinner />
        </div>
      )}

      {leagues?.length === 0 && (
        <Card className="text-center py-8">
          <div className="text-5xl mb-3">🏟️</div>
          <p className="font-bold text-lg">No leagues yet</p>
          <p className="text-ink-300 text-sm mt-1">Start one and invite 3–11 friends, or join with a code.</p>
        </Card>
      )}

      <div className="space-y-3">
        {leagues?.map((l) => (
          <Link key={l.id} to={`/league/${l.id}`} className="block">
            <Card className="flex items-center gap-3 active:bg-white/[0.07]">
              <span className="text-3xl">🏆</span>
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{l.name}</p>
                <p className="text-sm text-ink-400">
                  {l.member_count} {l.member_count === 1 ? 'member' : 'members'}
                  {l.commissioner_id === session?.user.id && ' · You’re the commish'}
                </p>
              </div>
              <span className="text-ink-500">›</span>
            </Card>
          </Link>
        ))}
      </div>

      {leagues && (
        <div className="grid grid-cols-2 gap-3 mt-6">
          <LinkButton to="/league/new">Start a league</LinkButton>
          <LinkButton to="/join" variant="secondary">
            Join with code
          </LinkButton>
        </div>
      )}
    </Screen>
  );
}
