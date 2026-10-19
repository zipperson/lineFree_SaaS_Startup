import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { cert, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { PrismaService } from '../prisma/prisma.service.js';
import { WebPushService } from './web-push.service.js';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Sends FCM push notifications to customers.
 *
 * Firebase is OPTIONAL: if FCM_SERVICE_ACCOUNT_PATH is unset or invalid, the
 * service runs in a disabled/no-op mode (logs only) so the rest of the app —
 * and the demo — keeps working without a Firebase project.
 */
@Injectable()
export class NotificationService implements OnModuleInit {
  private readonly logger = new Logger(NotificationService.name);
  private app: App | null = null;
  private enabled = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly webPush: WebPushService,
  ) {}

  onModuleInit(): void {
    // Two ways to provide the Firebase service account:
    //  1. FCM_SERVICE_ACCOUNT_JSON — the raw JSON string (used on Railway,
    //     whose filesystem is ephemeral so a committed file won't persist).
    //  2. FCM_SERVICE_ACCOUNT_PATH — an absolute path to the JSON file (local).
    // JSON takes precedence when both are set.
    const rawJson = process.env.FCM_SERVICE_ACCOUNT_JSON;
    const path = process.env.FCM_SERVICE_ACCOUNT_PATH;

    let source: string;
    let serviceAccount: unknown;
    try {
      if (rawJson && rawJson.trim()) {
        serviceAccount = JSON.parse(rawJson);
        source = 'env JSON';
      } else if (path && path.trim()) {
        serviceAccount = JSON.parse(readFileSync(path, 'utf8'));
        source = 'file';
      } else {
        this.logger.warn(
          'FCM disabled: set FCM_SERVICE_ACCOUNT_JSON (Railway) or ' +
            'FCM_SERVICE_ACCOUNT_PATH (local). Push notifications will be logged only.',
        );
        return;
      }
    } catch (e) {
      this.logger.error(
        `FCM disabled: could not read/parse service account (${(e as Error).message}). Push will be logged only.`,
      );
      return;
    }

    try {
      this.app = initializeApp({
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
      });
      this.enabled = true;
      this.logger.log(`FCM initialized (from ${source}).`);
    } catch (e) {
      this.logger.error(
        `FCM disabled: failed to initialize (${(e as Error).message}). Push will be logged only.`,
      );
    }
  }

  /** Store/refresh a customer's device token. */
  async registerToken(customerId: string, token: string): Promise<void> {
    await this.prisma.customer.update({
      where: { id: customerId },
      data: { fcmToken: token },
    });
  }

  /**
   * Send a push to a customer by id across every channel they have: FCM (the
   * mobile app) AND Web Push (the no-app browser flow). No-ops safely per
   * channel if that channel is disabled or the customer has no token/sub.
   * Returns whether the FCM leg sent (kept for back-compat callers).
   */
  async sendToCustomer(customerId: string, msg: PushMessage): Promise<boolean> {
    // Fan out to the browser subscription(s) too — independent of FCM.
    void this.webPush.sendToCustomer(customerId, msg);

    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { fcmToken: true },
    });
    const token = customer?.fcmToken;

    if (!this.enabled || !this.app) {
      this.logger.log(
        `[FCM disabled] would send to ${customerId}: ${msg.title} - ${msg.body}`,
      );
      return false;
    }
    if (!token) {
      this.logger.log(`No FCM token for customer ${customerId}; skipping push.`);
      return false;
    }

    try {
      await getMessaging(this.app).send({
        token,
        notification: { title: msg.title, body: msg.body },
        data: msg.data,
      });
      return true;
    } catch (e) {
      // A bad/expired token shouldn't break the calling request. If FCM says
      // the token is no longer valid, PRUNE it so we stop retrying a dead
      // device on every future notification (reliability + less log noise).
      const code = (e as { code?: string; errorInfo?: { code?: string } })
        ?.errorInfo?.code ?? (e as { code?: string })?.code;
      const stale =
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token' ||
        code === 'messaging/invalid-argument';
      if (stale) {
        await this.prisma.customer
          .updateMany({
            where: { id: customerId, fcmToken: token },
            data: { fcmToken: null },
          })
          .catch(() => {});
        this.logger.log(
          `Pruned stale FCM token for customer ${customerId}.`,
        );
      } else {
        this.logger.warn(
          `FCM send failed for ${customerId}: ${(e as Error).message}`,
        );
      }
      return false;
    }
  }

  // --- Convenience wrappers for domain events ------------------------------

  notifyYoureNext(customerId: string, queueName: string): Promise<boolean> {
    return this.sendToCustomer(customerId, {
      title: "You're next in line",
      body: `You are next in the ${queueName} queue. Please get ready.`,
      data: { type: 'YOURE_NEXT' },
    });
  }

  notifyYourTurn(customerId: string, queueName: string): Promise<boolean> {
    return this.sendToCustomer(customerId, {
      title: "It's your turn",
      body: `You have been called in the ${queueName} queue.`,
      data: { type: 'YOUR_TURN' },
    });
  }

  notifyReservationConfirmed(
    customerId: string,
    resourceName: string,
    startTimeIso: string,
  ): Promise<boolean> {
    return this.sendToCustomer(customerId, {
      title: 'Reservation confirmed',
      body: `Your booking for ${resourceName} is confirmed.`,
      data: { type: 'RESERVATION_CONFIRMED', startTime: startTimeIso },
    });
  }

  notifyReservationDenied(
    customerId: string,
    resourceName: string,
    startTimeIso: string,
  ): Promise<boolean> {
    return this.sendToCustomer(customerId, {
      title: 'Reservation not accepted',
      body: `Your request for ${resourceName} could not be accepted. Please try another time.`,
      data: { type: 'RESERVATION_DENIED', startTime: startTimeIso },
    });
  }
}
