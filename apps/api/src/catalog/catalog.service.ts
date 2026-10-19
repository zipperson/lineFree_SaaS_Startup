import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivityService } from '../activity/activity.service.js';
import { BusinessService } from '../business/business.service.js';
import type {
  CreateResourceDto,
  CreateServiceDto,
  OpeningHoursDto,
  UpdateResourceDto,
  UpdateServiceDto,
} from './dto/catalog.dto.js';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly business: BusinessService,
  ) {}

  // ===== Services ==========================================================

  listServices(businessId: string) {
    return this.prisma.service.findMany({
      where: { businessId, active: true },
      orderBy: { name: 'asc' },
    });
  }

  async createService(businessId: string, dto: CreateServiceDto) {
    const branchId = await this.prisma.resolveBranchId(businessId);
    const name = dto.name.trim();
    const dupe = await this.prisma.service.findFirst({
      where: {
        branchId,
        active: true,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dupe) {
      throw new ConflictException(`A service named "${name}" already exists.`);
    }
    const created = await this.prisma.service.create({
      data: {
        businessId,
        branchId,
        name,
        description: dto.description ?? null,
        durationMinutes: dto.durationMinutes ?? 15,
        price: dto.price ?? 0,
      },
    });
    void this.activity.record(
      businessId,
      'SERVICE_CREATED',
      `Service "${created.name}" added`,
      'Staff',
    );
    return created;
  }

  async updateService(
    businessId: string,
    serviceId: string,
    dto: UpdateServiceDto,
  ) {
    await this.assertServiceOwned(businessId, serviceId);
    const updated = await this.prisma.service.update({
      where: { id: serviceId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.durationMinutes !== undefined
          ? { durationMinutes: dto.durationMinutes }
          : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
      },
    });
    void this.activity.record(
      businessId,
      'SERVICE_UPDATED',
      `Service "${updated.name}" updated`,
      'Staff',
    );
    return updated;
  }

  // Soft delete: keep the row (queues/history reference it) but hide it.
  async deleteService(businessId: string, serviceId: string) {
    await this.assertServiceOwned(businessId, serviceId);
    const removed = await this.prisma.service.update({
      where: { id: serviceId },
      data: { active: false },
    });
    void this.activity.record(
      businessId,
      'SERVICE_DELETED',
      `Service "${removed.name}" removed`,
      'Staff',
    );
    return removed;
  }

  private async assertServiceOwned(businessId: string, serviceId: string) {
    const svc = await this.prisma.service.findUnique({
      where: { id: serviceId },
      select: { businessId: true },
    });
    if (!svc) throw new NotFoundException('Service not found');
    if (svc.businessId !== businessId) {
      throw new ForbiddenException('Service is not for your business');
    }
  }

  // ===== Resources =========================================================

  listResources(businessId: string) {
    return this.prisma.resource.findMany({
      where: { businessId, active: true },
      orderBy: { name: 'asc' },
      include: { openingHours: { orderBy: { dayOfWeek: 'asc' } } },
    });
  }

  async createResource(businessId: string, dto: CreateResourceDto) {
    // Plan cap: limit active bookable resources to the business's tier.
    const limits = await this.business.getLimits(businessId);
    const activeCount = await this.prisma.resource.count({
      where: { businessId, active: true },
    });
    if (activeCount >= limits.maxReservations) {
      throw new ForbiddenException(
        `Your plan allows up to ${limits.maxReservations} bookable reservation${
          limits.maxReservations === 1 ? '' : 's'
        }. Upgrade to add more.`,
      );
    }

    const branchId = await this.prisma.resolveBranchId(businessId);
    const name = dto.name.trim();
    const dupe = await this.prisma.resource.findFirst({
      where: {
        branchId,
        active: true,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dupe) {
      throw new ConflictException(
        `A bookable resource named "${name}" already exists.`,
      );
    }
    const created = await this.prisma.resource.create({
      data: {
        businessId,
        branchId,
        name,
        description: dto.description ?? null,
        slotMinutes: dto.slotMinutes ?? 60,
        capacity: dto.capacity ?? 1,
        price: dto.price ?? 0,
        openingHours: dto.openingHours
          ? { create: this.normalizeHours(dto.openingHours) }
          : undefined,
      },
      include: { openingHours: { orderBy: { dayOfWeek: 'asc' } } },
    });
    void this.activity.record(
      businessId,
      'RESOURCE_CREATED',
      `Bookable resource "${created.name}" added`,
      'Staff',
    );
    return created;
  }

  async updateResource(
    businessId: string,
    resourceId: string,
    dto: UpdateResourceDto,
  ) {
    await this.assertResourceOwned(businessId, resourceId);

    // If openingHours provided, replace the whole weekly schedule atomically.
    if (dto.openingHours) {
      await this.prisma.$transaction([
        this.prisma.openingHours.deleteMany({ where: { resourceId } }),
        this.prisma.openingHours.createMany({
          data: this.normalizeHours(dto.openingHours).map((h) => ({
            ...h,
            resourceId,
          })),
        }),
      ]);
    }

    const updated = await this.prisma.resource.update({
      where: { id: resourceId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.slotMinutes !== undefined
          ? { slotMinutes: dto.slotMinutes }
          : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
      },
      include: { openingHours: { orderBy: { dayOfWeek: 'asc' } } },
    });
    void this.activity.record(
      businessId,
      'RESOURCE_UPDATED',
      `Bookable resource "${updated.name}" updated`,
      'Staff',
    );
    return updated;
  }

  // Soft delete: keep the row (reservation history references it) but hide it.
  async deleteResource(businessId: string, resourceId: string) {
    await this.assertResourceOwned(businessId, resourceId);
    const removed = await this.prisma.resource.update({
      where: { id: resourceId },
      data: { active: false },
    });
    void this.activity.record(
      businessId,
      'RESOURCE_DELETED',
      `Bookable resource "${removed.name}" removed`,
      'Staff',
    );
    return removed;
  }

  private async assertResourceOwned(businessId: string, resourceId: string) {
    const r = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      select: { businessId: true },
    });
    if (!r) throw new NotFoundException('Resource not found');
    if (r.businessId !== businessId) {
      throw new ForbiddenException('Resource is not for your business');
    }
  }

  // Keep at most one row per day, latest wins; drop invalid ranges.
  private normalizeHours(hours: OpeningHoursDto[]): OpeningHoursDto[] {
    const byDay = new Map<number, OpeningHoursDto>();
    for (const h of hours) {
      if (h.closeMinute > h.openMinute) byDay.set(h.dayOfWeek, h);
    }
    return [...byDay.values()];
  }
}
