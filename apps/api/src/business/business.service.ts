import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivityService } from '../activity/activity.service.js';
import { toManilaWallClock } from '../common/time.js';
import type { UpdateBusinessDto } from './dto/business.dto.js';

@Injectable()
export class BusinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async getProfile(businessId: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        name: true,
        description: true,
        address: true,
        phone: true,
        logoUrl: true,
        imageUrl: true,
        manuallyClosed: true,
        hours: {
          select: { dayOfWeek: true, openMinute: true, closeMinute: true },
          orderBy: { dayOfWeek: 'asc' },
        },
      },
    });
    if (!business) throw new NotFoundException('Business not found');
    return business;
  }

  // Replace the business's whole weekly operating-hours schedule.
  async updateHours(
    businessId: string,
    hours: { dayOfWeek: number; openMinute: number; closeMinute: number }[],
  ) {
    // Keep one row per day, drop invalid ranges.
    const byDay = new Map<
      number,
      { dayOfWeek: number; openMinute: number; closeMinute: number }
    >();
    for (const h of hours) {
      if (h.closeMinute > h.openMinute) byDay.set(h.dayOfWeek, h);
    }
    const rows = [...byDay.values()];
    const branchId = await this.prisma.resolveBranchId(businessId);
    await this.prisma.$transaction([
      this.prisma.businessHours.deleteMany({ where: { branchId } }),
      this.prisma.businessHours.createMany({
        data: rows.map((h) => ({ ...h, businessId, branchId })),
      }),
    ]);
    void this.activity.record(
      businessId,
      'BUSINESS_HOURS_UPDATED',
      rows.length > 0
        ? `Operating hours updated (${rows.length} open day${rows.length === 1 ? '' : 's'})`
        : 'Operating hours cleared',
      'Owner',
    );
    return this.getProfile(businessId);
  }

  async updateProfile(businessId: string, dto: UpdateBusinessDto) {
    const updated = await this.prisma.business.update({
      where: { id: businessId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        // The logo URL doubles as the customer-facing thumbnail: whenever the
        // owner updates it, mirror it into imageUrl so the discovery feed and
        // business detail hero update too.
        ...(dto.logoUrl !== undefined
          ? { logoUrl: dto.logoUrl, imageUrl: dto.logoUrl || null }
          : {}),
      },
      select: {
        id: true,
        name: true,
        description: true,
        address: true,
        phone: true,
        logoUrl: true,
        imageUrl: true,
      },
    });
    const fields = (
      ['name', 'description', 'address', 'phone', 'logoUrl'] as const
    ).filter((f) => dto[f] !== undefined);
    void this.activity.record(
      businessId,
      'BUSINESS_PROFILE_UPDATED',
      fields.length > 0
        ? `Business profile updated (${fields.join(', ')})`
        : 'Business profile updated',
      'Owner',
    );
    return updated;
  }

  // ---- Open / closed status ------------------------------------------------

  /**
   * Current operating status, driven by the branch's weekly hours plus the
   * owner's manual-close switch:
   *   'open'        — within today's open window
   *   'after_hours' — open today, but outside the current time window
   *   'closed'      — manually closed, or no hours set for today
   * Hours are stored in Philippine local time (UTC+8), so "now" is converted
   * to Manila wall-clock before comparing.
   */
  async getStatus(
    businessId: string,
  ): Promise<{ name: string; status: 'open' | 'after_hours' | 'closed' }> {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: {
        name: true,
        manuallyClosed: true,
        hours: {
          select: { dayOfWeek: true, openMinute: true, closeMinute: true },
        },
      },
    });
    if (!business) throw new NotFoundException('Business not found');

    if (business.manuallyClosed) {
      return { name: business.name, status: 'closed' };
    }

    const { dayOfWeek: dow, minuteOfDay: minutes } = toManilaWallClock(
      new Date(),
    );
    const today = business.hours.find((h) => h.dayOfWeek === dow);

    if (!today) {
      // No hours configured for today → treated as closed.
      return { name: business.name, status: 'closed' };
    }
    const open = minutes >= today.openMinute && minutes < today.closeMinute;
    return {
      name: business.name,
      status: open ? 'open' : 'after_hours',
    };
  }

  /**
   * Throw if the business is not currently open (manually closed, no hours
   * configured for today, or outside today's open window). Shared guard used
   * by the customer join-queue and create-reservation paths so customers
   * cannot transact while the business is closed.
   */
  async assertOpen(businessId: string): Promise<void> {
    const { status } = await this.getStatus(businessId);
    if (status !== 'open') {
      throw new BadRequestException(
        status === 'after_hours'
          ? 'This business is currently closed (outside opening hours).'
          : 'This business is currently closed.',
      );
    }
  }

  async setManuallyClosed(businessId: string, manuallyClosed: boolean) {
    await this.prisma.business.update({
      where: { id: businessId },
      data: { manuallyClosed },
    });
    void this.activity.record(
      businessId,
      manuallyClosed ? 'BUSINESS_CLOSED' : 'BUSINESS_REOPENED',
      manuallyClosed
        ? 'Business was temporarily closed'
        : 'Business was reopened',
      'Owner',
    );
    return this.getProfile(businessId);
  }

  // ---- Admin: manual verification -----------------------------------------

  // List businesses pending manual verification (not yet verified), with
  // whether the owner has verified their email (part 1 of the gate).
  async listPendingVerification() {
    return this.prisma.business.findMany({
      where: { verified: false },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        category: true,
        createdAt: true,
        staff: {
          where: { role: 'OWNER' },
          select: { email: true, name: true, emailVerified: true },
          take: 1,
        },
      },
    });
  }

  async setVerified(businessId: string, verified: boolean) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    const updated = await this.prisma.business.update({
      where: { id: businessId },
      data: { verified },
      select: { id: true, name: true, verified: true },
    });
    void this.activity.record(
      businessId,
      verified ? 'BUSINESS_VERIFIED' : 'BUSINESS_UNVERIFIED',
      verified
        ? 'Business was verified and is now discoverable'
        : 'Business verification was revoked',
      'Admin',
    );
    return updated;
  }
}
