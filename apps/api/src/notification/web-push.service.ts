import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PushMessage } from './notification.service.js';

export interface WebPushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Browser Web Push for the no-app customer web flow. Mirrors the FCM
 * NotificationService but targets W3C Push subscriptions (service worker).
 *
 * VAPID is OPTIONAL: if the keys aren't configured the service runs disabled
 * (logs only), so local/demo keeps working without web-push set up.
 */
@Injectable()
export class WebPushService implements OnModuleInit {
  private readonly logger = new Logger(WebPushService.name);
  private enabled = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
    const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
    const subject = process.env.WEB_PUSH_SUBJECT ?? 'mailto:admin@linefree.app';
    if (!publicKey?.trim() || !privateKey?.trim()) {
      this.logger.warn(
        'Web Push disabled: set WEB_PUSH_PUBLIC_KEY + WEB_PUSH_PRIVATE_KEY ' +
          '(VAPID). Browser pushes will be logged only.',
      );
      return;
    }
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.enabled = true;
      this.logger.log('Web Push initialized (VAPID).');
    } catch (e) {
      this.logger.error(
        `Web Push disabled: ${(e as Error).message}. Pushes will be logged only.`,
      );
    }
  }

  /** The public VAPID key the browser needs to subscribe. */
  publicKey(): string | null {
    return process.env.WEB_PUSH_PUBLIC_KEY?.trim() || null;
  }

  /** Store/refresh a browser subscription for a customer. */
  async subscribe(
    customerId: string,
    sub: WebPushSubscriptionInput,
  ): Promise<void> {
    await this.prisma.webPushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      update: { customerId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      create: {
        customerId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
    });
  }

  /** Remove a subscription (e.g. on logout or unsubscribe). */
  async unsubscribe(endpoint: string): Promise<void> {
    await this.prisma.webPushSubscription.deleteMany({ where: { endpoint } });
  }

  /** Push to every browser subscription a customer has. No-ops if disabled. */
  async sendToCustomer(customerId: string, msg: PushMessage): Promise<void> {
    if (!this.enabled) {
      this.logger.log(
        `[Web Push disabled] would send to ${customerId}: ${msg.title}`,
      );
      return;
    }
    const subs = await this.prisma.webPushSubscription.findMany({
      where: { customerId },
    });
    if (subs.length === 0) return;

    const payload = JSON.stringify({
      title: msg.title,
      body: msg.body,
      data: msg.data ?? {},
    });

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404/410 = subscription expired/gone → prune it.
          if (status === 404 || status === 410) {
            await this.prisma.webPushSubscription
              .deleteMany({ where: { endpoint: s.endpoint } })
              .catch(() => {});
          } else {
            this.logger.warn(
              `Web Push send failed (${status ?? '?'}): ${(e as Error).message}`,
            );
          }
        }
      }),
    );
  }
}
