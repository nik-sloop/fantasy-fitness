import { supabase } from './supabase';

export const REACTIONS = ['🔥', '💪', '👏', '😂', '👀', '💀'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface IrRow {
  user_id: string;
  week_index: number;
  reason: string | null;
  declared_by: string;
  created_at: string;
}

export interface FlagRow {
  log_id: string;
  user_id: string;
  reason: string | null;
  created_at: string;
}

export interface PostRow {
  id: string;
  user_id: string;
  /** Set: a comment on this log. */
  log_id: string | null;
  body: string;
  created_at: string;
}

export interface ReactionRow {
  id: string;
  user_id: string;
  log_id: string | null;
  post_id: string | null;
  emoji: Reaction;
}

export interface Social {
  ir: IrRow[];
  flags: FlagRow[];
  posts: PostRow[];
  reactions: ReactionRow[];
}

export const EMPTY_SOCIAL: Social = { ir: [], flags: [], posts: [], reactions: [] };

export async function loadSocial(leagueId: string, seasonId: string): Promise<Social> {
  const [ir, flags, posts, reactions] = await Promise.all([
    supabase.from('ff_ir_weeks').select('user_id, week_index, reason, declared_by, created_at').eq('season_id', seasonId),
    supabase.from('ff_log_flags').select('log_id, user_id, reason, created_at, log:ff_logs!inner(season_id)').eq('log.season_id', seasonId),
    supabase.from('ff_posts').select('id, user_id, log_id, body, created_at').eq('league_id', leagueId).order('created_at', { ascending: false }).limit(300),
    supabase.from('ff_reactions').select('id, user_id, log_id, post_id, emoji').eq('league_id', leagueId),
  ]);
  for (const r of [ir, flags, posts, reactions]) if (r.error) throw r.error;
  return {
    ir: ir.data ?? [],
    flags: (flags.data ?? []).map(({ log_id, user_id, reason, created_at }) => ({ log_id, user_id, reason, created_at })),
    posts: posts.data ?? [],
    reactions: (reactions.data ?? []) as ReactionRow[],
  };
}

// ── IR ───────────────────────────────────────────────────────────────────────

export async function declareIr(seasonId: string, userId: string, week: number, reason: string | null) {
  const { error } = await supabase.from('ff_ir_weeks').insert({ season_id: seasonId, user_id: userId, week_index: week, reason });
  if (error) throw error.code === '42501' ? new Error('Can’t take that IR week: it has started, or no IR weeks are left.') : error;
}

export async function cancelIr(seasonId: string, userId: string, week: number) {
  const { data, error } = await supabase
    .from('ff_ir_weeks')
    .delete()
    .eq('season_id', seasonId)
    .eq('user_id', userId)
    .eq('week_index', week)
    .select('week_index');
  if (error) throw error;
  if (!data?.length) throw new Error('That week has already started.');
}

// ── Flags & voids ────────────────────────────────────────────────────────────

export async function flagLog(logId: string, userId: string, reason: string | null) {
  const { error } = await supabase.from('ff_log_flags').insert({ log_id: logId, user_id: userId, reason });
  if (error) throw error;
}

export async function unflagLog(logId: string, userId: string) {
  const { error } = await supabase.from('ff_log_flags').delete().eq('log_id', logId).eq('user_id', userId);
  if (error) throw error;
}

export async function voidLog(logId: string, voided: boolean) {
  const { error } = await supabase.rpc('ff_void_log', { p_log: logId, p_voided: voided });
  if (error) throw error;
}

// ── Posts, comments, reactions ───────────────────────────────────────────────

export async function addPost(leagueId: string, userId: string, body: string, logId: string | null = null) {
  const { error } = await supabase.from('ff_posts').insert({ league_id: leagueId, user_id: userId, body: body.trim(), log_id: logId });
  if (error) throw error;
}

export async function deletePost(id: string) {
  const { error } = await supabase.from('ff_posts').delete().eq('id', id);
  if (error) throw error;
}

export async function toggleReaction(
  leagueId: string,
  userId: string,
  target: { log_id: string } | { post_id: string },
  emoji: Reaction,
  existing: ReactionRow | undefined,
) {
  const { error } = existing
    ? await supabase.from('ff_reactions').delete().eq('id', existing.id)
    : await supabase.from('ff_reactions').insert({ league_id: leagueId, user_id: userId, emoji, ...target });
  if (error) throw error;
}
