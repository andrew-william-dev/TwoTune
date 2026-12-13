import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import {
  deletePushSubscriptionSchema,
  pushSubscriptionSchema,
} from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import { pushSubscriptions } from '../../db/schema.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';
import type { PushService } from './pushService.js';

export function registerNotificationRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase; pushService: PushService },
): void {
  const { db, pushService } = deps;
  const { requireAuth } = createAuthGuards(db);

  app.get('/api/notifications/vapid-public-key', { preHandler: [requireAuth] }, async () => {
    return {
      enabled: pushService.isEnabled(),
      publicKey: pushService.getPublicKey(),
    };
  });

  app.post(
    '/api/notifications/subscriptions',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = pushSubscriptionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid push subscription payload.');
      }

      await db
        .insert(pushSubscriptions)
        .values({
          userId: request.authUser!.id,
          endpoint: parsed.data.endpoint,
          p256dhKey: parsed.data.keys.p256dh,
          authKey: parsed.data.keys.auth,
          userAgent: request.headers['user-agent'] ?? null,
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId: request.authUser!.id,
            p256dhKey: parsed.data.keys.p256dh,
            authKey: parsed.data.keys.auth,
            userAgent: request.headers['user-agent'] ?? null,
          },
        });

      return reply.status(201).send({ subscribed: true });
    },
  );

  app.delete(
    '/api/notifications/subscriptions',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsed = deletePushSubscriptionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid push endpoint.');
      }

      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, request.authUser!.id),
            eq(pushSubscriptions.endpoint, parsed.data.endpoint),
          ),
        );

      return reply.status(204).send();
    },
  );
}
