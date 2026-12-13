import { describe, expect, it } from 'vitest';
import { computeAchievements } from '../src/modules/stats/achievements.js';

describe('computeAchievements', () => {
  const members = [
    { userId: 'u1', displayName: 'Andrew' },
    { userId: 'u2', displayName: 'Marcus' },
  ];

  it('keeps achievements locked when space has no shares', () => {
    const result = computeAchievements({ members, shares: [], timeZone: 'UTC' });
    expect(result.every((a) => !a.unlocked)).toBe(true);
  });

  it('unlocks achievements with accurate evidence from real activity', () => {
    const tNight1 = new Date('2026-11-01T01:30:00Z');
    const tNight2 = new Date('2026-11-02T02:15:00Z');
    const shares = [
      {
        id: 's1',
        sharedByUserId: 'u1',
        primaryArtistName: 'Fred again..',
        createdAt: tNight1,
        otherMemberReactionsCount: 2,
        maxEngagementDelayDays: 9,
      },
      {
        id: 's2',
        sharedByUserId: 'u1',
        primaryArtistName: 'Fred again..',
        createdAt: tNight2,
        otherMemberReactionsCount: 1,
        maxEngagementDelayDays: 0,
      },
      {
        id: 's3',
        sharedByUserId: 'u1',
        primaryArtistName: 'Fred again..',
        createdAt: new Date('2026-11-03T15:00:00Z'),
        otherMemberReactionsCount: 0,
        maxEngagementDelayDays: 0,
      },
      {
        id: 's4',
        sharedByUserId: 'u1',
        primaryArtistName: 'Frank Ocean',
        createdAt: new Date('2026-11-04T15:00:00Z'),
        otherMemberReactionsCount: 0,
        maxEngagementDelayDays: 0,
      },
      {
        id: 's5',
        sharedByUserId: 'u2',
        primaryArtistName: 'Frank Ocean',
        createdAt: new Date('2026-11-05T15:00:00Z'),
        otherMemberReactionsCount: 1,
        maxEngagementDelayDays: 0,
      },
    ];

    const result = computeAchievements({ members, shares, timeZone: 'UTC' });
    const byId = new Map(result.map((a) => [a.id, a]));

    expect(byId.get('dj-of-the-period')?.unlocked).toBe(true);
    expect(byId.get('dj-of-the-period')?.winnerUserId).toBe('u1');

    expect(byId.get('music-influencer')?.unlocked).toBe(true);
    expect(byId.get('music-influencer')?.winnerUserId).toBe('u1');

    expect(byId.get('repeat-offender')?.unlocked).toBe(true);
    expect(byId.get('repeat-offender')?.evidenceText).toContain('Fred again..');

    expect(byId.get('music-gatekeeper')?.unlocked).toBe(true);
    expect(byId.get('music-gatekeeper')?.winnerUserId).toBe('u2');

    expect(byId.get('sleeper-hit')?.unlocked).toBe(true);
    expect(byId.get('night-owl')?.unlocked).toBe(true);
    expect(byId.get('taste-twins')?.unlocked).toBe(false);
  });
});
