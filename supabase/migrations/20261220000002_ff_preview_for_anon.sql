-- Invite links show "You're invited to <league>" before sign-in.
-- Exposes only name, member count and commissioner display name, by exact code.
grant execute on function public.ff_league_preview(text) to anon;
