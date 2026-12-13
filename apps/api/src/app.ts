import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import type { AppEnv } from './config/env.js';
import type { DatabaseHandle } from './db/client.js';
import {
  HttpSpotifyAdapter,
  type SpotifyAdapter,
} from './integrations/spotify/spotifyClient.js';
import { registerSpotifyRoutes } from './integrations/spotify/spotifyRoutes.js';
import { verifyCsrfOrigin } from './middleware/auth.js';
import { registerAuthRoutes } from './modules/auth/authRoutes.js';
import { registerCollectionRoutes } from './modules/collections/collectionRoutes.js';
import { registerJamRoutes } from './modules/jam/jamRoutes.js';
import { registerNotificationRoutes } from './modules/notifications/notificationRoutes.js';
import { PushService } from './modules/notifications/pushService.js';
import { registerShareRoutes } from './modules/shares/shareRoutes.js';
import { SpaceEventHub } from './modules/spaces/spaceEvents.js';
import { registerSpaceRoutes } from './modules/spaces/spaceRoutes.js';
import { registerStatsRoutes } from './modules/stats/statsRoutes.js';
import { AppError } from './utils/errors.js';

export interface BuildAppOptions {
  dbHandle: DatabaseHandle;
  env: AppEnv;
  spotifyAdapter?: SpotifyAdapter;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { dbHandle, env } = options;
  const app = Fastify({
    bodyLimit: 2_000_000,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'development' ? 'info' : 'warn',
          },
  });

  await app.register(cookie, {
    secret: env.SESSION_SECRET,
  });

  await app.register(cors, {
    origin: [
      env.APP_URL,
      ...(env.VERCEL_URL ? [`https://${env.VERCEL_URL}`] : []),
      ...(env.VERCEL_PROJECT_PRODUCTION_URL
        ? [`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`]
        : []),
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ],
    credentials: true,
  });

  if (env.NODE_ENV !== 'test') {
    await app.register(rateLimit, {
      max: 180,
      timeWindow: '1 minute',
    });
  }

  app.addHook('onRequest', async (request) => {
    verifyCsrfOrigin(request, env);
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          details: error.flatten(),
        },
      });
    }

    request.log.error({ err: error }, 'Unhandled API error');
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Something went wrong on our side.',
      },
    });
  });

  app.get('/api/health', async () => {
    await dbHandle.ping();
    return {
      status: 'ok',
      db: 'ok',
      engine: dbHandle.kind,
      timestamp: new Date().toISOString(),
    };
  });

  const spaceEvents = new SpaceEventHub();
  const pushService = new PushService(dbHandle.db, env);
  const spotify = options.spotifyAdapter ?? new HttpSpotifyAdapter(dbHandle.db, env);

  registerAuthRoutes(app, { db: dbHandle.db, env });
  registerSpaceRoutes(app, { db: dbHandle.db, env, spaceEvents });
  registerSpotifyRoutes(app, { db: dbHandle.db, env, spotify });
  registerJamRoutes(app, { db: dbHandle.db });
  registerShareRoutes(app, { db: dbHandle.db, spotify, spaceEvents, pushService });
  registerCollectionRoutes(app, { db: dbHandle.db, spaceEvents });
  registerStatsRoutes(app, { db: dbHandle.db });
  registerNotificationRoutes(app, { db: dbHandle.db, pushService });

  return app;
}
