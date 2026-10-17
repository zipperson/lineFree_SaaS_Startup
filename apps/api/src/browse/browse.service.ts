import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeOpenStatus } from '../common/time.js';

/**
 * Customer-facing discovery of businesses and what they offer.
 * Read-only; any authenticated account may browse.
 */
@Injectable()
export class BrowseService {
  constructor(private readonly prisma: PrismaService) {}

  // Shared card select. Includes the manual-close switch + weekly hours so we
  // can attach a computed open/closed `status` (and expose the schedule).
  private static readonly cardSelect = {
    id: true,
    slug: true,
    name: true,
    description: true,
    address: true,
    category: true,
    rating: true,
    imageUrl: true,
    manuallyClosed: true,
    hours: {
      select: { dayOfWeek: true, openMinute: true, closeMinute: true },
      orderBy: { dayOfWeek: 'asc' as const },
    },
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

  // Attach a computed open/closed status; keep `hours` + `manuallyClosed` so
  // the client can render the schedule.
  private static withStatus<
    T extends {
      manuallyClosed: boolean;
      hours: { dayOfWeek: number; openMinute: number; closeMinute: number }[];
    },
  >(b: T) {
    return { ...b, status: computeOpenStatus(b.manuallyClosed, b.hours) };
  }

  async listBusinesses() {
    const businesses = await this.prisma.business.findMany({
      // Discoverable only when manually verified AND the owner has verified
      // their email.
      where: {
        verified: true,
        staff: { some: { role: 'OWNER', emailVerified: true } },
      },
      orderBy: { name: 'asc' },
      select: BrowseService.cardSelect,
    });
    return businesses.map((b) => BrowseService.withStatus(b));
  }

  async getBusiness(id: string) {
    const business = await this.prisma.business.findUnique({
      where: { id },
      select: BrowseService.cardSelect,
    });
    if (!business) throw new NotFoundException('Business not found');
    return BrowseService.withStatus(business);
  }

  // Public: resolve a business by its frozen slug for the /b/[slug] landing
  // page. Returns the same card shape (incl. queues/resources/status) as
  // discovery, but is reachable by direct link regardless of `verified` — so
  // owners can share and test their link before admin verification. No
  // customer data is exposed.
  async getBusinessBySlug(slug: string) {
    const business = await this.prisma.business.findUnique({
      where: { slug },
      select: BrowseService.cardSelect,
    });
    if (!business) throw new NotFoundException('Business not found');
    return BrowseService.withStatus(business);
  }

  // ----- Favorites (customer) ----------------------------------------------

  // Favorites reuse the same card shape (incl. hours + status).
  private static readonly businessCardSelect = BrowseService.cardSelect;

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
    return rows.map((r) => BrowseService.withStatus(r.business));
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
