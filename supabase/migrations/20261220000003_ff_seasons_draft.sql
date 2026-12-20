-- Fantasy Fitness phase 3: seasons, goal draft (league approval), schedule.
-- Game math (difficulty tiers, weekly targets) lives in the TypeScript core and
-- is never stored, so it can't drift. Only the commissioner's tier override is.

-- ── Seasons ─────────────────────────────────────────────────────────────────
create table public.ff_seasons (
  id               uuid primary key default gen_random_uuid(),
  league_id        uuid not null references public.ff_leagues (id) on delete cascade,
  status           text not null default 'draft' check (status in ('draft', 'active', 'playoffs', 'complete')),
  start_date       date not null check (extract(isodow from start_date) = 1), -- a Monday
  n_weeks          int  not null check (n_weeks between 8 and 12),
  playoff_size     int  not null default 4 check (playoff_size in (0, 4, 6)),
  vs_median        boolean not null default true,
  ir_weeks_allowed int  not null default 1 check (ir_weeks_allowed between 0 and 2),
  min_goals        int  not null default 3 check (min_goals between 1 and 5),
  max_goals        int  not null default 5 check (max_goals between 3 and 5),
  draft_deadline   timestamptz not null,
  started_at       timestamptz,
  created_at       timestamptz not null default now(),
  check (min_goals <= max_goals)
);
-- One season in progress per league.
create unique index ff_seasons_one_open on public.ff_seasons (league_id) where status <> 'complete';

