import { describe, expect, it } from 'vitest';
import { bracket, MIN_SEASON_WEEKS, playoffRounds, scoreSeasonWeek, totalWeeks, validateGoal, weekLockTime, weeklyTargets } from './index';

const seeds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'];
const scores = (table: Record<number, Record<string, number>>) => (w: number, u: string) => table[w]?.[u];

describe('playoff rounds', () => {
  it('maps size to weeks', () => {
    expect([0, 4, 6].map(playoffRounds)).toEqual([0, 2, 3]);
    expect(totalWeeks(10, 4)).toBe(12);
    expect(totalWeeks(8, 0)).toBe(8);
  });
});

describe('4-team bracket', () => {
  it('pairs 1v4 and 2v3 before any scores', () => {
    const b = bracket(seeds, 4, 10, () => undefined);
    expect(b.rounds).toHaveLength(1);
    expect(b.rounds[0]).toEqual({ week: 10, byes: [], games: [{ home: 's1', away: 's4' }, { home: 's2', away: 's3' }] });
    expect(b.champion).toBeUndefined();
  });

  it('advances winners, better seed wins ties, crowns a champion', () => {
    const b = bracket(
      seeds,
      4,
      10,
      scores({
        10: { s1: 90, s4: 95, s2: 80, s3: 80 }, // upset; tie → s2
        11: { s4: 100, s2: 100.04 }, // rounds to a tie → s2 (better seed)
      }),
    );
    expect(b.rounds[0].games.map((g) => g.winner)).toEqual(['s4', 's2']);
    expect(b.rounds[1].games).toEqual([{ home: 's2', away: 's4', homeScore: 100.04, awayScore: 100, winner: 's2' }]);
    expect(b.champion).toBe('s2');
    expect(b.runnerUp).toBe('s4');
  });
});

describe('6-team bracket', () => {
  it('gives seeds 1-2 a bye and re-seeds', () => {
    const b = bracket(
      seeds,
      6,
      8,
      scores({
        8: { s3: 50, s6: 70, s4: 90, s5: 60 }, // s6 and s4 advance
        9: { s1: 100, s6: 110, s2: 99, s4: 98 }, // s1 plays lowest (s6) and loses; s2 beats s4
        10: { s2: 120, s6: 121 },
      }),
    );
    expect(b.rounds[0].byes).toEqual(['s1', 's2']);
    expect(b.rounds[0].games.map((g) => [g.home, g.away])).toEqual([['s3', 's6'], ['s4', 's5']]);
    expect(b.rounds[1].games.map((g) => [g.home, g.away])).toEqual([['s1', 's6'], ['s2', 's4']]);
    expect(b.rounds[2].week).toBe(10);
    expect(b.champion).toBe('s6');
    expect(b.runnerUp).toBe('s2');
  });

  it('needs enough seeds', () => {
    expect(bracket(['a', 'b', 'c'], 4, 8, () => 1).rounds).toEqual([]);
    expect(bracket(seeds, 0, 8, () => 1).rounds).toEqual([]);
  });
});

describe('playoff weeks', () => {
  it('score logs after the regular season with the final week target', () => {
    const input = {
      startDate: '2027-01-04',
      nWeeks: 8,
      totalWeeks: 10,
      members: ['a'],
      goals: [{ id: 'g', userId: 'a', spec: { templateId: 'workouts_any', baseline: 3, target: 3 } }],
      logs: ['2027-03-01', '2027-03-02', '2027-03-03'].map((date) => ({ goalId: 'g', date, value: 1 })), // week 8
    };
    const [a] = scoreSeasonWeek(input, 8);
    expect(a.goals[0].weekTarget).toBe(3);
    expect(a.goals[0].pct).toBe(100);
    // Without totalWeeks the playoff logs are outside the season.
    expect(scoreSeasonWeek({ ...input, totalWeeks: undefined }, 8)[0].goals[0].pct).toBe(0);
    expect(weekLockTime('2027-01-04', 8, 'America/Los_Angeles').toISOString()).toBe('2027-03-08T20:00:00.000Z');
  });
});

describe('short seasons', () => {
  it('allows 4 regular weeks; with playoffs that is 6 weeks total', () => {
    expect(MIN_SEASON_WEEKS).toBe(4);
    expect(totalWeeks(4, 4)).toBe(6);
    expect(totalWeeks(4, 6)).toBe(7);
    expect(weeklyTargets({ templateId: 'run_distance', baseline: 8, target: 48, plan: 'steady' }, 4)).toEqual([12, 12, 12, 12]);
  });
  it('still caps weight loss at 1 lb/week over 4 weeks', () => {
    expect(validateGoal({ templateId: 'lose_weight', baseline: 200, target: 196 }, 4).errors).toEqual([]);
    expect(validateGoal({ templateId: 'lose_weight', baseline: 200, target: 195 }, 4).errors[0]).toMatch(/safe max/);
  });
});
