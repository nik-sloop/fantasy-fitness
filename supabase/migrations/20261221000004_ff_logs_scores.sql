-- Fantasy Fitness phase 4: activity logs, final weekly scores, game results.
-- Scores are computed by the TypeScript core: live in the app, and final by
-- the ff-score Edge Function (service role) once a week locks.

-- ── Logs ────────────────────────────────────────────────────────────────────
create table public.ff_logs (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references public.ff_seasons (id) on delete cascade,
  goal_id    uuid not null references public.ff_goals (id) on delete cascade,
  user_id    uuid not null references public.ff_profiles (id) on delete cascade,
  logged_for date not null,
  value      numeric not null check (value >= 0 and value <= 1000000),
  note       text check (char_length(note) <= 140),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ff_logs_season_date on public.ff_logs (season_id, logged_for);
create index ff_logs_goal on public.ff_logs (goal_id);

/**
 * Can a log for this goal be dated `p_date` right now?
 * The season is active, the date is in the regular season and not in the
 * future (league time), and its week hasn't locked (Monday noon, league time).
 * Mirrors weekLockTime() in src/core/dates.ts.
 */
create function public.ff_log_open(p_goal uuid, p_date date)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.ff_goals g
    join public.ff_seasons s on s.id = g.season_id
    join public.ff_leagues l on l.id = s.league_id
    where g.id = p_goal
      and s.status = 'active'
      and p_date >= s.start_date
      and p_date < s.start_date + 7 * s.n_weeks
      and p_date <= (now() at time zone l.timezone)::date
      and now() < ((s.start_date + 7 * ((p_date - s.start_date) / 7 + 1)) + time '12:00') at time zone l.timezone
  );
$$;

-- The season always comes from the goal, so it can't be mismatched.
create function public.ff_logs_fill()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select season_id into new.season_id from public.ff_goals where id = new.goal_id;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end;
$$;
create trigger ff_logs_fill before insert or update on public.ff_logs
  for each row execute function public.ff_logs_fill();

-- ── Final results (written only by the scoring function) ────────────────────
alter table public.ff_seasons add column last_scored_week int not null default -1;

create table public.ff_weekly_scores (
  season_id   uuid not null references public.ff_seasons (id) on delete cascade,
  week_index  int  not null,
  user_id     uuid not null references public.ff_profiles (id) on delete cascade,
  score       numeric not null,
  goals       jsonb not null default '[]',
  is_ir       boolean not null default false,
  computed_at timestamptz not null default now(),
  primary key (season_id, week_index, user_id)
);

create table public.ff_game_results (
  season_id      uuid not null references public.ff_seasons (id) on delete cascade,
  week_index     int  not null,
  user_id        uuid not null references public.ff_profiles (id) on delete cascade,
  opponent       text not null, -- a user id, or 'median'
  outcome        text not null check (outcome in ('W', 'L', 'T')),
  points_for     numeric not null,
  points_against numeric not null,
  primary key (season_id, week_index, user_id, opponent)
);

-- ── Privileges & RLS ────────────────────────────────────────────────────────
revoke all on public.ff_logs, public.ff_weekly_scores, public.ff_game_results from anon, authenticated;
grant select on public.ff_logs, public.ff_weekly_scores, public.ff_game_results to authenticated;
grant insert (goal_id, user_id, logged_for, value, note) on public.ff_logs to authenticated;
grant update (logged_for, value, note) on public.ff_logs to authenticated;
grant delete on public.ff_logs to authenticated;

revoke execute on function public.ff_log_open(uuid, date), public.ff_logs_fill() from public, anon;
grant execute on function public.ff_log_open(uuid, date) to authenticated;

alter table public.ff_logs          enable row level security;
alter table public.ff_weekly_scores enable row level security;
alter table public.ff_game_results  enable row level security;

-- Everyone in the league sees everyone's logs (honor system + visibility).
create policy "members read logs" on public.ff_logs
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));
create policy "owner logs own goals while the week is open" on public.ff_logs
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.ff_goals g where g.id = goal_id and g.user_id = (select auth.uid()))
    and public.ff_log_open(goal_id, logged_for)
  );
create policy "owner edits own logs while the week is open" on public.ff_logs
  for update to authenticated
  using (user_id = (select auth.uid()) and public.ff_log_open(goal_id, logged_for))
  with check (user_id = (select auth.uid()) and public.ff_log_open(goal_id, logged_for));
create policy "owner deletes own logs while the week is open" on public.ff_logs
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.ff_log_open(goal_id, logged_for));

create policy "members read weekly scores" on public.ff_weekly_scores
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));
create policy "members read results" on public.ff_game_results
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));

-- Live scoreboards refresh when anyone logs.
alter publication supabase_realtime add table public.ff_logs;
