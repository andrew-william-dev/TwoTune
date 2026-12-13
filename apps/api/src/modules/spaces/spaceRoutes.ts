import type { FastifyInstance } from 'fastify';
import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import {
  createSpaceSchema,
  joinSpaceSchema,
  MAX_SPACE_MEMBERS,
} from '@twotune/shared';
import type { AppEnv } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import { spaceInvites, spaceMembers, spaces } from '../../db/schema.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { generateInviteCode, sha256Hex } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { getUserSpaceSummary } from '../auth/authRoutes.js';
import type { SpaceEventHub } from './spaceEvents.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function extractInviteCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  // Accept full URL like https://.../invite/CODE or raw code
  try {
    const url = new URL(trimmed);
    const parts = url.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last.toUpperCase();
  } catch {
    // Raw code
  }
  return trimmed.toUpperCase();
}

export function registerSpaceRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase; env: AppEnv; spaceEvents: SpaceEventHub },
): void {
  const { db, env, spaceEvents } = deps;
  const { requireAuth, requireSpace } = createAuthGuards(db);

  app.post('/api/spaces', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = createSpaceSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid space creation payload.', {
        issues: parsed.error.flatten(),
      });
    }

    const user = request.authUser!;

    if (env.SPACE_CREATION_SECRET) {
      if (parsed.data.creationSecret !== env.SPACE_CREATION_SECRET) {
        throw new AppError(
          403,
          'INVALID_CREATION_SECRET',
          'A valid space creation key is required on this server.',
        );
      }
    }

    const existingMembership = await db
      .select({ id: spaceMembers.id })
      .from(spaceMembers)
      .where(eq(spaceMembers.userId, user.id))
      .limit(1);

    if (existingMembership[0]) {
      throw new AppError(409, 'ALREADY_IN_SPACE', 'You are already a member of a space.');
    }

    if (env.MAX_SPACES !== undefined) {
      const [totalRow] = await db.select({ total: count() }).from(spaces);
      if (Number(totalRow?.total ?? 0) >= env.MAX_SPACES) {
        throw new AppError(
          403,
          'SPACE_CREATION_DISABLED',
          'Maximum number of spaces reached on this server.',
        );
      }
    }

    const inviteCode = generateInviteCode();
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const createdSpace = await db.transaction(async (tx) => {
      const [space] = await tx
        .insert(spaces)
        .values({
          name: parsed.data.name,
          createdByUserId: user.id,
        })
        .returning();

      if (!space) {
        throw new AppError(500, 'SPACE_CREATE_FAILED', 'Could not create space.');
      }

      await tx.insert(spaceMembers).values({
        spaceId: space.id,
        userId: user.id,
        role: 'owner',
      });

      await tx.insert(spaceInvites).values({
        spaceId: space.id,
        createdByUserId: user.id,
        codeHash: sha256Hex(inviteCode),
        codePrefix: inviteCode.slice(0, 4),
        expiresAt,
      });

      return space;
    });

    const summary = await getUserSpaceSummary(db, user.id, env);

    return reply.status(201).send({
      space: summary,
      invite: {
        code: inviteCode,
        inviteUrl: `${env.APP_URL}/invite/${inviteCode}`,
        expiresAt: expiresAt.toISOString(),
      },
      spaceId: createdSpace.id,
    });
  });

  app.get('/api/spaces/current', { preHandler: [requireSpace] }, async (request) => {
    const user = request.authUser!;
    const { spaceId } = request.spaceContext!;
    const summary = await getUserSpaceSummary(db, user.id, env);

    const activeInvites = await db
      .select({
        codePrefix: spaceInvites.codePrefix,
        expiresAt: spaceInvites.expiresAt,
      })
      .from(spaceInvites)
      .where(
        and(
          eq(spaceInvites.spaceId, spaceId),
          isNull(spaceInvites.redeemedAt),
          isNull(spaceInvites.revokedAt),
          gt(spaceInvites.expiresAt, new Date()),
        ),
      )
      .limit(1);

    return {
      space: summary,
      activeInvite: activeInvites[0]
        ? {
            codePrefix: activeInvites[0].codePrefix,
            expiresAt: activeInvites[0].expiresAt.toISOString(),
          }
        : null,
    };
  });

  app.post(
    '/api/spaces/current/invites',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const user = request.authUser!;
      const { spaceId } = request.spaceContext!;

      const [countRow] = await db
        .select({ memberCount: count() })
        .from(spaceMembers)
        .where(eq(spaceMembers.spaceId, spaceId));

      if (Number(countRow?.memberCount ?? 0) >= MAX_SPACE_MEMBERS) {
        throw new AppError(409, 'SPACE_FULL', 'This private space already has two members.');
      }

      const inviteCode = generateInviteCode();
      const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

      await db.transaction(async (tx) => {
        await tx
          .update(spaceInvites)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(spaceInvites.spaceId, spaceId),
              isNull(spaceInvites.redeemedAt),
              isNull(spaceInvites.revokedAt),
            ),
          );

        await tx.insert(spaceInvites).values({
          spaceId,
          createdByUserId: user.id,
          codeHash: sha256Hex(inviteCode),
          codePrefix: inviteCode.slice(0, 4),
          expiresAt,
        });
      });

      return reply.status(201).send({
        code: inviteCode,
        inviteUrl: `${env.APP_URL}/invite/${inviteCode}`,
        expiresAt: expiresAt.toISOString(),
      });
    },
  );

  app.post('/api/spaces/join', { preHandler: [requireAuth] }, async (request) => {
    const parsed = joinSpaceSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Valid invite code is required.');
    }

    const user = request.authUser!;
    const code = extractInviteCode(parsed.data.code);
    const codeHash = sha256Hex(code);

    const existingMembership = await db
      .select({ id: spaceMembers.id })
      .from(spaceMembers)
      .where(eq(spaceMembers.userId, user.id))
      .limit(1);

    if (existingMembership[0]) {
      throw new AppError(409, 'ALREADY_IN_SPACE', 'You are already in a space.');
    }

    const joinedSpaceId = await db.transaction(async (tx) => {
      const inviteRows = await tx
        .select()
        .from(spaceInvites)
        .where(eq(spaceInvites.codeHash, codeHash))
        .limit(1);

      const invite = inviteRows[0];
      const now = new Date();

      if (
        !invite ||
        invite.revokedAt !== null ||
        invite.redeemedAt !== null ||
        invite.expiresAt <= now
      ) {
        throw new AppError(
          404,
          'INVALID_OR_EXPIRED_INVITE',
          'This invite code is invalid, already used, or expired.',
        );
      }

      // Lock the space row so concurrent join attempts serialize cleanly
      await tx.execute(sql`SELECT id FROM spaces WHERE id = ${invite.spaceId} FOR UPDATE`);

      const [countRow] = await tx
        .select({ memberCount: count() })
        .from(spaceMembers)
        .where(eq(spaceMembers.spaceId, invite.spaceId));

      if (Number(countRow?.memberCount ?? 0) >= MAX_SPACE_MEMBERS) {
        throw new AppError(409, 'SPACE_FULL', 'This private space already has two members.');
      }

      await tx.insert(spaceMembers).values({
        spaceId: invite.spaceId,
        userId: user.id,
        role: 'member',
      });

      await tx
        .update(spaceInvites)
        .set({
          redeemedByUserId: user.id,
          redeemedAt: now,
        })
        .where(eq(spaceInvites.id, invite.id));

      return invite.spaceId;
    });

    spaceEvents.emit(joinedSpaceId, { type: 'member:joined', userId: user.id });

    const summary = await getUserSpaceSummary(db, user.id, env);
    return { space: summary };
  });
}
