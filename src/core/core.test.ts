import { describe, expect, it } from 'vitest';
import {
  addDays,
  difficulty,
  finalizePct,
  generateSchedule,
  getTemplate,
  habitHitDays,
  median,
  nextMonday,
  outcomeReference,
  scoreGoalWeek,
  scoreMemberWeek,
  seasonWeeks,
  standings,
  TEMPLATES,
  validateGoal,
  validateGoalSet,
  weekIndexFor,
  weekResults,
  weeklyScore,
  weeklyTargets,
  type GoalSpec,
  type LogEntry,
} from './index';

const logs = (...vals: [string, number][]): LogEntry[] => vals.map(([date, value]) => ({ date, value }));

describe('templates', () => {
  it('has a large catalog with unique ids', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(50);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });
  it('has sane ranges and caps', () => {
    for (const t of TEMPLATES) {
      expect(t.range.min, t.id).toBeLessThanOrEqual(t.range.max);
      expect(t.stretchFloor, t.id).toBeGreaterThan(0);
      if (t.type === 'outcome') expect(t.maxWeeklyRate, t.id).toBeGreaterThan(0);
      if (t.type === 'habit') expect(t.range.max, t.id).toBe(7);
    }
  });
  it('caps weight loss at 1 lb/week', () => {
    expect(getTemplate('lose_weight').maxWeeklyRate).toBe(1);
  });
});

