import { describe, expect, it } from 'vitest';
import { approvalsNeeded, approvalStatus, effectiveDifficulty, lowerTiers, memberDraftStatus, type ReviewLike } from './index';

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

describe('tier override', () => {
  const beast = { templateId: 'workouts_any', baseline: 2, target: 4 };
  it('can lower but never raise a tier', () => {
    expect(effectiveDifficulty(beast, 10, 'push')).toMatchObject({ tier: 'push', multiplier: 1.15, overridden: true });
    const push = { templateId: 'workouts_any', baseline: 4, target: 5 };
    expect(effectiveDifficulty(push, 10, 'stretch')).toMatchObject({ tier: 'push', overridden: false });
    expect(effectiveDifficulty(beast, 10, null)).toMatchObject({ tier: 'beast', overridden: false });
  });
  it('lists lower tiers', () => {
    expect(lowerTiers('stretch')).toEqual(['maintain', 'push']);
    expect(lowerTiers('maintain')).toEqual([]);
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
