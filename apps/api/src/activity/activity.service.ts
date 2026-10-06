import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** Categories used to group/filter activity-log entries in the dashboard. */
export const ACTIVITY_CATEGORIES = [
  'Reservations',
  'Queues',
  'Catalog',
  'Complaints',
  'Business',
  'Other',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

/**
 * Maps an action code (e.g. RESERVATION_ACCEPTED) to a display category.
 * Derived rather than stored so existing rows categorize correctly too.
 */
export function categoryForAction(action: string): ActivityCategory {
  if (action.startsWith('RESERVATION_')) return 'Reservations';
  if (action.startsWith('WALK_IN_') || action.startsWith('TICKET_'))
    return 'Queues';
  if (action.startsWith('SERVICE_') || action.startsWith('RESOURCE_'))
    return 'Catalog';
  if (action.startsWith('COMPLAINT_')) return 'Complaints';
  if (action.startsWith('BUSINESS_')) return 'Business';
  return 'Other';
}

export interface ActivityLogEntry {
  id: string;
  action: string;
  message: string;
  actor: string | null;
  createdAt: Date;
  category: ActivityCategory;
}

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

  /**
   * Recent activity, newest first. Optionally filtered to a single category.
   * Category is computed from the action code, so filtering happens in memory
   * over the fetched window (plenty for the dashboard's 100-500 row views).
   */
  async list(
    businessId: string,
    limit = 100,
    category?: string,
  ): Promise<ActivityLogEntry[]> {
    const take = Math.min(Math.max(limit, 1), 500);
    const wanted = category?.trim();
    // When filtering, scan a wider window so the page still fills up.
    const rows = await this.prisma.activityLog.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: wanted ? 500 : take,
    });

    const mapped: ActivityLogEntry[] = rows.map((r) => ({
      id: r.id,
      action: r.action,
      message: r.message,
      actor: r.actor,
      createdAt: r.createdAt,
      category: categoryForAction(r.action),
    }));

    const filtered =
      wanted && wanted.toLowerCase() !== 'all'
        ? mapped.filter(
            (e) => e.category.toLowerCase() === wanted.toLowerCase(),
          )
        : mapped;

    return filtered.slice(0, take);
  }
}