describe('weekly breakdown', () => {
  it('ramps cumulative goals and still sums to the season total (spec example)', () => {
    const t = weeklyTargets({ templateId: 'run_distance', baseline: 8, target: 150 }, 10);
    expect(t[0]).toBe(11.5);
    expect(t[9]).toBe(18.5);
    expect(t.reduce((a, b) => a + b, 0)).toBeCloseTo(150, 1);
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
  it('uses steady when close to baseline, or when asked', () => {
    expect(weeklyTargets({ templateId: 'run_distance', baseline: 14, target: 150 }, 10)).toEqual(Array(10).fill(15));
    expect(weeklyTargets({ templateId: 'run_distance', baseline: 8, target: 150, plan: 'steady' }, 10)[0]).toBe(15);
  });
  it('keeps weekly goals flat', () => {
    expect(weeklyTargets({ templateId: 'workouts_any', baseline: 2, target: 4 }, 8)).toEqual(Array(8).fill(4));
  });
  it('steps progressive goals to the target in the last week', () => {
    const t = weeklyTargets({ templateId: 'bench_press', baseline: 155, target: 185 }, 10);
    expect(t[0]).toBe(158);
    expect(t[9]).toBe(185);
  });
  it('turns outcome goals into a weekly rate', () => {
    expect(weeklyTargets({ templateId: 'lose_weight', baseline: 200, target: 190 }, 10)).toEqual(Array(10).fill(1));
  });
});

describe('validation', () => {
  it('enforces the 1 lb/week weight-loss cap', () => {
    expect(validateGoal({ templateId: 'lose_weight', baseline: 200, target: 190 }, 10).errors).toEqual([]);
    expect(validateGoal({ templateId: 'lose_weight', baseline: 200, target: 188 }, 10).errors[0]).toMatch(/safe max/);
  });
  it('rejects goals in the wrong direction', () => {
    expect(validateGoal({ templateId: 'lose_weight', baseline: 200, target: 205 }, 10).errors.length).toBeGreaterThan(0);
    expect(validateGoal({ templateId: 'time_5k', baseline: 1500, target: 1600 }, 10).errors.length).toBeGreaterThan(0);
    expect(validateGoal({ templateId: 'alcohol', baseline: 5, target: 7 }, 10).errors.length).toBeGreaterThan(0);
  });
  it('warns when the target is below baseline', () => {
    const r = validateGoal({ templateId: 'workouts_any', baseline: 5, target: 3 }, 10);
    expect(r.errors).toEqual([]);
    expect(r.warnings.length).toBe(1);
  });
  it('enforces goal-set rules', () => {
    const g = (id: string): GoalSpec => ({ templateId: id, baseline: 1, target: 2 });
    expect(validateGoalSet([g('workouts_any'), g('sleep_duration'), g('run_distance')])).toEqual([]);
    expect(validateGoalSet([g('workouts_any'), g('sleep_duration')])[0]).toMatch(/at least 3/);
    expect(validateGoalSet([g('lose_weight'), g('waist'), g('workouts_any'), g('run_distance')])).toContain(
      'Only one body-measurement goal per season.',
    );
    expect(validateGoalSet([g('lose_weight'), g('alcohol'), g('workouts_any')])[0]).toMatch(/at least 2 activity/);
  });
});

describe('difficulty', () => {
  it('assigns tiers from stretch over baseline', () => {
    expect(difficulty({ templateId: 'workouts_any', baseline: 4, target: 4 }, 10).tier).toBe('maintain');
    expect(difficulty({ templateId: 'workouts_any', baseline: 4, target: 5 }, 10).tier).toBe('push');
    expect(difficulty({ templateId: 'workouts_any', baseline: 3, target: 5 }, 10).tier).toBe('stretch');
    expect(difficulty({ templateId: 'workouts_any', baseline: 2, target: 4 }, 10)).toMatchObject({ tier: 'beast', multiplier: 1.5 });
  });
  it('uses the stretch floor for a zero baseline', () => {
    // 0 → 1 workout: 1 / floor(2) = 50% → stretch, not infinite.
    expect(difficulty({ templateId: 'workouts_any', baseline: 0, target: 1 }, 10).tier).toBe('stretch');
  });
  it('scales progressive goals', () => {
    // 155 → 185 is +19%, ×3 = 58% → stretch
    expect(difficulty({ templateId: 'bench_press', baseline: 155, target: 185 }, 10).tier).toBe('stretch');
  });
  it('caps weight-loss multipliers at 1.3× regardless of rate', () => {
    expect(difficulty({ templateId: 'lose_weight', baseline: 200, target: 197.5 }, 10).multiplier).toBe(1.0); // 0.25/wk
    expect(difficulty({ templateId: 'lose_weight', baseline: 200, target: 195 }, 10).multiplier).toBe(1.15); // 0.5/wk
    expect(difficulty({ templateId: 'lose_weight', baseline: 200, target: 190 }, 10).multiplier).toBe(1.3); // 1/wk
  });
});

describe('scoring', () => {
  it('applies the 25% floor and 120% cap', () => {
    expect(finalizePct(24.9)).toBe(0);
    expect(finalizePct(25)).toBe(25);
    expect(finalizePct(200)).toBe(120);
  });

  it('reproduces the spec example (111.9)', () => {
    const workouts = scoreGoalWeek(
      { spec: { templateId: 'workouts_any', baseline: 3, target: 4 }, weekTarget: 4, logs: logs(['2027-01-04', 1], ['2027-01-05', 1], ['2027-01-07', 1]) },
      10,
      1.15,
    );
    const miles = scoreGoalWeek(
      { spec: { templateId: 'run_distance', baseline: 10, target: 200 }, weekTarget: 20, logs: logs(['2027-01-04', 10], ['2027-01-06', 13]) },
      10,
      1.3,
    );
    const sleep = scoreGoalWeek(
      {
        spec: { templateId: 'sleep_duration', baseline: 5, target: 5, threshold: 7 },
        weekTarget: 5,
        logs: logs(['2027-01-04', 7], ['2027-01-05', 8], ['2027-01-06', 7.5], ['2027-01-07', 7], ['2027-01-08', 7], ['2027-01-09', 6]),
      },
      10,
      1.0,
    );
    expect([workouts.score, miles.score, sleep.score]).toEqual([86.3, 149.5, 100]);
    expect(weeklyScore([workouts.score, miles.score, sleep.score])).toBe(111.9);
  });

  it('counts habit days, summing multiple logs on one day', () => {
    const t = getTemplate('water_intake');
    const spec = { templateId: 'water_intake', baseline: 2, target: 5, threshold: 80 };
    expect(habitHitDays(t, spec, logs(['2027-01-04', 40], ['2027-01-04', 40], ['2027-01-05', 79]))).toBe(1);
  });

  it('handles "under" habits', () => {
    const t = getTemplate('calorie_target');
    const spec = { templateId: 'calorie_target', baseline: 2, target: 5, threshold: 2000 };
    expect(habitHitDays(t, spec, logs(['2027-01-04', 1900], ['2027-01-05', 2100]))).toBe(1);
  });

  it('scores reduce goals: under limit = 100, at old baseline = 0, must log', () => {
    const spec = { templateId: 'alcohol', baseline: 14, target: 7 };
    const s = (l: LogEntry[]) => scoreGoalWeek({ spec, weekTarget: 7, logs: l }, 10, 1).pct;
    expect(s(logs(['2027-01-04', 0]))).toBe(100);
    expect(s(logs(['2027-01-04', 7]))).toBe(100);
    expect(s(logs(['2027-01-04', 10.5]))).toBe(50);
    expect(s(logs(['2027-01-04', 14]))).toBe(0);
    expect(s([])).toBe(0);
  });

  it('scores progressive goals by progress from baseline', () => {
    const spec = { templateId: 'bench_press', baseline: 155, target: 185 };
    // week target 161: hitting 160 = 5/6 of the way
    expect(scoreGoalWeek({ spec, weekTarget: 161, logs: logs(['2027-01-04', 150], ['2027-01-06', 160]) }, 10, 1).pct).toBe(83.3);
    expect(scoreGoalWeek({ spec, weekTarget: 161, logs: [] }, 10, 1).pct).toBe(0);
  });

  it('scores faster race times for "down" progressive goals', () => {
    const spec = { templateId: 'time_5k', baseline: 1800, target: 1500 };
    expect(scoreGoalWeek({ spec, weekTarget: 1770, logs: logs(['2027-01-04', 1770]) }, 10, 1).pct).toBe(100);
  });

  it('scores weight loss on the weekly average, needs 3 weigh-ins, caps fast loss', () => {
    const spec = { templateId: 'lose_weight', baseline: 200, target: 190 };
    const week = (...v: number[]) => v.map((value, i) => ({ date: addDays('2027-01-04', i), value }));
    expect(scoreGoalWeek({ spec, weekTarget: 1, logs: week(199.5, 199, 198.5), reference: 200 }, 10, 1).pct).toBe(100);
    expect(scoreGoalWeek({ spec, weekTarget: 1, logs: week(199, 199), reference: 200 }, 10, 1).pct).toBe(0);
    expect(scoreGoalWeek({ spec, weekTarget: 1, logs: week(201, 201, 201), reference: 200 }, 10, 1).pct).toBe(0);
    // Losing 4 lbs in a week earns only the 120% cap.
    expect(scoreGoalWeek({ spec, weekTarget: 1, logs: week(196, 196, 196), reference: 200 }, 10, 1).pct).toBe(120);
  });

  it('uses the previous week with weigh-ins as the outcome reference', () => {
    const w = [logs(['a', 199], ['b', 199]), [], logs(['c', 197])];
    expect(outcomeReference(w, 0, 200)).toBe(200);
    expect(outcomeReference(w, 2, 200)).toBe(199);
  });

  it('scores a full member week', () => {
    const goals = [
      { spec: { templateId: 'workouts_any', baseline: 2, target: 4 } },
      { spec: { templateId: 'lose_weight', baseline: 200, target: 190 } },
    ];
    const byGoal: LogEntry[][][] = [
      [logs(['d1', 1], ['d2', 1], ['d3', 1], ['d4', 1])],
      [logs(['d1', 199], ['d2', 199], ['d3', 199])],
    ];
    const r = scoreMemberWeek(goals, byGoal, 0, 10);
    expect(r.goals.map((g) => g.score)).toEqual([150, 130]);
    expect(r.total).toBe(140);
  });
});

describe('schedule', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);

  it.each([4, 5, 7, 8, 12])('round-robin with %i members: everyone once per week, each pair once per cycle', (n) => {
    const members = ids(n);
    const sched = generateSchedule(members, 12, 42);
    expect(sched.length).toBe(12);
    const cycle = n % 2 ? n : n - 1;
    const seen = new Set<string>();
    sched.slice(0, cycle).forEach((week) => {
      const inWeek = week.flatMap((p) => [p.home, p.away]).filter(Boolean);
      expect(new Set(inWeek).size).toBe(inWeek.length);
      expect(inWeek.length).toBe(n); // the bye player is listed with away = null
      expect(week.filter((p) => p.away === null).length).toBe(n % 2);
      for (const p of week) if (p.away) seen.add([p.home, p.away].sort().join('|'));
    });
    expect(seen.size).toBe((n * (n - 1)) / 2);
  });

  it('is deterministic per seed', () => {
    expect(generateSchedule(ids(6), 10, 7)).toEqual(generateSchedule(ids(6), 10, 7));
    expect(generateSchedule(ids(6), 10, 7)).not.toEqual(generateSchedule(ids(6), 10, 8));
  });
});

