import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
  type AvatarColor,
  type SpaceSummary,
  type SpotifyConnectionSummary,
  type UserSummary,
} from '@twotune/shared';
import type { AppEnv } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import {
  externalConnections,
  sessions,
  spaceMembers,
  spaces,
  users,
} from '../../db/schema.js';
import {
  clearSessionCookie,
  createAuthGuards,
  SESSION_TTL_MS,
  setSessionCookie,
} from '../../middleware/auth.js';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

export async function getUserSpaceSummary(
  db: AppDatabase,
  userId: string,
  env: AppEnv,
): Promise<SpaceSummary | null> {
  const membershipRows = await db
    .select({
      spaceId: spaces.id,
      name: spaces.name,
      createdAt: spaces.createdAt,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaceMembers.spaceId, spaces.id))
    .where(eq(spaceMembers.userId, userId))
    .limit(1);

  const spaceRow = membershipRows[0];
  if (!spaceRow) return null;

  const memberRows = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      role: spaceMembers.role,
      joinedAt: spaceMembers.joinedAt,
      spotifyStatus: externalConnections.status,
    })
    .from(spaceMembers)
    .innerJoin(users, eq(spaceMembers.userId, users.id))
    .leftJoin(
      externalConnections,
      eq(externalConnections.userId, users.id),
    )
    .where(eq(spaceMembers.spaceId, spaceRow.spaceId));

  return {
    id: spaceRow.spaceId,
    name: spaceRow.name,
    createdAt: spaceRow.createdAt.toISOString(),
    requiresCreationSecret: Boolean(env.SPACE_CREATION_SECRET),
    members: memberRows.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      avatarColor: m.avatarColor as AvatarColor,
      role: m.role === 'owner' ? 'owner' : 'member',
      joinedAt: m.joinedAt.toISOString(),
      spotifyConnected: m.spotifyStatus === 'active',
    })),
  };
}

export async function getUserSpotifySummary(
  db: AppDatabase,
  userId: string,
): Promise<SpotifyConnectionSummary> {
  const rows = await db
    .select({
      status: externalConnections.status,
      displayName: externalConnections.providerDisplayName,
      avatarUrl: externalConnections.providerAvatarUrl,
    })
    .from(externalConnections)
    .where(eq(externalConnections.userId, userId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return {
      connected: false,
      status: 'disconnected',
      displayName: null,
      avatarUrl: null,
    };
  }

  return {
    connected: row.status === 'active',
    status:
      row.status === 'active' || row.status === 'revoked' || row.status === 'error'
        ? row.status
        : 'error',
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
  };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase; env: AppEnv },
): void {
  const { db, env } = deps;
  const { requireAuth } = createAuthGuards(db);

  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid registration fields.', {
        issues: parsed.error.flatten(),
      });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing[0]) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(users)
      .values({
        email,
        passwordHash,
        displayName: parsed.data.displayName,
        avatarColor: parsed.data.avatarColor ?? 'purple',
        timezone: parsed.data.timezone ?? 'UTC',
      })
      .returning();

    if (!created) {
      throw new AppError(500, 'USER_CREATE_FAILED', 'Could not create user.');
    }

    const sessionToken = generateOpaqueToken(32);
    await db.insert(sessions).values({
      userId: created.id,
      tokenHash: sha256Hex(sessionToken),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      userAgent: request.headers['user-agent'] ?? null,
    });

    setSessionCookie(reply, sessionToken, env);

    const userSummary: UserSummary = {
      id: created.id,
      email: created.email,
      displayName: created.displayName,
      avatarColor: created.avatarColor as AvatarColor,
      timezone: created.timezone,
    };

    return reply.status(201).send({
      user: userSummary,
      space: null,
      requiresCreationSecret: Boolean(env.SPACE_CREATION_SECRET),
    });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid login credentials.', {
        issues: parsed.error.flatten(),
      });
    }

    const email = parsed.data.email.toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = rows[0];

    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (parsed.data.timezone && parsed.data.timezone !== user.timezone) {
      await db
        .update(users)
        .set({ timezone: parsed.data.timezone, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      user.timezone = parsed.data.timezone;
    }

    const sessionToken = generateOpaqueToken(32);
    await db.insert(sessions).values({
      userId: user.id,
      tokenHash: sha256Hex(sessionToken),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      userAgent: request.headers['user-agent'] ?? null,
    });

    setSessionCookie(reply, sessionToken, env);

    const space = await getUserSpaceSummary(db, user.id, env);
    const spotify = await getUserSpotifySummary(db, user.id);

    return reply.send({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarColor: user.avatarColor as AvatarColor,
        timezone: user.timezone,
      },
      space,
      spotify,
      requiresCreationSecret: Boolean(env.SPACE_CREATION_SECRET),
    });
  });

  app.post('/api/auth/logout', { preHandler: [requireAuth] }, async (request, reply) => {
    await db.delete(sessions).where(eq(sessions.id, request.authUser!.sessionId));
    clearSessionCookie(reply, env);
    return reply.status(204).send();
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const user = request.authUser!;
    const [space, spotify] = await Promise.all([
      getUserSpaceSummary(db, user.id, env),
      getUserSpotifySummary(db, user.id),
    ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarColor: user.avatarColor as AvatarColor,
        timezone: user.timezone,
      },
      space,
      spotify,
      requiresCreationSecret: Boolean(env.SPACE_CREATION_SECRET),
    };
  });

  app.patch('/api/profile', { preHandler: [requireAuth] }, async (request) => {
    const parsed = updateProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid profile updates.', {
        issues: parsed.error.flatten(),
      });
    }

    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.displayName !== undefined) updates.displayName = parsed.data.displayName;
    if (parsed.data.avatarColor !== undefined) updates.avatarColor = parsed.data.avatarColor;
    if (parsed.data.timezone !== undefined) updates.timezone = parsed.data.timezone;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, request.authUser!.id))
      .returning();

    if (!updated) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }

    return {
      user: {
        id: updated.id,
        email: updated.email,
        displayName: updated.displayName,
        avatarColor: updated.avatarColor as AvatarColor,
        timezone: updated.timezone,
      },
    };
  });
}
