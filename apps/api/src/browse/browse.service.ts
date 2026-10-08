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
      // Discoverable only when manually verified AND the owner has verified
      // their email.
      where: {
        verified: true,
        staff: { some: { role: 'OWNER', emailVerified: true } },
      },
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

  // ----- Favorites (customer) ----------------------------------------------

  private static readonly businessCardSelect = {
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
      orderBy: { name: 'asc' as const },
    },
    queues: {
      where: { active: true },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' as const },
    },
    resources: {
      where: { active: true },
      select: { id: true, name: true, slotMinutes: true },
      orderBy: { name: 'asc' as const },
    },
  };

  // IDs only — the app uses this to render filled/empty hearts cheaply.
  async listFavoriteIds(customerId: string): Promise<string[]> {
    const rows = await this.prisma.favorite.findMany({
      where: { customerId },
      select: { businessId: true },
    });
    return rows.map((r) => r.businessId);
  }

  // Full business cards for the Favorites view.
  async listFavorites(customerId: string) {
    const rows = await this.prisma.favorite.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      select: { business: { select: BrowseService.businessCardSelect } },
    });
    return rows.map((r) => r.business);
  }

  async addFavorite(customerId: string, businessId: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    await this.prisma.favorite.upsert({
      where: { customerId_businessId: { customerId, businessId } },
      create: { customerId, businessId },
      update: {},
    });
    return { favorited: true };
  }

  async removeFavorite(customerId: string, businessId: string) {
    await this.prisma.favorite.deleteMany({
      where: { customerId, businessId },
    });
    return { favorited: false };
  }
}
