import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append an entry to a business's activity log. Fire-and-forget friendly:
   * failures are logged but never thrown, so logging can't break an action.
   */
  async record(
    businessId: string,
    action: string,
    message: string,
    actor?: string | null,
  ): Promise<void> {
    try {
      await this.prisma.activityLog.create({
        data: { businessId, action, message, actor: actor ?? null },
      });
    } catch (e) {
      this.logger.warn(`Failed to record activity ${action}: ${String(e)}`);
    }
  }

  list(businessId: string, limit = 100) {
    return this.prisma.activityLog.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 500),
    });
  }
}
