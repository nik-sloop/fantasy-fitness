import { supabase } from './supabase';

export interface Profile {
  id: string;
  display_name: string;
  avatar_emoji: string;
  timezone: string;
}

export interface League {
  id: string;
  name: string;
  commissioner_id: string;
  invite_code: string;
  timezone: string;
  max_members: number;
  created_at: string;
}

export interface Member {
  user_id: string;
  role: 'commissioner' | 'member';
  joined_at: string;
  profile: Pick<Profile, 'display_name' | 'avatar_emoji'> | null;
}

export interface LeaguePreview {
  id: string;
  name: string;
  member_count: number;
  max_members: number;
  commissioner_name: string;
}

const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('ff_profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveProfile(userId: string, display_name: string, avatar_emoji: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('ff_profiles')
    .upsert({ id: userId, display_name: display_name.trim(), avatar_emoji, timezone: deviceTimezone() })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function myLeagues(userId: string): Promise<(League & { member_count: number })[]> {
  const { data, error } = await supabase
    .from('ff_league_members')
    .select('league:ff_leagues(*, ff_league_members(count))')
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });
  if (error) throw error;
  type Row = { league: (League & { ff_league_members: { count: number }[] }) | null };
  return ((data ?? []) as unknown as Row[])
    .map((r) => r.league)
    .filter((l): l is NonNullable<Row['league']> => !!l)
    .map(({ ff_league_members, ...l }) => ({ ...l, member_count: ff_league_members[0]?.count ?? 0 }));
}

export async function getLeague(id: string): Promise<League | null> {
  const { data, error } = await supabase.from('ff_leagues').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function leagueMembers(leagueId: string): Promise<Member[]> {
  const { data, error } = await supabase
    .from('ff_league_members')
    .select('user_id, role, joined_at, profile:ff_profiles(display_name, avatar_emoji)')
    .eq('league_id', leagueId)
    .order('joined_at');
  if (error) throw error;
  return (data ?? []) as unknown as Member[];
}

export async function createLeague(name: string): Promise<League> {
  const { data, error } = await supabase.rpc('ff_create_league', { p_name: name, p_timezone: deviceTimezone() });
  if (error) throw error;
  return data as League;
}

export async function previewLeague(code: string): Promise<LeaguePreview | null> {
  const { data, error } = await supabase.rpc('ff_league_preview', { p_code: code });
  if (error) throw error;
  return ((data as LeaguePreview[]) ?? [])[0] ?? null;
}

export async function joinLeague(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('ff_join_league', { p_code: code });
  if (error) throw error;
  return data as string;
}

export async function leaveLeague(leagueId: string): Promise<void> {
  const { error } = await supabase.rpc('ff_leave_league', { p_league: leagueId });
  if (error) throw error;
}

export async function removeMember(leagueId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('ff_league_members').delete().eq('league_id', leagueId).eq('user_id', userId);
  if (error) throw error;
}

export async function renameLeague(leagueId: string, name: string): Promise<void> {
  const { error } = await supabase.from('ff_leagues').update({ name: name.trim() }).eq('id', leagueId);
  if (error) throw error;
}

/** The shareable link for a league invite. */
export function inviteUrl(code: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/join/${code}`;
}
