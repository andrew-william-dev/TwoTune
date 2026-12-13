import type { FastifyInstance } from 'fastify';
import { statsQuerySchema } from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';
import { getSpaceStats } from './statsService.js';

export function registerStatsRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase },
): void {
  const { db } = deps;
  const { requireSpace } = createAuthGuards(db);

  app.get('/api/stats', { preHandler: [requireSpace] }, async (request) => {
    const parsed = statsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid stats range.');
    }

    return getSpaceStats({
      db,
      spaceId: request.spaceContext!.spaceId,
      currentUserId: request.authUser!.id,
      timeZone: request.authUser!.timezone,
      range: parsed.data.range,
    });
  });
}
