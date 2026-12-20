import { useCallback, useEffect, useMemo, useState } from 'react';
import { approvalStatus, effectiveDifficulty, memberDraftStatus, type ApprovalInfo, type MemberDraftStatus } from '../core';
import { getLeague, leagueMembers, type League, type Member } from './api';
import { useAuth } from './auth';
import { currentSeason, goalSpec, seasonGoals, seasonMatchups, type GoalRow, type MatchupRow, type Season } from './season';
import { errorMessage } from './supabase';

export interface GoalView extends GoalRow {
  approval: ApprovalInfo;
  difficulty: ReturnType<typeof effectiveDifficulty>;
  myReview: GoalRow['reviews'][number] | undefined;
}

export interface LeagueData {
  league: League;
  members: Member[];
  memberById: Map<string, Member>;
  season: Season | null;
  /** Goals of current members only, with approval state worked out. */
  goals: GoalView[];
  goalsByUser: Map<string, GoalView[]>;
  draftStatus: Map<string, MemberDraftStatus>;
  matchups: MatchupRow[];
  isCommish: boolean;
  me: string;
}

/** Loads everything a league screen needs and derives the draft state. */
export function useLeague(leagueId: string) {
  const { session } = useAuth();
  const me = session?.user.id ?? '';
  const [raw, setRaw] = useState<{ league: League; members: Member[]; season: Season | null; goals: GoalRow[]; matchups: MatchupRow[] } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const [league, members, season] = await Promise.all([getLeague(leagueId), leagueMembers(leagueId), currentSeason(leagueId)]);
      if (!league) {
        setNotFound(true);
        return;
      }
      const [goals, matchups] = season
        ? await Promise.all([seasonGoals(season.id), season.status === 'draft' ? Promise.resolve([]) : seasonMatchups(season.id)])
        : [[], []];
      setRaw({ league, members, season, goals, matchups });
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [leagueId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const data = useMemo<LeagueData | null>(() => {
    if (!raw) return null;
    const { league, members, season, goals, matchups } = raw;
    const memberById = new Map(members.map((m) => [m.user_id, m]));
    const deadlinePassed = season ? Date.now() >= new Date(season.draft_deadline).getTime() : false;
    const nWeeks = season?.n_weeks ?? 10;

    const views: GoalView[] = goals
      .filter((g) => memberById.has(g.user_id))
      .map((g) => ({
        ...g,
        approval: approvalStatus({
          reviews: g.reviews,
          commishApproved: g.commish_approved,
          otherMembers: members.length - 1,
          deadlinePassed,
        }),
        difficulty: effectiveDifficulty(goalSpec(g), nWeeks, g.tier_override),
        myReview: g.reviews.find((r) => r.reviewer_id === me),
      }));

    const goalsByUser = new Map<string, GoalView[]>(members.map((m) => [m.user_id, []]));
    for (const g of views) goalsByUser.get(g.user_id)?.push(g);

    const draftStatus = new Map<string, MemberDraftStatus>();
    if (season) {
      for (const m of members) {
        const mine = goalsByUser.get(m.user_id) ?? [];
        draftStatus.set(
          m.user_id,
          memberDraftStatus(mine.map((g) => ({ spec: goalSpec(g), state: g.approval.state })), nWeeks, season.min_goals, season.max_goals),
        );
      }
    }

    return {
      league,
      members,
      memberById,
      season,
      goals: views,
      goalsByUser,
      draftStatus,
      matchups,
      isCommish: league.commissioner_id === me,
      me,
    };
  }, [raw, me]);

  return { data, notFound, error, reload };
}
