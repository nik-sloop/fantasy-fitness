import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button, ErrorText, Field, Screen } from '../components/ui';
import { createLeague } from '../lib/api';
import { errorMessage } from '../lib/supabase';

export default function CreateLeague() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const league = await createLeague(name);
      navigate(`/league/${league.id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Screen title="Start a league" back="/">
      <form onSubmit={submit} className="space-y-5">
        <Field
          label="League name"
          required
          maxLength={60}
          placeholder="The Sweat Equity League"
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint="You’ll be the commissioner. You can set up the season once your friends have joined."
        />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" loading={busy} disabled={!name.trim()} className="w-full">
          Create league
        </Button>
      </form>
    </Screen>
  );
}
