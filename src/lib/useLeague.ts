import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  approvalStatus,
  bracket,
  totalWeeks,
  type Bracket,
  effectiveDifficulty,
  localDate,
  memberDraftStatus,
  scoreSeasonWeek,
  standings,
  weekIndexFor,
  type ApprovalInfo,
  type MemberDraftStatus,
  type MemberWeekScore,
  type SeasonGoal,
  type StandingRow,
} from '../core';
import { getLeague, leagueMembers, type League, type Member } from './api';
import { useAuth } from './auth';
import { runScoring, scoringDue, seasonLogs, seasonResults, watchSeason, type GameResultRow, type LogRow, type WeeklyScoreRow } from './logs';
import { EMPTY_SOCIAL, loadSocial, type Social } from './social';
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
  goalById: Map<string, GoalView>;
  goalsByUser: Map<string, GoalView[]>;
  draftStatus: Map<string, MemberDraftStatus>;
  matchups: MatchupRow[];
  isCommish: boolean;
  me: string;

  // ── Season in play (empty during the draft) ──
  /** Every log in the season, newest first. */
  logs: LogRow[];
  finalScores: WeeklyScoreRow[];
  finalResults: GameResultRow[];
  /** Today in league time. */
  today: string;
  /** Week index today: -1 before the season, ≥ n_weeks after it. */
  week: number;
  /** Live (or, for locked weeks, final-equivalent) scores for any week, from the logs. */
  scoresForWeek: (w: number) => MemberWeekScore[];
  /** Regular-season standings from finalized weeks. */
  table: StandingRow[];
  /** Regular season + playoff weeks. */
  totalWeeks: number;
  /** Members on IR, by week. */
  irByWeek: Map<number, Set<string>>;
  /** Playoff bracket once seeded (final scores only). */
  bracket: Bracket | null;
  /** Feed, flags, IR rows. */
  social: Social;
}

type Raw = {
  league: League;
  members: Member[];
  season: Season | null;
  goals: GoalRow[];
  matchups: MatchupRow[];
  logs: LogRow[];
  finalScores: WeeklyScoreRow[];
  finalResults: GameResultRow[];
  social: Social;
};