describe('matchups & standings', () => {
  it('computes median', () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('plays head-to-head plus median, ties at 1 decimal', () => {
    const scores = new Map<string, number | null>([['a', 100.04], ['b', 100.01], ['c', 50], ['d', 120]]);
    const r = weekResults([{ home: 'a', away: 'b' }, { home: 'c', away: 'd' }], scores, true);
    expect(r.find((x) => x.userId === 'a' && x.opponent === 'b')?.outcome).toBe('T');
    expect(r.filter((x) => x.opponent === 'median').length).toBe(4);
    expect(r.length).toBe(8);
  });

  it('handles IR and byes', () => {
    const scores = new Map<string, number | null>([['a', 90], ['b', null], ['c', 80]]);
    const pairs = [{ home: 'a', away: 'b' }, { home: 'c', away: null }];
    // No vs-median: a and c play the median instead; b (IR) gets nothing.
    const off = weekResults(pairs, scores, false);
    expect(off.map((x) => `${x.userId}:${x.opponent}`).sort()).toEqual(['a:median', 'c:median']);
    // vs-median on: still only one median game each.
    expect(weekResults(pairs, scores, true).length).toBe(2);
  });

  it('ranks by win %, then points for', () => {
    const results = [
      ...weekResults([{ home: 'a', away: 'b' }], new Map([['a', 100], ['b', 90]]), false),
      ...weekResults([{ home: 'a', away: 'c' }], new Map([['a', 80], ['c', 95]]), false),
      ...weekResults([{ home: 'b', away: 'c' }], new Map([['b', 110], ['c', 70]]), false),
    ];
    const weekly = [
      { userId: 'a', score: 100 }, { userId: 'b', score: 90 },
      { userId: 'a', score: 80 }, { userId: 'c', score: 95 },
      { userId: 'b', score: 110 }, { userId: 'c', score: 70 },
    ];
    const s = standings(['a', 'b', 'c'], results, weekly);
    // all 1-1; points: b 200, a 180, c 165
    expect(s.map((r) => r.userId)).toEqual(['b', 'a', 'c']);
    expect(s[0]).toMatchObject({ wins: 1, losses: 1, pointsFor: 200 });
  });
});

describe('dates', () => {
  it('finds Mondays and week indexes', () => {
    expect(nextMonday('2027-01-04')).toBe('2027-01-04'); // a Monday
    expect(nextMonday('2027-01-01')).toBe('2027-01-04');
    const w = seasonWeeks('2027-01-04', 10);
    expect(w[1]).toEqual({ index: 1, start: '2027-01-11', end: '2027-01-17' });
    expect(weekIndexFor('2027-01-04', '2027-01-10')).toBe(0);
    expect(weekIndexFor('2027-01-04', '2027-01-11')).toBe(1);
    expect(weekIndexFor('2027-01-04', '2027-01-03')).toBe(-1);
  });
});
