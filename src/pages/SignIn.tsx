import { useState, type FormEvent } from 'react';
import { Button, Card, ErrorText, Field, InstallHint } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';

export default function SignIn() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        // If the project requires email confirmation there's no session yet.
        if (!data.session) setNotice('Check your email to confirm your account, then come back and sign in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col justify-center px-5 py-10 max-w-sm mx-auto gap-6 pt-[calc(env(safe-area-inset-top)+2.5rem)]">
      <div className="text-center">
        <div className="text-6xl mb-3">🏆</div>
        <h1 className="text-3xl font-black tracking-tight">Fantasy Fitness</h1>
        <p className="text-ink-300 mt-2">Set your goals. Face a friend every week. Win the season.</p>
      </div>

      <InstallHint />

      <Card>
        <div className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-xl bg-white/5" role="tablist">
          {(['signup', 'signin'] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`h-10 rounded-lg text-sm font-bold ${mode === m ? 'bg-white/10 text-white' : 'text-ink-400'}`}
            >
              {m === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field
            label="Password"
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={mode === 'signup' ? 'At least 6 characters.' : undefined}
          />
          <ErrorText>{error}</ErrorText>
          {notice && <p className="text-sm text-lime-200 bg-lime-300/10 rounded-lg px-3 py-2">{notice}</p>}
          <Button type="submit" loading={busy} className="w-full">
            {mode === 'signup' ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