/** Loads everything a league screen needs and derives draft and game state. */
export function useLeague(leagueId: string) {
  const { session } = useAuth();
  const me = session?.user.id ?? '';
  const [raw, setRaw] = useState<Raw | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');
  const scoringTried = useRef(new Set<string>());

  const reload = useCallback(async () => {
    try {
      const [league, members, season] = await Promise.all([getLeague(leagueId), leagueMembers(leagueId), currentSeason(leagueId)]);
      if (!league) {
        setNotFound(true);
        return;
      }
      const inPlay = !!season && season.status !== 'draft';
      const [goals, matchups, logs, final, social] = await Promise.all([
        season ? seasonGoals(season.id) : Promise.resolve([]),
        inPlay ? seasonMatchups(season.id) : Promise.resolve([]),
        inPlay ? seasonLogs(season.id) : Promise.resolve([]),
        inPlay ? seasonResults(season.id) : Promise.resolve({ scores: [], results: [] }),
        inPlay ? loadSocial(leagueId, season.id) : Promise.resolve(EMPTY_SOCIAL),
      ]);
      setRaw({ league, members, season, goals, matchups, logs, finalScores: final.scores, finalResults: final.results, social });
      setError('');

      // Scoring is lazy: the first person to open the league after a week locks
      // asks the server to finalize it. Once per week per page load.
      if (season && scoringDue(season, league.timezone)) {
        const key = `${season.id}:${season.last_scored_week}`;
        if (!scoringTried.current.has(key)) {
          scoringTried.current.add(key);
          try {
            await runScoring(season.id);
            const fresh = await Promise.all([currentSeason(leagueId), seasonResults(season.id), seasonMatchups(season.id)]);
            setRaw((r) => r && { ...r, season: fresh[0], finalScores: fresh[1].scores, finalResults: fresh[1].results, matchups: fresh[2] });
          } catch {
            // Not fatal: live scores still show; someone else's open will retry.
          }
        }
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [leagueId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Live updates while a season is in play.
  const seasonId = raw?.season && raw.season.status !== 'draft' ? raw.season.id : null;
  useEffect(() => {
    if (!seasonId) return;
    const stop = watchSeason(leagueId, seasonId, () => {
      Promise.all([seasonLogs(seasonId), loadSocial(leagueId, seasonId)])
        .then(([logs, social]) => setRaw((r) => r && { ...r, logs, social }))
        .catch(() => {});
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [leagueId, seasonId, reload]);

  const data = useMemo<LeagueData | null>(() => {
    if (!raw) return null;
    const { league, members, season, goals, matchups, logs, finalScores, finalResults, social } = raw;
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
        difficulty: effectiveDifficulty(goalSpec(g), nWeeks, g.tier_override, tierVotes(g)),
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

    const today = localDate(league.timezone);
    const week = season ? weekIndexFor(season.start_date, today) : -1;
    const memberIds = members.map((m) => m.user_id);
    const seasonGoalList: SeasonGoal[] = views.map((g) => ({ id: g.id, userId: g.user_id, spec: goalSpec(g), tierOverride: g.tier_override, tierVotes: tierVotes(g) }));
    const seasonLogList = logs.filter((l) => !l.voided).map((l) => ({ goalId: l.goal_id, date: l.logged_for, value: l.value }));
    const total = season ? totalWeeks(season.n_weeks, season.playoff_size) : 0;
    const irByWeek = new Map<number, Set<string>>();
    for (const r of social.ir) {
      if (!irByWeek.has(r.week_index)) irByWeek.set(r.week_index, new Set());
      irByWeek.get(r.week_index)!.add(r.user_id);
    }
    const cache = new Map<number, MemberWeekScore[]>();
    const scoresForWeek = (w: number) => {
      if (!season || season.status === 'draft') return [];
      let s = cache.get(w);
      if (!s) {
        s = scoreSeasonWeek(
          {
            startDate: season.start_date,
            nWeeks: season.n_weeks,
            totalWeeks: total,
            members: memberIds,
            goals: seasonGoalList,
            logs: seasonLogList,
            irUsers: irByWeek.get(w),
          },
          w,
        );
        cache.set(w, s);
      }
      return s;
    };

    const nRegular = season?.n_weeks ?? 0;
    const table = standings(
      memberIds,
      finalResults.filter((r) => r.week_index < nRegular).map((r) => ({
        userId: r.user_id,
        opponent: r.opponent,
        outcome: r.outcome,
        pointsFor: r.points_for,
        pointsAgainst: r.points_against,
      })),
      finalScores.filter((s) => s.week_index < nRegular).map((s) => ({ userId: s.user_id, score: s.score })),
    );

    const finalByWeek = new Map<number, Map<string, number>>();
    for (const s of finalScores) {
      if (!finalByWeek.has(s.week_index)) finalByWeek.set(s.week_index, new Map());
      finalByWeek.get(s.week_index)!.set(s.user_id, s.score);
    }
    const playoffBracket =
      season?.playoff_seeds && season.playoff_size
        ? bracket(season.playoff_seeds, season.playoff_size, season.n_weeks, (w, u) => finalByWeek.get(w)?.get(u))
        : null;

    return {
      league,
      members,
      memberById,
      season,
      goals: views,
      goalById: new Map(views.map((g) => [g.id, g])),
      goalsByUser,
      draftStatus,
      matchups,
      isCommish: league.commissioner_id === me,
      me,
      logs,
      finalScores,
      finalResults,
      today,
      week,
      scoresForWeek,
      table,
      totalWeeks: total,
      irByWeek,
      bracket: playoffBracket,
      social,
    };
  }, [raw, me]);

  return { data, notFound, error, reload };
}

/** Tier votes from this goal's approvals (null = agrees with the calculated tier). */
export function tierVotes(g: Pick<GoalRow, 'reviews'>) {
  return g.reviews.filter((r) => r.verdict === 'approve').map((r) => r.tier_vote ?? null);
}
