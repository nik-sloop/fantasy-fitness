import { useState } from 'react';
import { Button, Card, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { ProfileForm } from './ProfileSetup';

export default function Me() {
  const { session, signOut } = useAuth();
  const [saved, setSaved] = useState(false);

  return (
    <Screen title="Me">
      <div className="space-y-5">
        <Card>
          <ProfileForm submitLabel={saved ? 'Saved ✓' : 'Save profile'} onDone={() => setSaved(true)} />
        </Card>
        <p className="text-sm text-ink-400 text-center">Signed in as {session?.user.email}</p>
        <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </Screen>
  );
}
