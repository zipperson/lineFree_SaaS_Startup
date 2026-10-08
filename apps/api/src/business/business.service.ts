import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivityService } from '../activity/activity.service.js';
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
}
