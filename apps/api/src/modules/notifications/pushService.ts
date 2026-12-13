import { and, eq, ne } from 'drizzle-orm';
import webpush from 'web-push';
import type { AppEnv } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import { pushSubscriptions, spaceMembers } from '../../db/schema.js';

export interface PushPayload {
  title: string;
  body: string;
  url: string;
}

export class PushService {
  private readonly enabled: boolean;

  constructor(
    private readonly db: AppDatabase,
    private readonly env: AppEnv,
  ) {
    this.enabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
    if (this.enabled) {
      webpush.setVapidDetails(
        env.VAPID_SUBJECT || 'mailto:admin@twotune.local',
        env.VAPID_PUBLIC_KEY,
        env.VAPID_PRIVATE_KEY,
      );
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getPublicKey(): string | null {
    return this.enabled ? this.env.VAPID_PUBLIC_KEY : null;
  }

  async notifySpaceMembers(
    spaceId: string,
    excludeUserId: string,
    payload: PushPayload,
  ): Promise<void> {
    if (!this.enabled) return;

    const subs = await this.db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        p256dhKey: pushSubscriptions.p256dhKey,
        authKey: pushSubscriptions.authKey,
      })
      .from(pushSubscriptions)
      .innerJoin(spaceMembers, eq(pushSubscriptions.userId, spaceMembers.userId))
      .where(
        and(
          eq(spaceMembers.spaceId, spaceId),
          ne(spaceMembers.userId, excludeUserId),
        ),
      );

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dhKey, auth: sub.authKey },
            },
            JSON.stringify(payload),
          );
          await this.db
            .update(pushSubscriptions)
            .set({ lastUsedAt: new Date() })
            .where(eq(pushSubscriptions.id, sub.id));
        } catch (err: unknown) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await this.db
              .delete(pushSubscriptions)
              .where(eq(pushSubscriptions.id, sub.id));
          }
        }
      }),
    );
  }
}
