import { describe, expect, it } from 'vitest';
import { getTemplate } from '../core';
import { logInput, parseLogValue } from './logInput';
import { openDays, scoringDue } from './logs';
import type { Season } from './season';

const LA = 'America/Los_Angeles';
const season = { start_date: '2026-12-14', n_weeks: 8, status: 'active', last_scored_week: -1 } as Season;

describe('openDays', () => {
  it('is empty before the season', () => {
    expect(openDays(season, LA, new Date('2026-12-13T20:00:00Z'))).toEqual([]);
  });
  it('covers this week so far, newest first', () => {
    // Wed Dec 16, 10am LA
    expect(openDays(season, LA, new Date('2026-12-16T18:00:00Z'))).toEqual(['2026-12-16', '2026-12-15', '2026-12-14']);
  });
  it('keeps last week open until Monday noon, then drops it', () => {
    const before = openDays(season, LA, new Date('2026-12-21T19:59:00Z')); // Mon 11:59 LA
    expect(before[0]).toBe('2026-12-21');
    expect(before).toContain('2026-12-14');
    expect(before).toHaveLength(8);
    const after = openDays(season, LA, new Date('2026-12-21T20:00:00Z')); // Mon 12:00 LA
    expect(after).toEqual(['2026-12-21']);
  });
  it('stops after the last week', () => {
    // Season weeks end Sun Feb 7 2027; lock Mon Feb 8 noon.
    expect(openDays(season, LA, new Date('2027-02-08T19:00:00Z'))).toHaveLength(7);
    expect(openDays(season, LA, new Date('2027-02-08T21:00:00Z'))).toEqual([]);
  });
});

describe('scoringDue', () => {
  it('waits for the Monday-noon lock', () => {
    expect(scoringDue(season, LA, new Date('2026-12-21T19:59:00Z'))).toBe(false);
    expect(scoringDue(season, LA, new Date('2026-12-21T20:00:00Z'))).toBe(true);
    expect(scoringDue({ ...season, last_scored_week: 0 }, LA, new Date('2026-12-21T20:00:00Z'))).toBe(false);
  });
  it('stops after the last week and outside active seasons', () => {
    expect(scoringDue({ ...season, last_scored_week: 7 }, LA, new Date('2027-06-01T00:00:00Z'))).toBe(false);
    expect(scoringDue({ ...season, status: 'draft' }, LA, new Date('2027-06-01T00:00:00Z'))).toBe(false);
  });
});

describe('log input', () => {
  const spec = (templateId: string) => ({ templateId, baseline: 1, target: 2 });
  it('parses durations and decimals', () => {
    const t = getTemplate('run_distance');
    expect(parseLogValue(logInput(t, spec(t.id)), '3,5')).toBe(3.5);
    expect(parseLogValue(logInput(t, spec(t.id)), '-1')).toBeNaN();
    expect(parseLogValue(logInput(t, spec(t.id)), '')).toBeNaN();
    const inp = logInput(getTemplate('time_5k'), spec('time_5k'));
    expect(inp.kind).toBe('duration');
    expect(parseLogValue(inp, '24:30')).toBe(1470);
    expect(parseLogValue(inp, '1:02:03')).toBe(3723);
  });
});

describe('playoff weeks', () => {
  // 8 regular weeks from Oct 19 end Dec 13; 4-team playoffs add Dec 14–27.
  const po = { start_date: '2026-10-19', n_weeks: 8, playoff_size: 4, status: 'playoffs', last_scored_week: 7 } as Season;
  it('keeps logging open through the playoffs', () => {
    expect(openDays(po, LA, new Date('2026-12-16T18:00:00Z'))).toEqual(['2026-12-16', '2026-12-15', '2026-12-14']);
    expect(openDays({ ...po, playoff_size: 0 }, LA, new Date('2026-12-16T18:00:00Z'))).toEqual([]);
    expect(openDays({ ...po, status: 'complete' }, LA, new Date('2026-12-16T18:00:00Z'))).toEqual([]);
  });
  it('scores playoff weeks until the final', () => {
    expect(scoringDue(po, LA, new Date('2026-12-21T20:00:00Z'))).toBe(true);
    expect(scoringDue({ ...po, last_scored_week: 9 }, LA, new Date('2027-01-30T00:00:00Z'))).toBe(false);
    expect(scoringDue({ ...po, last_scored_week: 8 }, LA, new Date('2026-12-28T20:00:00Z'))).toBe(true);
  });
});