-- ── Goals ───────────────────────────────────────────────────────────────────
create table public.ff_goals (
  id               uuid primary key default gen_random_uuid(),
  season_id        uuid not null references public.ff_seasons (id) on delete cascade,
  user_id          uuid not null references public.ff_profiles (id) on delete cascade,
  template_id      text not null check (template_id ~ '^[a-z0-9_]{1,40}$'),
  baseline         numeric not null check (baseline >= 0),
  target           numeric not null check (target >= 0),
  plan             text check (plan in ('steady', 'ramp')),
  threshold        numeric check (threshold >= 0),
  -- Set by the commissioner only (via RPC):
  commish_approved boolean not null default false,
  tier_override    text check (tier_override in ('maintain', 'push', 'stretch')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (season_id, user_id, template_id)
);
create index ff_goals_season_idx on public.ff_goals (season_id);

create table public.ff_goal_reviews (
  goal_id     uuid not null references public.ff_goals (id) on delete cascade,
  reviewer_id uuid not null references public.ff_profiles (id) on delete cascade,
  verdict     text not null check (verdict in ('approve', 'challenge')),
  comment     text check (char_length(comment) <= 280),
  dismissed   boolean not null default false, -- commissioner dismissed this challenge
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (goal_id, reviewer_id),
  check (verdict = 'approve' or char_length(coalesce(comment, '')) > 0)
);

-- ── Schedule ────────────────────────────────────────────────────────────────
create table public.ff_matchups (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references public.ff_seasons (id) on delete cascade,
  week_index int  not null check (week_index >= 0),
  home_id    uuid not null references public.ff_profiles (id),
  away_id    uuid references public.ff_profiles (id), -- null = plays the median
  is_playoff boolean not null default false
);
create index ff_matchups_season_week on public.ff_matchups (season_id, week_index);

-- ── Helpers ─────────────────────────────────────────────────────────────────
create function public.ff_season_league(p_season uuid)
returns uuid language sql stable security definer set search_path = ''
as $$ select league_id from public.ff_seasons where id = p_season $$;

create function public.ff_goal_season(p_goal uuid)
returns uuid language sql stable security definer set search_path = ''
as $$ select season_id from public.ff_goals where id = p_goal $$;

create function public.ff_is_commissioner(p_league uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.ff_leagues where id = p_league and commissioner_id = (select auth.uid())) $$;

create function public.ff_season_in_draft(p_season uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.ff_seasons where id = p_season and status = 'draft') $$;

/**
 * A goal is approved when:
 *   the commissioner approved it, OR
 *   there are no open (undismissed) challenges AND
 *     (a majority of the other members approved it OR the draft deadline passed).
 * Mirrors approvalStatus() in src/core/draft.ts.
 */
create function public.ff_goal_approved(p_goal uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  with g as (
    select g.id, g.commish_approved, s.league_id, s.draft_deadline
    from public.ff_goals g join public.ff_seasons s on s.id = g.season_id
    where g.id = p_goal
  ),
  counts as (
    select
      (select count(*) from public.ff_league_members m, g where m.league_id = g.league_id) - 1 as others,
      (select count(*) from public.ff_goal_reviews r where r.goal_id = p_goal and r.verdict = 'approve') as approvals,
      (select count(*) from public.ff_goal_reviews r where r.goal_id = p_goal and r.verdict = 'challenge' and not r.dismissed) as challenges
  )
  select coalesce(
    (select g.commish_approved
        or (c.challenges = 0 and (c.approvals >= floor(c.others / 2.0) + 1 or now() >= g.draft_deadline))
     from g, counts c),
    false);
$$;

-- ── Triggers ────────────────────────────────────────────────────────────────
-- Changing what a goal *is* restarts its review: reviews and commissioner
-- decisions about the old version no longer apply.
create function public.ff_goals_on_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (new.template_id, new.baseline, new.target, new.plan, new.threshold)
     is distinct from (old.template_id, old.baseline, old.target, old.plan, old.threshold) then
    delete from public.ff_goal_reviews where goal_id = new.id;
    new.commish_approved := false;
    new.tier_override := null;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger ff_goals_on_change before update on public.ff_goals
  for each row execute function public.ff_goals_on_change();

-- A reviewer changing their verdict or comment un-dismisses it.
create function public.ff_reviews_on_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if (new.verdict, new.comment) is distinct from (old.verdict, old.comment) then
    new.dismissed := false;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger ff_reviews_on_change before update on public.ff_goal_reviews
  for each row execute function public.ff_reviews_on_change();

-- ── Season RPCs (commissioner) ──────────────────────────────────────────────
create function public.ff_create_season(
  p_league uuid, p_start date, p_weeks int, p_playoffs int, p_vs_median boolean,
  p_ir_weeks int, p_max_goals int, p_deadline timestamptz)
returns public.ff_seasons
language plpgsql security definer set search_path = ''
as $$
declare s public.ff_seasons;
begin
  if not public.ff_is_commissioner(p_league) then raise exception 'only the commissioner can set up a season'; end if;
  if p_deadline > p_start::timestamptz + interval '1 day' then raise exception 'the draft deadline must be before the season starts'; end if;
  insert into public.ff_seasons (league_id, start_date, n_weeks, playoff_size, vs_median, ir_weeks_allowed, max_goals, draft_deadline)
  values (p_league, p_start, p_weeks, p_playoffs, p_vs_median, p_ir_weeks, p_max_goals, p_deadline)
  returning * into s;
  return s;
end;
$$;

create function public.ff_update_season(
  p_season uuid, p_start date, p_weeks int, p_playoffs int, p_vs_median boolean,
  p_ir_weeks int, p_max_goals int, p_deadline timestamptz)
returns public.ff_seasons
language plpgsql security definer set search_path = ''
as $$
declare s public.ff_seasons;
begin
  if not public.ff_is_commissioner(public.ff_season_league(p_season)) then raise exception 'only the commissioner can change the season'; end if;
  if not public.ff_season_in_draft(p_season) then raise exception 'the season has already started'; end if;
  if p_deadline > p_start::timestamptz + interval '1 day' then raise exception 'the draft deadline must be before the season starts'; end if;
  update public.ff_seasons set start_date = p_start, n_weeks = p_weeks, playoff_size = p_playoffs, vs_median = p_vs_median,
    ir_weeks_allowed = p_ir_weeks, max_goals = p_max_goals, draft_deadline = p_deadline
  where id = p_season returning * into s;
  return s;
end;
$$;

create function public.ff_cancel_season(p_season uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ff_is_commissioner(public.ff_season_league(p_season)) then raise exception 'only the commissioner can cancel the season'; end if;
  if not public.ff_season_in_draft(p_season) then raise exception 'the season has already started'; end if;
  delete from public.ff_seasons where id = p_season;
end;
$$;

/**
 * Starts the season. The schedule is generated by the commissioner's app (the
 * round-robin lives in the TypeScript core) and checked here:
 * p_schedule = [[{"home": uuid, "away": uuid|null}, …] per week, …]
 */
create function public.ff_start_season(p_season uuid, p_schedule jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s public.ff_seasons;
  members uuid[];
  m uuid;
  n int;
  week jsonb;
  pair jsonb;
  w int := 0;
  seen uuid[];
  h uuid;
  a uuid;
begin
  select * into s from public.ff_seasons where id = p_season for update;
  if s.id is null then raise exception 'season not found'; end if;
  if not public.ff_is_commissioner(s.league_id) then raise exception 'only the commissioner can start the season'; end if;
  if s.status <> 'draft' then raise exception 'the season has already started'; end if;

  select array_agg(user_id) into members from public.ff_league_members where league_id = s.league_id;
  if coalesce(array_length(members, 1), 0) < 4 then raise exception 'a league needs at least 4 members to start'; end if;
  if s.playoff_size > array_length(members, 1) then raise exception 'more playoff spots than members'; end if;

  foreach m in array members loop
    select count(*) into n from public.ff_goals where season_id = s.id and user_id = m;
    if n < s.min_goals or n > s.max_goals then raise exception 'every member needs % to % goals', s.min_goals, s.max_goals; end if;
    if exists (select 1 from public.ff_goals g where g.season_id = s.id and g.user_id = m and not public.ff_goal_approved(g.id)) then
      raise exception 'every goal must be approved before the season starts';
    end if;
  end loop;

  if jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) <> s.n_weeks then
    raise exception 'schedule must have % weeks', s.n_weeks;
  end if;
  for week in select value from jsonb_array_elements(p_schedule) loop
    seen := '{}';
    for pair in select value from jsonb_array_elements(week) loop
      h := (pair ->> 'home')::uuid;
      a := nullif(pair ->> 'away', '')::uuid;
      if not (h = any (members)) or (a is not null and not (a = any (members))) then raise exception 'schedule has a non-member'; end if;
      if h = any (seen) or (a is not null and (a = any (seen) or a = h)) then raise exception 'schedule has someone twice in week %', w + 1; end if;
      seen := seen || h;
      if a is not null then seen := seen || a; end if;
      insert into public.ff_matchups (season_id, week_index, home_id, away_id) values (s.id, w, h, a);
    end loop;
    if cardinality(seen) <> array_length(members, 1) then raise exception 'schedule week % leaves someone out', w + 1; end if;
    w := w + 1;
  end loop;

  update public.ff_seasons set status = 'active', started_at = now() where id = s.id;
end;
$$;

-- Commissioner moderation during the draft.
create function public.ff_commish_approve_goal(p_goal uuid, p_approved boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.ff_goals;
begin
  select * into g from public.ff_goals where id = p_goal;
  if g.id is null or not public.ff_is_commissioner(public.ff_season_league(g.season_id)) then raise exception 'only the commissioner can do that'; end if;
  if g.user_id = (select auth.uid()) then raise exception 'you can’t approve your own goal'; end if;
  if not public.ff_season_in_draft(g.season_id) then raise exception 'the season has already started'; end if;
  update public.ff_goals set commish_approved = p_approved where id = p_goal;
end;
$$;

create function public.ff_commish_set_tier(p_goal uuid, p_tier text)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.ff_goals;
begin
  select * into g from public.ff_goals where id = p_goal;
  if g.id is null or not public.ff_is_commissioner(public.ff_season_league(g.season_id)) then raise exception 'only the commissioner can do that'; end if;
  if not public.ff_season_in_draft(g.season_id) then raise exception 'the season has already started'; end if;
  update public.ff_goals set tier_override = p_tier where id = p_goal;
end;
$$;

create function public.ff_commish_dismiss_challenge(p_goal uuid, p_reviewer uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.ff_goals;
begin
  select * into g from public.ff_goals where id = p_goal;
  if g.id is null or not public.ff_is_commissioner(public.ff_season_league(g.season_id)) then raise exception 'only the commissioner can do that'; end if;
  if not public.ff_season_in_draft(g.season_id) then raise exception 'the season has already started'; end if;
  update public.ff_goal_reviews set dismissed = true
  where goal_id = p_goal and reviewer_id = p_reviewer and verdict = 'challenge';
end;
$$;

-- ── Roster changes are locked while a season is running ─────────────────────
create or replace function public.ff_join_league(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  league public.ff_leagues;
  n int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.ff_profiles where id = uid) then
    raise exception 'create a profile first';
  end if;

  select * into league from public.ff_leagues
  where invite_code = upper(trim(p_code))
  for update;
  if league.id is null then raise exception 'invalid invite code'; end if;

  if exists (select 1 from public.ff_league_members where league_id = league.id and user_id = uid) then
    return league.id;
  end if;

  if exists (select 1 from public.ff_seasons where league_id = league.id and status in ('active', 'playoffs')) then
    raise exception 'season in progress';
  end if;

  select count(*) into n from public.ff_league_members where league_id = league.id;
  if n >= league.max_members then raise exception 'league is full'; end if;

  insert into public.ff_league_members (league_id, user_id) values (league.id, uid);
  return league.id;
end;
$$;

create or replace function public.ff_leave_league(p_league uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if exists (select 1 from public.ff_leagues where id = p_league and commissioner_id = uid) then
    raise exception 'the commissioner cannot leave their own league';
  end if;
  if exists (select 1 from public.ff_seasons where league_id = p_league and status in ('active', 'playoffs')) then
    raise exception 'season in progress';
  end if;
  delete from public.ff_goals g using public.ff_seasons s
    where g.season_id = s.id and s.league_id = p_league and s.status = 'draft' and g.user_id = uid;
  delete from public.ff_league_members where league_id = p_league and user_id = uid;
end;
$$;

drop policy "commissioner removes members" on public.ff_league_members;
create policy "commissioner removes members" on public.ff_league_members
  for delete to authenticated
  using (
    user_id <> (select auth.uid())
    and public.ff_is_commissioner(league_id)
    and not exists (select 1 from public.ff_seasons s where s.league_id = ff_league_members.league_id and s.status in ('active', 'playoffs'))
  );

-- ── Privileges ──────────────────────────────────────────────────────────────
revoke all on public.ff_seasons, public.ff_goals, public.ff_goal_reviews, public.ff_matchups from anon, authenticated;
grant select on public.ff_seasons, public.ff_goals, public.ff_goal_reviews, public.ff_matchups to authenticated;
-- Owners write only the goal's definition, never the commissioner columns.
grant insert (season_id, user_id, template_id, baseline, target, plan, threshold) on public.ff_goals to authenticated;
grant update (template_id, baseline, target, plan, threshold) on public.ff_goals to authenticated;
grant delete on public.ff_goals to authenticated;
-- Reviewers write their verdict, never `dismissed`.
grant insert (goal_id, reviewer_id, verdict, comment) on public.ff_goal_reviews to authenticated;
grant update (verdict, comment) on public.ff_goal_reviews to authenticated;
grant delete on public.ff_goal_reviews to authenticated;

revoke execute on function
  public.ff_season_league(uuid), public.ff_goal_season(uuid), public.ff_is_commissioner(uuid),
  public.ff_season_in_draft(uuid), public.ff_goal_approved(uuid), public.ff_goals_on_change(),
  public.ff_reviews_on_change(),
  public.ff_create_season(uuid, date, int, int, boolean, int, int, timestamptz),
  public.ff_update_season(uuid, date, int, int, boolean, int, int, timestamptz),
  public.ff_cancel_season(uuid), public.ff_start_season(uuid, jsonb),
  public.ff_commish_approve_goal(uuid, boolean), public.ff_commish_set_tier(uuid, text),
  public.ff_commish_dismiss_challenge(uuid, uuid)
  from public, anon;
grant execute on function
  public.ff_season_league(uuid), public.ff_goal_season(uuid), public.ff_is_commissioner(uuid),
  public.ff_season_in_draft(uuid), public.ff_goal_approved(uuid),
  public.ff_create_season(uuid, date, int, int, boolean, int, int, timestamptz),
  public.ff_update_season(uuid, date, int, int, boolean, int, int, timestamptz),
  public.ff_cancel_season(uuid), public.ff_start_season(uuid, jsonb),
  public.ff_commish_approve_goal(uuid, boolean), public.ff_commish_set_tier(uuid, text),
  public.ff_commish_dismiss_challenge(uuid, uuid)
  to authenticated;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.ff_seasons      enable row level security;
alter table public.ff_goals        enable row level security;
alter table public.ff_goal_reviews enable row level security;
alter table public.ff_matchups     enable row level security;

create policy "members read seasons" on public.ff_seasons
  for select to authenticated using (public.ff_is_member(league_id));

create policy "members read goals" on public.ff_goals
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));
create policy "owner adds goals during draft" on public.ff_goals
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.ff_season_in_draft(season_id)
              and public.ff_is_member(public.ff_season_league(season_id)));
create policy "owner edits goals during draft" on public.ff_goals
  for update to authenticated
  using (user_id = (select auth.uid()) and public.ff_season_in_draft(season_id))
  with check (user_id = (select auth.uid()) and public.ff_season_in_draft(season_id));
create policy "owner deletes goals during draft" on public.ff_goals
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.ff_season_in_draft(season_id));

create policy "members read reviews" on public.ff_goal_reviews
  for select to authenticated
  using (public.ff_is_member(public.ff_season_league(public.ff_goal_season(goal_id))));
create policy "members review others' goals during draft" on public.ff_goal_reviews
  for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and public.ff_is_member(public.ff_season_league(public.ff_goal_season(goal_id)))
    and public.ff_season_in_draft(public.ff_goal_season(goal_id))
    and not exists (select 1 from public.ff_goals g where g.id = goal_id and g.user_id = (select auth.uid()))
  );
create policy "reviewer edits own review during draft" on public.ff_goal_reviews
  for update to authenticated
  using (reviewer_id = (select auth.uid()) and public.ff_season_in_draft(public.ff_goal_season(goal_id)))
  with check (reviewer_id = (select auth.uid()));
create policy "reviewer deletes own review during draft" on public.ff_goal_reviews
  for delete to authenticated
  using (reviewer_id = (select auth.uid()) and public.ff_season_in_draft(public.ff_goal_season(goal_id)));

create policy "members read schedule" on public.ff_matchups
  for select to authenticated using (public.ff_is_member(public.ff_season_league(season_id)));
