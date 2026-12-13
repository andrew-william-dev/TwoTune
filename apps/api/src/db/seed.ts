import { eq } from 'drizzle-orm';
import { parseEnv } from '../config/env.js';
import { hashPassword } from '../utils/crypto.js';
import { createDatabase } from './client.js';
import {
  collectionItems,
  collections,
  shareComments,
  shareReactions,
  shares,
  spaceMembers,
  spaces,
  tracks,
  users,
} from './schema.js';

async function main() {
  const env = parseEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed database in production mode.');
  }

  const handle = await createDatabase({ databaseUrl: env.DATABASE_URL });
  await handle.migrate();
  const { db } = handle;

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'andrew@demo.twotune'))
    .limit(1);

  if (existing[0]) {
    console.log('Demo seed already present.');
    await handle.close();
    return;
  }

  const passwordHash = await hashPassword('demo-pass-123');
  const [andrew, bro] = await db
    .insert(users)
    .values([
      {
        email: 'andrew@demo.twotune',
        passwordHash,
        displayName: 'Andrew',
        avatarColor: 'purple',
        timezone: 'UTC',
      },
      {
        email: 'brother@demo.twotune',
        passwordHash,
        displayName: 'Marcus',
        avatarColor: 'pink',
        timezone: 'UTC',
      },
    ])
    .returning();

  const [space] = await db
    .insert(spaces)
    .values({ name: 'Demo Clubhouse', createdByUserId: andrew!.id })
    .returning();

  await db.insert(spaceMembers).values([
    { spaceId: space!.id, userId: andrew!.id, role: 'owner' },
    { spaceId: space!.id, userId: bro!.id, role: 'member' },
  ]);

  const [track1, track2] = await db
    .insert(tracks)
    .values([
      {
        spotifyTrackId: '4uLU6hMCjMI75M1A2tKUQC',
        title: 'Nights',
        artists: [{ id: '2h93pZq0e7k5yf4dywlkpM', name: 'Frank Ocean' }],
        primaryArtistName: 'Frank Ocean',
        albumId: '3mH6qwIy9crq0I9YQbOuDf',
        albumName: 'Blonde',
        artworkUrl: null,
        durationMs: 307151,
        explicit: true,
        spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
        spotifyUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
      },
      {
        spotifyTrackId: '11dFghVXANMlKmJXsNCbNl',
        title: 'Delilah (pull me out of this)',
        artists: [{ id: '4oLeXFyACqeem2VImYeBFe', name: 'Fred again..' }],
        primaryArtistName: 'Fred again..',
        albumId: '1DFixLWuPkv3KT3TnV35m3',
        albumName: 'Actual Life 3',
        artworkUrl: null,
        durationMs: 250120,
        explicit: false,
        spotifyUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl',
        spotifyUri: 'spotify:track:11dFghVXANMlKmJXsNCbNl',
      },
    ])
    .returning();

  const [share1, share2] = await db
    .insert(shares)
    .values([
      {
        spaceId: space!.id,
        sharedByUserId: andrew!.id,
        trackId: track1!.id,
        note: 'BRO YOU NEED TO LISTEN TO THE BEAT SWITCH AT 3:30.',
      },
      {
        spaceId: space!.id,
        sharedByUserId: bro!.id,
        trackId: track2!.id,
        note: 'Late night drive anthem.',
      },
    ])
    .returning();

  await db.insert(shareReactions).values({
    spaceId: space!.id,
    shareId: share1!.id,
    userId: bro!.id,
    emoji: '🤯',
  });

  await db.insert(shareComments).values({
    spaceId: space!.id,
    shareId: share1!.id,
    userId: bro!.id,
    body: 'Instant classic. Going straight in the late-night list.',
  });

  const [col] = await db
    .insert(collections)
    .values({
      spaceId: space!.id,
      createdByUserId: andrew!.id,
      title: 'Late-night music',
      emoji: '🌙',
      description: 'Tracks for 1 AM drives.',
    })
    .returning();

  await db.insert(collectionItems).values({
    spaceId: space!.id,
    collectionId: col!.id,
    shareId: share2!.id,
    trackId: track2!.id,
    addedByUserId: andrew!.id,
  });

  console.log('Seeded demo space with Andrew & Marcus.');
  await handle.close();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
