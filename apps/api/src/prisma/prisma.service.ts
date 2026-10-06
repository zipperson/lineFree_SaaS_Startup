import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Wraps the Prisma 7 (Rust-free) client with the PostgreSQL driver adapter.
 * Prisma 7 requires an explicit driver adapter for SQL providers.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
    }
    const adapter = new PrismaPg({ connectionString });
    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to database');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Resolve the branch an operation should attach to.
   *
   * During the multi-branch rollout most call sites still work at the
   * business level; until branch-aware routing lands everywhere, operations
   * default to the business's primary branch. If a specific branchId is
   * provided it is validated to belong to the business.
   */
  async resolveBranchId(businessId: string, branchId?: string): Promise<string> {
    if (branchId) {
      const branch = await this.branch.findFirst({
        where: { id: branchId, businessId },
        select: { id: true },
      });
      if (branch) return branch.id;
    }
    const primary = await this.branch.findFirst({
      where: { businessId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    if (!primary) {
      throw new Error(`Business ${businessId} has no branch`);
    }
    return primary.id;
  }
}
