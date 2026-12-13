import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import type { AppEnv } from '../config/env.js';
import type { AppDatabase } from '../db/client.js';
import { sessions, spaceMembers, users } from '../db/schema.js';
import { sha256Hex } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export const SESSION_COOKIE_NAME = 'twotune_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthUserContext {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  timezone: string;
  sessionId: string;
}

export interface SpaceContext {
  spaceId: string;
  role: 'owner' | 'member';
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUserContext;
    spaceContext?: SpaceContext;
  }
}

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
  env: AppEnv,
): void {
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: env.NODE_ENV === 'production',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(reply: FastifyReply, env: AppEnv): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: env.NODE_ENV === 'production',
  });
}

export function verifyCsrfOrigin(request: FastifyRequest, env: AppEnv): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }

  const origin = request.headers.origin;
  if (!origin) {
    // Allow non-browser / test inject calls without Origin header,
    // while browsers always send Origin on same-origin or CORS mutations.
    return;
  }

  const allowedOrigins = new Set<string>([
    new URL(env.APP_URL).origin,
    new URL(env.API_URL).origin,
    ...(env.VERCEL_URL ? [`https://${env.VERCEL_URL}`] : []),
    ...(env.VERCEL_PROJECT_PRODUCTION_URL
      ? [`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`]
      : []),
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);

  if (!allowedOrigins.has(origin)) {
    throw new AppError(403, 'INVALID_ORIGIN', 'Cross-origin request blocked.');
  }
}

export function createAuthGuards(db: AppDatabase) {
  async function loadSession(request: FastifyRequest): Promise<AuthUserContext | null> {
    if (request.authUser) return request.authUser;
    const rawToken = request.cookies[SESSION_COOKIE_NAME];
    if (!rawToken) return null;

    const tokenHash = sha256Hex(rawToken);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        timezone: users.timezone,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    // Sliding renewal when less than 15 days left
    if (row.expiresAt.getTime() - now.getTime() < 15 * 24 * 60 * 60 * 1000) {
      await db
        .update(sessions)
        .set({ expiresAt: new Date(now.getTime() + SESSION_TTL_MS) })
        .where(eq(sessions.id, row.sessionId));
    }

    const user: AuthUserContext = {
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      avatarColor: row.avatarColor,
      timezone: row.timezone,
      sessionId: row.sessionId,
    };
    request.authUser = user;
    return user;
  }

  async function requireAuth(request: FastifyRequest): Promise<void> {
    const user = await loadSession(request);
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
  }

  async function requireSpace(request: FastifyRequest): Promise<void> {
    await requireAuth(request);
    const user = request.authUser!;
    if (request.spaceContext) return;

    const rows = await db
      .select({
        spaceId: spaceMembers.spaceId,
        role: spaceMembers.role,
      })
      .from(spaceMembers)
      .where(eq(spaceMembers.userId, user.id))
      .limit(1);

    const membership = rows[0];
    if (!membership) {
      throw new AppError(403, 'SPACE_REQUIRED', 'Join or create a private space first.');
    }

    request.spaceContext = {
      spaceId: membership.spaceId,
      role: membership.role === 'owner' ? 'owner' : 'member',
    };
  }

  return { loadSession, requireAuth, requireSpace };
}
