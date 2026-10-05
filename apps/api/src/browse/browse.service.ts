import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Customer-facing discovery of businesses and what they offer.
 * Read-only; any authenticated account may browse.
 */
@Injectable()
export class BrowseService {
  constructor(private readonly prisma: PrismaService) {}

  listBusinesses() {
    return this.prisma.business.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        description: true,
        address: true,
        category: true,
        rating: true,
        imageUrl: true,
        services: {
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
        queues: {
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
        resources: {
          where: { active: true },
          select: { id: true, name: true, slotMinutes: true },
          orderBy: { name: 'asc' },
        },
      },
    });
  }

  async getBusiness(id: string) {
    const business = await this.prisma.business.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        address: true,
        category: true,
        rating: true,
        imageUrl: true,
        services: {
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
        queues: {
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        },
        resources: {
          where: { active: true },
          select: { id: true, name: true, slotMinutes: true },
          orderBy: { name: 'asc' },
        },
      },
    });
    if (!business) throw new NotFoundException('Business not found');
    return business;
  }
}
