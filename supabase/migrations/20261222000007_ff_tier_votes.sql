-- Tier voting: each approver can say which difficulty tier a goal deserves.
-- The goal scores at the median vote (see effectiveDifficulty() in src/core/draft.ts);
-- an approval without a vote counts as agreeing with the calculated tier.
-- The commissioner's override still wins, and can now raise as well as lower.

alter table public.ff_goal_reviews
  add column tier_vote text check (tier_vote in ('maintain', 'push', 'stretch', 'beast')),
  add constraint ff_goal_reviews_vote_needs_approve check (tier_vote is null or verdict = 'approve');

alter table public.ff_goals drop constraint ff_goals_tier_override_check;
alter table public.ff_goals add constraint ff_goals_tier_override_check
  check (tier_override in ('maintain', 'push', 'stretch', 'beast'));

create or replace function public.ff_reviews_on_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.verdict = 'challenge' then new.tier_vote := null; end if;
  if (new.verdict, new.comment, new.tier_vote) is distinct from (old.verdict, old.comment, old.tier_vote) then
    new.dismissed := false;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

grant insert (tier_vote) on public.ff_goal_reviews to authenticated;
grant update (tier_vote) on public.ff_goal_reviews to authenticated;
