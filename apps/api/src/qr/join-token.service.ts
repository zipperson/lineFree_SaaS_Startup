import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeOpenStatus } from '../common/time.js';
import { TicketStatus } from '../generated/prisma/enums.js';

export interface PublicQueueInfo {
  token: string;
  queueId: string;
  queueName: string;
  businessId: string;
  businessName: string;
  businessImageUrl: string | null;
  serviceId: string | null;
  serviceName: string | null;
  status: 'open' | 'after_hours' | 'closed';
  waiting: number; // people currently waiting in line
}

/**
 * Opaque, rotatable "scan to join" tokens for queues. A token maps 1:1 to a
 * queue; the dashboard renders a QR of /q/<token>, and the public customer page
 * resolves the token (unauthenticated) to render a landing page before the
 * customer logs in via phone+OTP and joins.
 */
@Injectable()
export class JoinTokenService {
  constructor(private readonly prisma: PrismaService) {}

  // URL-safe opaque token (base64url, ~22 chars from 16 bytes).
  private generateToken(): string {
    return randomBytes(16).toString('base64url');
  }

  /**
   * Staff: get the queue's active join token, creating one if missing. Scoped
   * to the caller's business so staff can't mint tokens for other businesses.
   */
  async getOrCreateForQueue(
    queueId: string,
    businessId: string,
  ): Promise<{ token: string; queueId: string }> {
    const queue = await this.prisma.queue.findUnique({
      where: { id: queueId },
      select: { id: true, businessId: true },
    });
    if (!queue || queue.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }

    const existing = await this.prisma.queueJoinToken.findUnique({
      where: { queueId },
    });
    if (existing && existing.active) {
      return { token: existing.token, queueId };
    }

    const token = this.generateToken();
    const row = await this.prisma.queueJoinToken.upsert({
      where: { queueId },
      update: { token, active: true },
      create: { token, queueId },
    });
    return { token: row.token, queueId };
  }

  /**
   * Staff: rotate the queue's token (invalidates previously printed QR codes).
   */
  async rotateForQueue(
    queueId: string,
    businessId: string,
  ): Promise<{ token: string; queueId: string }> {
    const queue = await this.prisma.queue.findUnique({
      where: { id: queueId },
      select: { id: true, businessId: true },
    });
    if (!queue || queue.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }
    const token = this.generateToken();
    const row = await this.prisma.queueJoinToken.upsert({
      where: { queueId },
      update: { token, active: true },
      create: { token, queueId },
    });
    return { token: row.token, queueId };
  }

  /**
   * Public: resolve a token to the queue + business info needed to render the
   * join landing page. No customer data is exposed.
   */
  async resolvePublic(token: string): Promise<PublicQueueInfo> {
    const row = await this.prisma.queueJoinToken.findUnique({
      where: { token },
      select: {
        token: true,
        active: true,
        queue: {
          select: {
            id: true,
            name: true,
            active: true,
            serviceId: true,
            service: { select: { name: true } },
            business: {
              select: {
                id: true,
                name: true,
                imageUrl: true,
                manuallyClosed: true,
                hours: {
                  select: {
                    dayOfWeek: true,
                    openMinute: true,
                    closeMinute: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!row || !row.active || !row.queue.active) {
      throw new NotFoundException('This queue code is no longer valid.');
    }

    const q = row.queue;
    const waiting = await this.prisma.ticket.count({
      where: { queueId: q.id, status: TicketStatus.WAITING },
    });

    return {
      token: row.token,
      queueId: q.id,
      queueName: q.name,
      businessId: q.business.id,
      businessName: q.business.name,
      businessImageUrl: q.business.imageUrl,
      serviceId: q.serviceId,
      serviceName: q.service?.name ?? null,
      status: computeOpenStatus(q.business.manuallyClosed, q.business.hours),
      waiting,
    };
  }

  /** Resolve a token to its queue id (used by the public join action). */
  async queueIdForToken(token: string): Promise<string> {
    const row = await this.prisma.queueJoinToken.findUnique({
      where: { token },
      select: { active: true, queue: { select: { id: true, active: true } } },
    });
    if (!row || !row.active || !row.queue.active) {
      throw new NotFoundException('This queue code is no longer valid.');
    }
    return row.queue.id;
  }
}
