import { describe, expect, it } from 'vitest';
import { approvalsNeeded, approvalStatus, allowedTiers, effectiveDifficulty, maxGoalScore, memberDraftStatus, votedTier, type ReviewLike } from './index';

const approve: ReviewLike = { verdict: 'approve', dismissed: false };
const challenge: ReviewLike = { verdict: 'challenge', dismissed: false };
const dismissed: ReviewLike = { verdict: 'challenge', dismissed: true };

describe('approval', () => {
  it('needs a majority of the other members', () => {
    expect([1, 2, 3, 4, 11].map(approvalsNeeded)).toEqual([1, 2, 2, 3, 6]);
  });

  it('approves on majority with no open challenges', () => {
    const base = { commishApproved: false, otherMembers: 3, deadlinePassed: false };
    expect(approvalStatus({ ...base, reviews: [approve] }).state).toBe('pending');
    expect(approvalStatus({ ...base, reviews: [approve, approve] }).state).toBe('approved');
    expect(approvalStatus({ ...base, reviews: [approve, approve, challenge] }).state).toBe('challenged');
    expect(approvalStatus({ ...base, reviews: [approve, approve, dismissed] }).state).toBe('approved');
  });

  it('auto-approves unchallenged goals after the deadline', () => {
    const base = { commishApproved: false, otherMembers: 3, deadlinePassed: true };
    expect(approvalStatus({ ...base, reviews: [] }).state).toBe('approved');
    expect(approvalStatus({ ...base, reviews: [challenge] }).state).toBe('challenged');
  });

  it('lets the commissioner approve over a challenge', () => {
    expect(approvalStatus({ commishApproved: true, otherMembers: 3, deadlinePassed: false, reviews: [challenge] }).state).toBe('approved');
  });
});

describe('tiers', () => {
  const beast = { templateId: 'workouts_any', baseline: 2, target: 4 };
  const push = { templateId: 'workouts_any', baseline: 4, target: 5 };
  const weight = { templateId: 'lose_weight', baseline: 200, target: 196 };

  it('shows harder tiers have a higher max', () => {
    expect((['maintain', 'push', 'stretch', 'beast'] as const).map(maxGoalScore)).toEqual([120, 138, 156, 180]);
  });

  it('caps body-measurement goals at stretch', () => {
    expect(allowedTiers(push)).toEqual(['maintain', 'push', 'stretch', 'beast']);
    expect(allowedTiers(weight)).toEqual(['maintain', 'push', 'stretch']);
  });

  it('takes the median vote; no vote means the calculated tier', () => {
    expect(votedTier('push', [])).toBeNull();
    expect(votedTier('push', [null, null, 'beast'])).toBe('push');
    expect(votedTier('push', ['stretch', 'beast', null])).toBe('stretch');
    expect(votedTier('push', ['maintain', 'maintain', null])).toBe('maintain');
    expect(votedTier('push', ['beast', 'beast'], 'stretch')).toBe('stretch');
  });

  it('breaks even splits toward the calculated tier', () => {
    expect(votedTier('push', ['stretch', null])).toBe('push');
    expect(votedTier('push', ['stretch', 'beast'])).toBe('stretch');
    expect(votedTier('beast', ['maintain', 'push'])).toBe('push');
    expect(votedTier('stretch', ['push', 'beast'])).toBe('push'); // equally near: lower
  });

  it('scores at the voted tier unless the commissioner set one', () => {
    expect(effectiveDifficulty(push, 10, null, ['beast', 'beast', null])).toMatchObject({ tier: 'beast', multiplier: 1.5, source: 'voted' });
    expect(effectiveDifficulty(push, 10, null, [null])).toMatchObject({ tier: 'push', source: 'calculated' });
    expect(effectiveDifficulty(push, 10, 'maintain', ['beast'])).toMatchObject({ tier: 'maintain', source: 'commissioner', overridden: true });
    expect(effectiveDifficulty(beast, 10, null)).toMatchObject({ tier: 'beast', source: 'calculated', overridden: false });
    expect(effectiveDifficulty(push, 10, 'beast')).toMatchObject({ tier: 'beast', multiplier: 1.5 });
  });

  it('never lets votes or the commissioner push a body-measurement goal past stretch', () => {
    expect(effectiveDifficulty(weight, 10, 'beast').tier).toBe('stretch');
    expect(effectiveDifficulty(weight, 10, null, ['beast', 'beast']).tier).not.toBe('beast');
  });
});

describe('member draft status', () => {
  const g = (templateId: string, state: 'approved' | 'pending' = 'approved') => ({ spec: { templateId, baseline: 2, target: 4 }, state });
  it('is ready when the set is valid and all approved', () => {
    expect(memberDraftStatus([g('workouts_any'), g('sleep_duration'), g('yoga_sessions')], 10, 3, 5).ready).toBe(true);
    expect(memberDraftStatus([g('workouts_any'), g('sleep_duration'), g('yoga_sessions', 'pending')], 10, 3, 5).ready).toBe(false);
    const short = memberDraftStatus([g('workouts_any')], 10, 3, 5);
    expect(short.ready).toBe(false);
    expect(short.problems[0]).toMatch(/at least 3/);
  });
});
