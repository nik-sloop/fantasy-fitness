-- Fantasy Fitness phase 5: IR weeks, flags and voided logs, the league feed
-- (posts, comments, reactions), and playoffs / season completion.

-- ── Playoffs & completion ───────────────────────────────────────────────────
-- Written only by the ff-score function (service role).
alter table public.ff_seasons
  add column playoff_seeds uuid[],
  add column champion_id   uuid references public.ff_profiles (id),
  add column completed_at  timestamptz;

-- Playoff rounds are added by ff-score; this makes that insert idempotent.
create unique index ff_matchups_one_game_per_week on public.ff_matchups (season_id, week_index, home_id);

create function public.ff_playoff_rounds(p_size int)
returns int language sql immutable set search_path = ''
as $$ select case p_size when 6 then 3 when 4 then 2 else 0 end $$;

/**
 * Logging now also covers playoff weeks (everyone keeps logging; non-playoff
 * members play for the consolation ladder). Same lock rule: Monday noon.
 * Mirrors weekLockTime() and totalWeeks() in src/core.
 */
create or replace function public.ff_log_open(p_goal uuid, p_date date)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.ff_goals g
    join public.ff_seasons s on s.id = g.season_id
    join public.ff_leagues l on l.id = s.league_id
    where g.id = p_goal
      and s.status in ('active', 'playoffs')
      and p_date >= s.start_date
      and p_date < s.start_date + 7 * (s.n_weeks + public.ff_playoff_rounds(s.playoff_size))
      and p_date <= (now() at time zone l.timezone)::date
      and now() < ((s.start_date + 7 * ((p_date - s.start_date) / 7 + 1)) + time '12:00') at time zone l.timezone
  );
$$;

-- ── IR weeks ────────────────────────────────────────────────────────────────
create table public.ff_ir_weeks (
  season_id   uuid not null references public.ff_seasons (id) on delete cascade,
  user_id     uuid not null references public.ff_profiles (id) on delete cascade,
  week_index  int  not null check (week_index >= 0),
  reason      text check (char_length(reason) <= 140),
  declared_by uuid not null default auth.uid() references public.ff_profiles (id),
  created_at  timestamptz not null default now(),
  primary key (season_id, user_id, week_index)
);

/**
 * Can `p_user` take an IR week in week `p_week`? Regular season only, before the
 * week starts (Monday 00:00 league time), within the season's allowance.
 * The caller must be that member or the commissioner.
 */
create function public.ff_ir_allowed(p_season uuid, p_user uuid, p_week int)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.ff_seasons s
    join public.ff_leagues l on l.id = s.league_id
    where s.id = p_season
      and s.status = 'active'
      and p_week >= 0 and p_week < s.n_weeks
      and now() < (s.start_date + 7 * p_week)::timestamp at time zone l.timezone
      and exists (select 1 from public.ff_league_members m where m.league_id = l.id and m.user_id = p_user)
      and (p_user = (select auth.uid()) or l.commissioner_id = (select auth.uid()))
      and (select count(*) from public.ff_ir_weeks i where i.season_id = s.id and i.user_id = p_user) < s.ir_weeks_allowed
  );
$$;

-- Cancelling uses the same window, without the allowance check.
create function public.ff_ir_cancellable(p_season uuid, p_user uuid, p_week int)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.ff_seasons s
    join public.ff_leagues l on l.id = s.league_id
    where s.id = p_season
      and s.status = 'active'
      and now() < (s.start_date + 7 * p_week)::timestamp at time zone l.timezone
      and (p_user = (select auth.uid()) or l.commissioner_id = (select auth.uid()))
  );
$$;

-- ── Flags & voids ───────────────────────────────────────────────────────────
alter table public.ff_logs add column voided boolean not null default false;

create table public.ff_log_flags (
  log_id     uuid not null references public.ff_logs (id) on delete cascade,
  user_id    uuid not null references public.ff_profiles (id) on delete cascade,
  reason     text check (char_length(reason) <= 140),
  created_at timestamptz not null default now(),
  primary key (log_id, user_id)
);

