import { describe, expect, it } from 'vitest';
import { resolveWeek, scoreSeasonWeek, standings, weekLockTime, zonedTime, type WeekInput } from './index';

describe('time zones', () => {
  it('converts wall-clock time in a zone to an instant', () => {
    expect(zonedTime('2027-01-11', 12, 0, 'America/Los_Angeles').toISOString()).toBe('2027-01-11T20:00:00.000Z'); // PST
    expect(zonedTime('2027-07-12', 12, 0, 'America/Los_Angeles').toISOString()).toBe('2027-07-12T19:00:00.000Z'); // PDT
    expect(zonedTime('2027-01-11', 12, 0, 'Europe/London').toISOString()).toBe('2027-01-11T12:00:00.000Z');
    expect(zonedTime('2027-01-11', 12, 0, 'Asia/Tokyo').toISOString()).toBe('2027-01-11T03:00:00.000Z');
  });
  it('locks week 1 at noon on the second Monday', () => {
    expect(weekLockTime('2027-01-04', 0, 'America/New_York').toISOString()).toBe('2027-01-11T17:00:00.000Z');
    // DST starts Sun Mar 14 2027 in the US: week of Mar 8 locks Mar 15 noon EDT.
    expect(weekLockTime('2027-03-08', 0, 'America/New_York').toISOString()).toBe('2027-03-15T16:00:00.000Z');
  });
});

describe('scoring a league week', () => {
  const input: WeekInput = {
    startDate: '2027-01-04',
    nWeeks: 10,
    members: ['a', 'b', 'c', 'd'],
    goals: [
      { id: 'a1', userId: 'a', spec: { templateId: 'workouts_any', baseline: 2, target: 4 } }, // beast 1.5
      { id: 'b1', userId: 'b', spec: { templateId: 'workouts_any', baseline: 2, target: 4 }, tierOverride: 'push' }, // 1.15
      { id: 'c1', userId: 'c', spec: { templateId: 'lose_weight', baseline: 200, target: 190 } }, // 1.3
      { id: 'd1', userId: 'd', spec: { templateId: 'workouts_any', baseline: 4, target: 4 } }, // 1.0
    ],
    logs: [
      ...['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'].map((date) => ({ goalId: 'a1', date, value: 1 })),
      ...['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'].map((date) => ({ goalId: 'b1', date, value: 1 })),
      { goalId: 'b1', date: '2027-01-11', value: 1 }, // next week: ignored for week 0
      { goalId: 'a1', date: '2027-01-03', value: 1 }, // before the season: ignored
      ...['2027-01-04', '2027-01-06', '2027-01-08'].map((date) => ({ goalId: 'c1', date, value: 199 })),
      { goalId: 'd1', date: '2027-01-04', value: 1 },
    ],
  };

  it('scores each member with tier overrides and outcome references', () => {
    const s = Object.fromEntries(scoreSeasonWeek(input, 0).map((m) => [m.userId, m.score]));
    expect(s).toEqual({ a: 150, b: 115, c: 130, d: 25 });
  });

  it('skips IR members', () => {
    expect(scoreSeasonWeek({ ...input, irUsers: new Set(['a']) }, 0).map((m) => m.userId)).toEqual(['b', 'c', 'd']);
  });

  it('resolves games and feeds standings', () => {
    const { scores, results } = resolveWeek(
      { ...input, vsMedian: true, pairings: [{ home: 'a', away: 'b' }, { home: 'c', away: 'd' }] },
      0,
    );
    // median of 150,115,130,25 = 122.5
    const out = (u: string, opp: string) => results.find((r) => r.userId === u && r.opponent === opp)?.outcome;
    expect([out('a', 'b'), out('c', 'd'), out('a', 'median'), out('b', 'median'), out('d', 'median')]).toEqual(['W', 'W', 'W', 'L', 'L']);
    const table = standings(input.members, results, scores);
    expect(table.map((r) => r.userId)).toEqual(['a', 'c', 'b', 'd']);
  });
});
