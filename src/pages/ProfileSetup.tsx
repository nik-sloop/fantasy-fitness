import { useState, type FormEvent } from 'react';
import { Avatar, Button, ErrorText, Field } from '../components/ui';
import { saveProfile } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/supabase';

export const EMOJIS = ['💪', '🏃', '🚴', '🏋️', '🧘', '🏊', '🥊', '⛹️', '🧗', '🤸', '🔥', '⚡', '🦁', '🐺', '🦅', '🐢', '🦍', '🐻', '🦈', '🚀', '👑', '🌮', '🍕', '🥑'];

export function ProfileForm({ onDone, submitLabel }: { onDone?: () => void; submitLabel: string }) {
  const { session, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [emoji, setEmoji] = useState(profile?.avatar_emoji ?? '💪');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    setError('');
    try {
      await saveProfile(session.user.id, name, emoji);
      await refreshProfile();
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex justify-center">
        <Avatar emoji={emoji} size="lg" />
      </div>
      <Field label="Display name" required maxLength={40} placeholder="What your league calls you" value={name} onChange={(e) => setName(e.target.value)} />
      <div>
        <span className="block text-sm font-semibold text-ink-300 mb-2">Avatar</span>
        <div className="grid grid-cols-8 gap-1.5">
          {EMOJIS.map((e) => (
            <button
              type="button"
              key={e}
              aria-label={`Avatar ${e}`}
              aria-pressed={emoji === e}
              onClick={() => setEmoji(e)}
              className={`aspect-square rounded-xl text-2xl grid place-items-center ${emoji === e ? 'bg-lime-300/25 ring-2 ring-lime-300' : 'bg-white/5'}`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={busy} disabled={!name.trim()} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}

export default function ProfileSetup() {
  return (
    <div className="min-h-dvh px-5 py-10 max-w-sm mx-auto pt-[calc(env(safe-area-inset-top)+2.5rem)]">
      <h1 className="text-2xl font-black mb-1">Set up your profile</h1>
      <p className="text-ink-300 mb-6">This is how you’ll show up in your league.</p>
      <ProfileForm submitLabel="Let’s go" />
    </div>
  );
}
