import type { AchievementResultDto } from '@twotune/shared';

export interface AchievementInputMember {
  userId: string;
  displayName: string;
}

export interface AchievementInputShare {
  id: string;
  sharedByUserId: string;
  primaryArtistName: string;
  createdAt: Date;
  otherMemberReactionsCount: number;
  maxEngagementDelayDays: number;
}

function getLocalHour(date: Date, timeZone: string): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone,
    }).format(date);
    const num = Number(formatted);
    return Number.isNaN(num) ? date.getUTCHours() : num % 24;
  } catch {
    return date.getUTCHours();
  }
}

export function computeAchievements(params: {
  members: AchievementInputMember[];
  shares: AchievementInputShare[];
  timeZone: string;
}): AchievementResultDto[] {
  const { members, shares, timeZone } = params;
  const memberName = new Map(members.map((m) => [m.userId, m.displayName]));

  const sharesByMember = new Map<string, number>();
  const reactionsFromOtherByMember = new Map<string, number>();
  const artistCountsByMember = new Map<string, Map<string, number>>();
  const artistsPerMember = new Map<string, Set<string>>();
  const nightSharesByMember = new Map<string, number>();

  for (const m of members) {
    sharesByMember.set(m.userId, 0);
    reactionsFromOtherByMember.set(m.userId, 0);
    artistCountsByMember.set(m.userId, new Map());
    artistsPerMember.set(m.userId, new Set());
    nightSharesByMember.set(m.userId, 0);
  }

  let sleeperWinner: { share: AchievementInputShare; days: number } | null = null;

  for (const s of shares) {
    sharesByMember.set(s.sharedByUserId, (sharesByMember.get(s.sharedByUserId) ?? 0) + 1);
    reactionsFromOtherByMember.set(
      s.sharedByUserId,
      (reactionsFromOtherByMember.get(s.sharedByUserId) ?? 0) + s.otherMemberReactionsCount,
    );

    const artistMap = artistCountsByMember.get(s.sharedByUserId) ?? new Map<string, number>();
    artistMap.set(s.primaryArtistName, (artistMap.get(s.primaryArtistName) ?? 0) + 1);
    artistCountsByMember.set(s.sharedByUserId, artistMap);

    const artistSet = artistsPerMember.get(s.sharedByUserId) ?? new Set<string>();
    artistSet.add(s.primaryArtistName.toLowerCase());
    artistsPerMember.set(s.sharedByUserId, artistSet);

    const hour = getLocalHour(s.createdAt, timeZone);
    if (hour >= 0 && hour < 5) {
      nightSharesByMember.set(
        s.sharedByUserId,
        (nightSharesByMember.get(s.sharedByUserId) ?? 0) + 1,
      );
    }

    if (s.maxEngagementDelayDays >= 7) {
      if (!sleeperWinner || s.maxEngagementDelayDays > sleeperWinner.days) {
        sleeperWinner = { share: s, days: s.maxEngagementDelayDays };
      }
    }
  }

  // 1. DJ of the Moment
  const sortedByShares = [...sharesByMember.entries()].sort((a, b) => b[1] - a[1]);
  const topSharer = sortedByShares[0];
  const secondSharer = sortedByShares[1];
  const djUnlocked =
    Boolean(topSharer && topSharer[1] > 0) &&
    (!secondSharer || topSharer![1] > secondSharer[1]);

  // 2. Music Influencer
  const sortedByReactions = [...reactionsFromOtherByMember.entries()].sort((a, b) => b[1] - a[1]);
  const topInfluencer = sortedByReactions[0];
  const secondInfluencer = sortedByReactions[1];
  const influencerUnlocked =
    Boolean(topInfluencer && topInfluencer[1] > 0) &&
    (!secondInfluencer || topInfluencer![1] > secondInfluencer[1]);

  // 3. Repeat Offender
  let repeatWinner: { userId: string; artist: string; count: number } | null = null;
  for (const [userId, artistMap] of artistCountsByMember.entries()) {
    for (const [artist, count] of artistMap.entries()) {
      if (count >= 3 && (!repeatWinner || count > repeatWinner.count)) {
        repeatWinner = { userId, artist, count };
      }
    }
  }

  // 4. Music Gatekeeper (both members present, total >= 5, one shares significantly fewer)
  let gatekeeperUserId: string | null = null;
  let gatekeeperEvidence = 'Unlocked when at least 5 tracks are shared with an uneven split.';
  if (members.length === 2 && shares.length >= 5 && topSharer && secondSharer) {
    if (secondSharer[1] * 2 <= topSharer[1]) {
      gatekeeperUserId = secondSharer[0];
      gatekeeperEvidence = `${memberName.get(gatekeeperUserId)} shared ${secondSharer[1]} vs ${topSharer[1]} tracks`;
    }
  }

  // 5. Taste Twins
  let sharedArtistsCount = 0;
  if (members.length === 2) {
    const first = artistsPerMember.get(members[0]!.userId) ?? new Set();
    const second = artistsPerMember.get(members[1]!.userId) ?? new Set();
    for (const artist of first) {
      if (second.has(artist)) sharedArtistsCount += 1;
    }
  }

  // 6. Night Owl
  const sortedNight = [...nightSharesByMember.entries()].sort((a, b) => b[1] - a[1]);
  const topNight = sortedNight[0];
  const nightUnlocked = Boolean(topNight && topNight[1] >= 2);

  return [
    {
      id: 'dj-of-the-period',
      title: 'DJ of the Moment',
      description: 'Shared the most tracks in this time window.',
      unlocked: djUnlocked,
      winnerUserId: djUnlocked && topSharer ? topSharer[0] : null,
      winnerDisplayName: djUnlocked && topSharer ? (memberName.get(topSharer[0]) ?? null) : null,
      evidenceText: djUnlocked && topSharer
        ? `${memberName.get(topSharer[0])} leads with ${topSharer[1]} shared track${topSharer[1] === 1 ? '' : 's'}`
        : shares.length === 0
          ? 'Share a track to claim the aux.'
          : 'Currently tied at the top!',
    },
    {
      id: 'music-influencer',
      title: 'Music Influencer',
      description: 'Received the most reactions from your brother on shared tracks.',
      unlocked: influencerUnlocked,
      winnerUserId: influencerUnlocked && topInfluencer ? topInfluencer[0] : null,
      winnerDisplayName:
        influencerUnlocked && topInfluencer ? (memberName.get(topInfluencer[0]) ?? null) : null,
      evidenceText: influencerUnlocked && topInfluencer
        ? `${memberName.get(topInfluencer[0])} earned ${topInfluencer[1]} reaction${topInfluencer[1] === 1 ? '' : 's'}`
        : 'React to each other’s tracks to crown an influencer.',
    },
    {
      id: 'repeat-offender',
      title: 'Repeat Offender',
      description: 'Shared the same artist at least 3 times.',
      unlocked: Boolean(repeatWinner),
      winnerUserId: repeatWinner?.userId ?? null,
      winnerDisplayName: repeatWinner ? (memberName.get(repeatWinner.userId) ?? null) : null,
      evidenceText: repeatWinner
        ? `${memberName.get(repeatWinner.userId)} shared ${repeatWinner.artist} ${repeatWinner.count} times`
        : 'Share an artist 3+ times to unlock.',
    },
    {
      id: 'music-gatekeeper',
      title: 'Music Gatekeeper',
      description: 'Holding back the vault — shared half as many tracks (or fewer) when 5+ tracks exist.',
      unlocked: Boolean(gatekeeperUserId),
      winnerUserId: gatekeeperUserId,
      winnerDisplayName: gatekeeperUserId ? (memberName.get(gatekeeperUserId) ?? null) : null,
      evidenceText: gatekeeperEvidence,
    },
    {
      id: 'taste-twins',
      title: 'Taste Twins',
      description: 'Both brothers independently shared at least 3 artists in common.',
      unlocked: sharedArtistsCount >= 3,
      winnerUserId: null,
      winnerDisplayName: sharedArtistsCount >= 3 ? 'Both of you' : null,
      evidenceText: `${sharedArtistsCount} / 3 artists shared by both brothers`,
    },
    {
      id: 'sleeper-hit',
      title: 'Sleeper Hit',
      description: 'A track got reacted to or discussed at least 7 days after it was shared.',
      unlocked: Boolean(sleeperWinner),
      winnerUserId: sleeperWinner?.share.sharedByUserId ?? null,
      winnerDisplayName: sleeperWinner
        ? (memberName.get(sleeperWinner.share.sharedByUserId) ?? null)
        : null,
      evidenceText: sleeperWinner
        ? `A share by ${memberName.get(sleeperWinner.share.sharedByUserId)} woke up ${Math.floor(sleeperWinner.days)} days later`
        : 'Wait 7+ days and revisit an older share.',
    },
    {
      id: 'night-owl',
      title: 'Night Owl',
      description: 'Dropped at least 2 late-night tracks between midnight and 5 AM.',
      unlocked: nightUnlocked,
      winnerUserId: nightUnlocked && topNight ? topNight[0] : null,
      winnerDisplayName:
        nightUnlocked && topNight ? (memberName.get(topNight[0]) ?? null) : null,
      evidenceText: nightUnlocked && topNight
        ? `${memberName.get(topNight[0])} shared ${topNight[1]} late-night tracks`
        : 'Share 2+ tracks between 12 AM and 5 AM.',
    },
  ];
}
