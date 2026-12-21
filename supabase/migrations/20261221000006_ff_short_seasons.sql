-- Seasons can be as short as 4 regular-season weeks (was 8).
-- With playoffs that's at least 6 weeks: 4 regular + 2 playoff rounds (3 for 6 teams).
alter table public.ff_seasons drop constraint ff_seasons_n_weeks_check;
alter table public.ff_seasons add constraint ff_seasons_n_weeks_check check (n_weeks between 4 and 12);
