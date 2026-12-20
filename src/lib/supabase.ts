import { createClient } from '@supabase/supabase-js';

// The publishable key is meant to ship to browsers. Row-level security on the
// ff_ tables is what protects data. Never put a service-role key here.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://fvogpbastdtmiawkljmh.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_Dguq3_UA1H1YaRPCY8m2Fw_TmWtU_N8';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Hash routing owns the URL fragment, so don't parse auth tokens from it.
    detectSessionInUrl: false,
    storageKey: 'ff-auth',
  },
});

/** Turn a Supabase/Postgres error into something to show a person. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong.';
  const msg = typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  const known: Record<string, string> = {
    'invalid invite code': 'That invite code doesn’t match any league.',
    'league is full': 'That league is full.',
    'Invalid login credentials': 'Wrong email or password.',
    'User already registered': 'An account with that email already exists. Try signing in.',
    'season in progress': 'A season is in progress. The roster is locked until it ends.',
    'ff_seasons_one_open': 'This league already has a season set up.',
    'ff_goals_season_id_user_id_template_id_key': 'You already have that goal.',
    'ff_seasons_start_date_check': 'Seasons start on a Monday.',
  };
  for (const [k, v] of Object.entries(known)) if (msg.includes(k)) return v;
  return msg;
}
