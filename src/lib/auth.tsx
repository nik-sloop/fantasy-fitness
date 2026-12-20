import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getProfile, type Profile } from './api';
import { supabase } from './supabase';

interface AuthState {
  /** undefined while the stored session is loading. */
  session: Session | null | undefined;
  /** undefined while loading; null = signed in but no profile yet. */
  profile: Profile | null | undefined;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const userId = session?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return setProfile(null);
    try {
      setProfile(await getProfile(userId));
    } catch {
      setProfile(null);
    }
  }, [userId]);

  // Keyed on the user id (not the session object, which changes on every token refresh).
  const sessionLoaded = session !== undefined;
  useEffect(() => {
    if (!sessionLoaded) return;
    setProfile(undefined);
    void refreshProfile();
  }, [sessionLoaded, refreshProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return <AuthContext.Provider value={{ session, profile, refreshProfile, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Invite code saved across the sign-in flow so the join can finish afterwards. */
const PENDING = 'ff-pending-invite';
export const pendingInvite = {
  get: () => localStorage.getItem(PENDING),
  set: (code: string) => localStorage.setItem(PENDING, code.toUpperCase()),
  clear: () => localStorage.removeItem(PENDING),
};
