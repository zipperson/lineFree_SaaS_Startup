import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateResourceDto,
  CreateServiceDto,
  OpeningHoursDto,
  UpdateResourceDto,
  UpdateServiceDto,
} from './dto/catalog.dto.js';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  // ===== Services ==========================================================

  listServices(businessId: string) {
    return this.prisma.service.findMany({
      where: { businessId, active: true },
      orderBy: { name: 'asc' },
    });
  }

  createService(businessId: string, dto: CreateServiceDto) {
    return this.prisma.service.create({
      data: {
        businessId,
        name: dto.name,
        description: dto.description ?? null,
        durationMinutes: dto.durationMinutes ?? 15,
        price: dto.price ?? 0,
      },
    });
  }

  async updateService(
    businessId: string,
    serviceId: string,
    dto: UpdateServiceDto,
  ) {
    await this.assertServiceOwned(businessId, serviceId);
    return this.prisma.service.update({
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
  }

  // Soft delete: keep the row (queues/history reference it) but hide it.
  async deleteService(businessId: string, serviceId: string) {
    await this.assertServiceOwned(businessId, serviceId);
    return this.prisma.service.update({
      where: { id: serviceId },
      data: { active: false },
    });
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

  createResource(businessId: string, dto: CreateResourceDto) {
    return this.prisma.resource.create({
      data: {
        businessId,
        name: dto.name,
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

    return this.prisma.resource.update({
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
  }

  // Soft delete: keep the row (reservation history references it) but hide it.
  async deleteResource(businessId: string, resourceId: string) {
    await this.assertResourceOwned(businessId, resourceId);
    return this.prisma.resource.update({
      where: { id: resourceId },
      data: { active: false },
    });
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