-- Commissioner voids (or restores) a log while its week is still open.
create function public.ff_void_log(p_log uuid, p_voided boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare lg public.ff_logs;
begin
  select * into lg from public.ff_logs where id = p_log;
  if not found or not public.ff_is_member(public.ff_season_league(lg.season_id)) then raise exception 'log not found'; end if;
  if not public.ff_is_commissioner(public.ff_season_league(lg.season_id)) then raise exception 'only the commissioner can void logs'; end if;
  if not public.ff_log_open(lg.goal_id, lg.logged_for) then raise exception 'that week is locked'; end if;
  update public.ff_logs set voided = p_voided where id = p_log;
end;
$$;

-- ── Feed: posts (trash talk, comments on logs) and reactions ────────────────
create table public.ff_posts (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references public.ff_leagues (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.ff_profiles (id) on delete cascade,
  log_id     uuid references public.ff_logs (id) on delete cascade, -- set = a comment on that log
  body       text not null check (char_length(trim(body)) between 1 and 280),
  created_at timestamptz not null default now()
);
create index ff_posts_league_time on public.ff_posts (league_id, created_at desc);
create index ff_posts_log on public.ff_posts (log_id) where log_id is not null;

create table public.ff_reactions (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references public.ff_leagues (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.ff_profiles (id) on delete cascade,
  log_id     uuid references public.ff_logs (id) on delete cascade,
  post_id    uuid references public.ff_posts (id) on delete cascade,
  emoji      text not null check (emoji in ('🔥', '💪', '👏', '😂', '👀', '💀')),
  created_at timestamptz not null default now(),
  check ((log_id is null) <> (post_id is null)),
  unique (user_id, log_id, emoji),
  unique (user_id, post_id, emoji)
);
create index ff_reactions_league on public.ff_reactions (league_id);

-- A comment's or reaction's league always comes from its target.
create function public.ff_posts_fill()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.log_id is not null then
    select public.ff_season_league(season_id) into new.league_id from public.ff_logs where id = new.log_id;
    if new.league_id is null then raise exception 'log not found'; end if;
  end if;
  return new;
end;
$$;
create trigger ff_posts_fill before insert on public.ff_posts for each row execute function public.ff_posts_fill();

create function public.ff_reactions_fill()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.log_id is not null then
    select public.ff_season_league(season_id) into new.league_id from public.ff_logs where id = new.log_id;
  else
    select league_id into new.league_id from public.ff_posts where id = new.post_id;
  end if;
  if new.league_id is null then raise exception 'reaction target not found'; end if;
  return new;
end;
$$;
create trigger ff_reactions_fill before insert on public.ff_reactions for each row execute function public.ff_reactions_fill();

-- ── Privileges & RLS ────────────────────────────────────────────────────────
revoke all on public.ff_ir_weeks, public.ff_log_flags, public.ff_posts, public.ff_reactions from anon, authenticated;
grant select, delete on public.ff_ir_weeks, public.ff_log_flags, public.ff_posts, public.ff_reactions to authenticated;
grant insert (season_id, user_id, week_index, reason) on public.ff_ir_weeks to authenticated;
grant insert (log_id, user_id, reason) on public.ff_log_flags to authenticated;
grant insert (league_id, user_id, log_id, body) on public.ff_posts to authenticated;
grant insert (league_id, user_id, log_id, post_id, emoji) on public.ff_reactions to authenticated;

revoke execute on function
  public.ff_ir_allowed(uuid, uuid, int), public.ff_ir_cancellable(uuid, uuid, int),
  public.ff_void_log(uuid, boolean), public.ff_posts_fill(), public.ff_reactions_fill()
from public, anon;
grant execute on function
  public.ff_ir_allowed(uuid, uuid, int), public.ff_ir_cancellable(uuid, uuid, int), public.ff_void_log(uuid, boolean)
to authenticated;

alter table public.ff_ir_weeks  enable row level security;
alter table public.ff_log_flags enable row level security;
alter table public.ff_posts     enable row level security;
alter table public.ff_reactions enable row level security;

create policy "members read IR" on public.ff_ir_weeks
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));
create policy "member or commissioner declares IR" on public.ff_ir_weeks
  for insert to authenticated
  with check (declared_by = (select auth.uid()) and public.ff_ir_allowed(season_id, user_id, week_index));
create policy "member or commissioner cancels IR before the week" on public.ff_ir_weeks
  for delete to authenticated using (public.ff_ir_cancellable(season_id, user_id, week_index));

create policy "members read flags" on public.ff_log_flags
  for select to authenticated
  using (exists (select 1 from public.ff_logs l where l.id = log_id));  -- ff_logs RLS limits to the league
create policy "members flag others' logs" on public.ff_log_flags
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.ff_logs l where l.id = log_id and l.user_id <> (select auth.uid()))
  );
create policy "flagger removes own flag" on public.ff_log_flags
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "members read posts" on public.ff_posts
  for select to authenticated using (public.ff_is_member(league_id));
create policy "members post" on public.ff_posts
  for insert to authenticated with check (user_id = (select auth.uid()) and public.ff_is_member(league_id));
create policy "author or commissioner deletes posts" on public.ff_posts
  for delete to authenticated using (user_id = (select auth.uid()) or public.ff_is_commissioner(league_id));

create policy "members read reactions" on public.ff_reactions
  for select to authenticated using (public.ff_is_member(league_id));
create policy "members react" on public.ff_reactions
  for insert to authenticated with check (user_id = (select auth.uid()) and public.ff_is_member(league_id));
create policy "reactor removes own reaction" on public.ff_reactions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Live feed.
alter publication supabase_realtime add table public.ff_posts, public.ff_reactions, public.ff_log_flags, public.ff_ir_weeks;
