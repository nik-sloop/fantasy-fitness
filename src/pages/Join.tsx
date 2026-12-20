import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button, Card, ErrorText, Field, InstallHint, Screen, Spinner } from '../components/ui';
import { joinLeague, previewLeague, type LeaguePreview } from '../lib/api';
import { pendingInvite, useAuth } from '../lib/auth';
import { errorMessage } from '../lib/supabase';

export default function Join() {
  const { code: codeParam } = useParams();
  const code = codeParam?.toUpperCase();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<LeaguePreview | null | undefined>(code ? undefined : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!code) return;
    setPreview(undefined);
    setError('');
    previewLeague(code).then(
      (p) => {
        setPreview(p);
        if (!p) setError('That invite code doesn’t match any league.');
      },
      (e) => {
        setPreview(null);
        setError(errorMessage(e));
      },
    );
  }, [code]);

  function cancel() {
    pendingInvite.clear();
    navigate('/', { replace: true });
  }

  async function join() {
    if (!code) return;
    setBusy(true);
    setError('');
    try {
      const leagueId = await joinLeague(code);
      pendingInvite.clear();
      navigate(`/league/${leagueId}`, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      pendingInvite.clear();
    } finally {
      setBusy(false);
    }
  }

  function signInToJoin() {
    if (code) pendingInvite.set(code);
    navigate('/', { replace: true });
  }

  function submitCode(e: FormEvent) {
    e.preventDefault();
    const c = typed.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c) navigate(`/join/${c}`);
  }

  // No code in the URL: type one in.
  if (!code) {
    return (
      <Screen title="Join a league" back="/">
        <form onSubmit={submitCode} className="space-y-4">
          <Field
            label="Invite code"
            placeholder="ABC123"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={8}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="tracking-[0.3em] uppercase font-mono"
            hint="Ask your commissioner for the 6-character code."
          />
          <Button type="submit" className="w-full" disabled={!typed.trim()}>
            Find league
          </Button>
        </form>
      </Screen>
    );
  }

  const body = (
    <div className="space-y-5">
      {preview === undefined && (
        <div className="py-16 grid place-items-center">
          <Spinner />
        </div>
      )}
      {preview && (
        <Card className="text-center py-8">
          <p className="text-sm text-ink-400 font-semibold uppercase tracking-wider">You’re invited to</p>
          <p className="text-2xl font-black mt-2">{preview.name}</p>
          <p className="text-ink-300 mt-2 text-sm">
            Commissioner: {preview.commissioner_name} · {preview.member_count}/{preview.max_members} members
          </p>
        </Card>
      )}
      <ErrorText>{error}</ErrorText>

      {preview && session && (
        <Button className="w-full" loading={busy} onClick={join} disabled={preview.member_count >= preview.max_members}>
          {preview.member_count >= preview.max_members ? 'League is full' : 'Join league'}
        </Button>
      )}
      {preview && !session && (
        <>
          <InstallHint />
          <p className="text-sm text-ink-400 text-center">
            Code: <span className="font-mono font-bold text-white tracking-widest">{code}</span>. You can type this in the app after you install it.
          </p>
          <Button className="w-full" onClick={signInToJoin}>
            Sign up or sign in to join
          </Button>
        </>
      )}
      <Button variant="ghost" className="w-full" onClick={cancel}>
        {session ? 'Not now' : 'Back'}
      </Button>
    </div>
  );

  return session ? (
    <Screen title="Join league" nav={false}>
      {body}
    </Screen>
  ) : (
    <div className="min-h-dvh px-5 py-10 max-w-sm mx-auto pt-[calc(env(safe-area-inset-top)+2.5rem)]">{body}</div>
  );
}
