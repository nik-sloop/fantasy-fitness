-- Fantasy Fitness: profiles, leagues, memberships.
-- Everything is prefixed ff_ because this Supabase project is shared with
-- another app. Do not touch non-ff_ objects.

-- ── Profiles ────────────────────────────────────────────────────────────────
-- Created by the client on first sign-in (no trigger on the shared auth.users).
create table public.ff_profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_emoji text not null default '💪',
  timezone     text not null default 'America/Los_Angeles',
  created_at   timestamptz not null default now()
);

-- ── Leagues ─────────────────────────────────────────────────────────────────
create table public.ff_leagues (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 1 and 60),
  commissioner_id uuid not null references public.ff_profiles (id),
  invite_code     text not null unique,
  timezone        text not null default 'America/Los_Angeles',
  max_members     int  not null default 12 check (max_members between 4 and 12),
  created_at      timestamptz not null default now()
);

create table public.ff_league_members (
  league_id uuid not null references public.ff_leagues (id) on delete cascade,
  user_id   uuid not null references public.ff_profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('commissioner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index ff_league_members_user_idx on public.ff_league_members (user_id);

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- security definer so RLS policies can call it without recursing into
-- ff_league_members' own policy.
create function public.ff_is_member(p_league uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ff_league_members
    where league_id = p_league and user_id = (select auth.uid())
  );
$$;

create function public.ff_shares_league(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.ff_league_members mine
    join public.ff_league_members theirs on theirs.league_id = mine.league_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user
  );
$$;

-- Unambiguous 6-char code (no 0/O/1/I/L).
create function public.ff_new_invite_code()
returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.ff_leagues where invite_code = code);
  end loop;
  return code;
end;
$$;

-- ── RPCs ────────────────────────────────────────────────────────────────────
create function public.ff_create_league(p_name text, p_timezone text default 'America/Los_Angeles')
returns public.ff_leagues
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  league public.ff_leagues;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.ff_profiles where id = uid) then
    raise exception 'create a profile first';
  end if;

  insert into public.ff_leagues (name, commissioner_id, invite_code, timezone)
  values (trim(p_name), uid, public.ff_new_invite_code(), p_timezone)
  returning * into league;

  insert into public.ff_league_members (league_id, user_id, role)
  values (league.id, uid, 'commissioner');

  return league;
end;
$$;

-- Lets a not-yet-member see what they're joining.
create function public.ff_league_preview(p_code text)
returns table (id uuid, name text, member_count int, max_members int, commissioner_name text)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.name,
         (select count(*)::int from public.ff_league_members m where m.league_id = l.id),
         l.max_members,
         p.display_name
  from public.ff_leagues l
  join public.ff_profiles p on p.id = l.commissioner_id
  where l.invite_code = upper(trim(p_code));
$$;

create function public.ff_join_league(p_code text)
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

  select count(*) into n from public.ff_league_members where league_id = league.id;
  if n >= league.max_members then raise exception 'league is full'; end if;

  insert into public.ff_league_members (league_id, user_id) values (league.id, uid);
  return league.id;
end;
$$;

create function public.ff_leave_league(p_league uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if exists (select 1 from public.ff_leagues where id = p_league and commissioner_id = uid) then
    raise exception 'the commissioner cannot leave their own league';
  end if;
  delete from public.ff_league_members where league_id = p_league and user_id = uid;
end;
$$;

revoke execute on function public.ff_is_member(uuid), public.ff_shares_league(uuid),
  public.ff_new_invite_code(), public.ff_create_league(text, text),
  public.ff_league_preview(text), public.ff_join_league(text), public.ff_leave_league(uuid)
  from public, anon;
grant execute on function public.ff_is_member(uuid), public.ff_shares_league(uuid),
  public.ff_create_league(text, text), public.ff_league_preview(text),
  public.ff_join_league(text), public.ff_leave_league(uuid)
  to authenticated;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.ff_profiles       enable row level security;
alter table public.ff_leagues        enable row level security;
alter table public.ff_league_members enable row level security;

create policy "read own or league-mate profiles" on public.ff_profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.ff_shares_league(id));
create policy "insert own profile" on public.ff_profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "update own profile" on public.ff_profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Leagues are created via ff_create_league; members read, commissioner edits.
create policy "members read league" on public.ff_leagues
  for select to authenticated using (public.ff_is_member(id));
create policy "commissioner updates league" on public.ff_leagues
  for update to authenticated
  using (commissioner_id = (select auth.uid()))
  with check (commissioner_id = (select auth.uid()));

-- Memberships are written via RPCs; members read the roster;
-- the commissioner can remove someone (not themselves).
create policy "members read roster" on public.ff_league_members
  for select to authenticated using (public.ff_is_member(league_id));
create policy "commissioner removes members" on public.ff_league_members
  for delete to authenticated
  using (
    user_id <> (select auth.uid())
    and exists (select 1 from public.ff_leagues l
                where l.id = league_id and l.commissioner_id = (select auth.uid()))
  );
