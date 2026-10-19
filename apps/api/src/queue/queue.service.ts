import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service.js';
import { TicketStatus } from '../generated/prisma/enums.js';
import { QUEUE_UPDATED, type QueueUpdatedEvent } from '../realtime/queue-events.js';
import { NotificationService } from '../notification/notification.service.js';
import { ActivityService } from '../activity/activity.service.js';
import { BusinessService } from '../business/business.service.js';

// Prisma transaction client type (subset we use). Kept loose to avoid depending
// on the generated namespace shape across Prisma versions.
type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

// --- No-show cooldown (anti-abuse) -----------------------------------------
// A customer who racks up repeated no-shows at a business is temporarily
// blocked from rejoining ANY of that business's queues. This protects slots
// without touching who can sign up. Tunable via env; set the count to 0 to
// disable entirely.
//   NO_SHOW_COOLDOWN_COUNT   no-shows within the window that trigger a block
//   NO_SHOW_COOLDOWN_HOURS   look-back window AND the block duration, in hours
function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
const NO_SHOW_COOLDOWN_COUNT = envInt('NO_SHOW_COOLDOWN_COUNT', 3);
const NO_SHOW_COOLDOWN_HOURS = envInt('NO_SHOW_COOLDOWN_HOURS', 24);

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly notifications: NotificationService,
    private readonly activity: ActivityService,
    private readonly business: BusinessService,
  ) {}

  private emitQueueUpdated(queueId: string, ticketId?: string): void {
    const payload: QueueUpdatedEvent = { queueId, ticketId };
    this.events.emit(QUEUE_UPDATED, payload);
  }

  /**
   * After the line advances, push "you're next" to whoever is now at position 1.
   * Fire-and-forget: never let a push failure break the caller.
   */
  private async notifyNextInLine(queueId: string): Promise<void> {
    const next = await this.prisma.ticket.findFirst({
      where: { queueId, status: TicketStatus.WAITING, position: 1 },
      select: { customerId: true, queue: { select: { name: true } } },
    });
    if (next) {
      void this.notifications.notifyYoureNext(
        next.customerId,
        next.queue.name,
      );
    }
  }

  // --- Staff: list queues for their business --------------------------------
  async listQueuesForBusiness(businessId: string) {
    return this.prisma.queue.findMany({
      where: { businessId },
      orderBy: { createdAt: 'asc' },
      include: {
        service: { select: { id: true, name: true } },
        _count: {
          select: {
            tickets: { where: { status: TicketStatus.WAITING } },
          },
        },
      },
    });
  }

  // --- Staff: full live view of a queue (waiting + called/serving) ----------
  async getQueueDetail(queueId: string, businessId: string) {
    const queue = await this.prisma.queue.findUnique({
      where: { id: queueId },
      include: { service: { select: { id: true, name: true } } },
    });
    if (!queue || queue.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }

    const tickets = await this.prisma.ticket.findMany({
      where: {
        queueId,
        status: {
          in: [
            TicketStatus.WAITING,
            TicketStatus.CALLED,
            TicketStatus.SERVING,
          ],
        },
      },
      orderBy: [{ status: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        service: { select: { id: true, name: true } },
      },
    });

    return { queue, tickets };
  }

  // --- Staff: create a queue (plan-capped) ----------------------------------
  async createQueue(
    businessId: string,
    input: { name: string; serviceId?: string },
  ) {
    // Plan cap: limit active queues to the business's tier.
    const limits = await this.business.getLimits(businessId);
    const activeCount = await this.prisma.queue.count({
      where: { businessId, active: true },
    });
    if (activeCount >= limits.maxQueues) {
      throw new ForbiddenException(
        `Your plan allows up to ${limits.maxQueues} queue${
          limits.maxQueues === 1 ? '' : 's'
        }. Upgrade to add more.`,
      );
    }

    const name = input.name.trim();
    if (!name) throw new BadRequestException('Queue name is required');

    const branchId = await this.prisma.resolveBranchId(businessId);

    // Validate an optional service belongs to this business.
    if (input.serviceId) {
      const svc = await this.prisma.service.findUnique({
        where: { id: input.serviceId },
        select: { businessId: true },
      });
      if (!svc || svc.businessId !== businessId) {
        throw new BadRequestException('Invalid service for this business');
      }
    }

    const queue = await this.prisma.queue.create({
      data: {
        name,
        businessId,
        branchId,
        serviceId: input.serviceId ?? null,
        active: true,
      },
      include: { service: { select: { id: true, name: true } } },
    });
    void this.activity.record(
      businessId,
      'QUEUE_CREATED',
      `Queue "${queue.name}" created`,
      'Staff',
    );
    return queue;
  }

  // --- Staff: rename / set service / pause-resume a queue -------------------
  async updateQueue(
    businessId: string,
    queueId: string,
    input: { name?: string; serviceId?: string; active?: boolean },
  ) {
    const existing = await this.prisma.queue.findUnique({
      where: { id: queueId },
      select: { businessId: true },
    });
    if (!existing || existing.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }
    if (input.serviceId) {
      const svc = await this.prisma.service.findUnique({
        where: { id: input.serviceId },
        select: { businessId: true },
      });
      if (!svc || svc.businessId !== businessId) {
        throw new BadRequestException('Invalid service for this business');
      }
    }
    const updated = await this.prisma.queue.update({
      where: { id: queueId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.serviceId !== undefined
          ? { serviceId: input.serviceId || null }
          : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
      include: { service: { select: { id: true, name: true } } },
    });
    void this.activity.record(
      businessId,
      'QUEUE_UPDATED',
      `Queue "${updated.name}" updated`,
      'Staff',
    );
    return updated;
  }

  // --- Staff: delete a queue (refuses if it still has active tickets) -------
  async deleteQueue(businessId: string, queueId: string) {
    const existing = await this.prisma.queue.findUnique({
      where: { id: queueId },
      select: { businessId: true, name: true },
    });
    if (!existing || existing.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }
    const active = await this.prisma.ticket.count({
      where: {
        queueId,
        status: {
          in: [
            TicketStatus.WAITING,
            TicketStatus.CALLED,
            TicketStatus.SERVING,
          ],
        },
      },
    });
    if (active > 0) {
      throw new BadRequestException(
        'This queue still has active customers. Clear the line before deleting it.',
      );
    }
    await this.prisma.queue.delete({ where: { id: queueId } });
    void this.activity.record(
      businessId,
      'QUEUE_DELETED',
      `Queue "${existing.name}" deleted`,
      'Staff',
    );
    return { deleted: true };
  }

  // --- Staff: full ticket history for the business (any status) -------------
  // Powers the manager "all queues incl. completed" view. Optionally filtered
  // to one queue.
  async listTicketHistoryForBusiness(
    businessId: string,
    opts: { queueId?: string; limit?: number } = {},
  ) {
    return this.prisma.ticket.findMany({
      where: {
        businessId,
        ...(opts.queueId ? { queueId: opts.queueId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(opts.limit ?? 200, 500),
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        service: { select: { id: true, name: true } },
        queue: { select: { id: true, name: true } },
      },
    });
  }

  // --- Staff: a single ticket's full detail (for the detail view) -----------
  async getTicketDetail(ticketId: string, businessId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        service: { select: { id: true, name: true } },
        queue: { select: { id: true, name: true } },
      },
    });
    if (!ticket || ticket.businessId !== businessId) {
      throw new NotFoundException('Ticket not found');
    }
    // How many still-waiting tickets are ahead of this one. The detail page
    // uses this to gate the "Call" action: a ticket can only be called once
    // it's at the front of its queue.
    const aheadCount =
      ticket.status === TicketStatus.WAITING
        ? await this.prisma.ticket.count({
            where: {
              queueId: ticket.queueId,
              status: TicketStatus.WAITING,
              position: { gt: 0, lt: ticket.position },
            },
          })
        : 0;
    const reliability = await this.customerReliability(ticket.customerId);
    return { ...ticket, aheadCount, reliability };
  }

  /**
   * A customer's reliability from their resolved-ticket history: the share of
   * completed vs no-show visits, as a 0–100 score plus a label. Helps staff
   * gauge whether someone is likely to show. "new" when there's no history.
   */
  async customerReliability(customerId: string): Promise<{
    score: number | null;
    label: 'new' | 'excellent' | 'good' | 'fair' | 'poor';
    completed: number;
    noShows: number;
  }> {
    const [completed, noShows] = await Promise.all([
      this.prisma.ticket.count({
        where: { customerId, status: TicketStatus.DONE },
      }),
      this.prisma.ticket.count({
        where: { customerId, status: TicketStatus.NO_SHOW },
      }),
    ]);
    const total = completed + noShows;
    if (total === 0) {
      return { score: null, label: 'new', completed, noShows };
    }
    const score = Math.round((completed / total) * 100);
    const label =
      score >= 95
        ? 'excellent'
        : score >= 80
          ? 'good'
          : score >= 60
            ? 'fair'
            : 'poor';
    return { score, label, completed, noShows };
  }

  // --- Staff: set/replace a ticket's internal notes -------------------------
  async updateTicketNotes(
    ticketId: string,
    businessId: string,
    notes: string,
  ) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { businessId: true },
    });
    if (!ticket || ticket.businessId !== businessId) {
      throw new NotFoundException('Ticket not found');
    }
    return this.prisma.ticket.update({
      where: { id: ticketId },
      data: { notes: notes.trim() ? notes : null },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        service: { select: { id: true, name: true } },
        queue: { select: { id: true, name: true } },
      },
    });
  }

  // --- Staff: call ONE specific waiting ticket ------------------------------
  // Unlike callNext (which calls whoever is first), this calls the given
  // ticket, but only if it is actually at the front — i.e. no other WAITING
  // ticket is ahead of it. This keeps the single-ticket page from reaching
  // past earlier customers.
  async callTicket(ticketId: string, businessId: string) {
    const called = await this.prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket || ticket.businessId !== businessId) {
        throw new NotFoundException('Ticket not found');
      }
      if (ticket.status !== TicketStatus.WAITING) {
        throw new BadRequestException('Only a waiting ticket can be called');
      }
      const ahead = await tx.ticket.count({
        where: {
          queueId: ticket.queueId,
          status: TicketStatus.WAITING,
          position: { gt: 0, lt: ticket.position },
        },
      });
      if (ahead > 0) {
        throw new BadRequestException(
          'There is still a ticket ahead of this one',
        );
      }
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: {
          status: TicketStatus.CALLED,
          position: 0,
          calledAt: new Date(),
        },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          queue: { select: { id: true, name: true } },
        },
      });
      await this.recomputePositions(tx, ticket.queueId);
      return updated;
    });
    this.emitQueueUpdated(called.queueId, called.id);
    void this.notifications.notifyYourTurn(called.customerId, called.queue.name);
    void this.notifyNextInLine(called.queueId);
    return called;
  }

  // --- Customer: join a queue ------------------------------------------------
  async joinQueue(queueId: string, customerId: string, serviceId?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const queue = await tx.queue.findUnique({ where: { id: queueId } });
      if (!queue || !queue.active) {
        throw new NotFoundException('Queue not found or inactive');
      }

      // Customers can only join while the business is open (not manually
      // closed and within today's operating hours).
      await this.business.assertOpen(queue.businessId);

      // No-show cooldown: if this customer has hit the no-show threshold at
      // THIS business within the look-back window, block rejoining any of its
      // queues until the oldest offending no-show ages out. (doneAt is the
      // no-show timestamp; there's no dedicated noShowAt column.)
      if (NO_SHOW_COOLDOWN_COUNT > 0) {
        const windowMs = NO_SHOW_COOLDOWN_HOURS * 60 * 60 * 1000;
        const since = new Date(Date.now() - windowMs);
        const recentNoShows = await tx.ticket.findMany({
          where: {
            customerId,
            businessId: queue.businessId,
            status: TicketStatus.NO_SHOW,
            doneAt: { gte: since },
          },
          orderBy: { doneAt: 'asc' },
          select: { doneAt: true },
        });
        if (recentNoShows.length >= NO_SHOW_COOLDOWN_COUNT) {
          // Block lifts when the OLDEST offending no-show leaves the window.
          const oldest = recentNoShows[0].doneAt ?? since;
          const unblockAt = new Date(oldest.getTime() + windowMs);
          const minsLeft = Math.max(
            1,
            Math.ceil((unblockAt.getTime() - Date.now()) / 60000),
          );
          const wait =
            minsLeft >= 60
              ? `${Math.ceil(minsLeft / 60)} hour(s)`
              : `${minsLeft} minute(s)`;
          throw new BadRequestException(
            `Too many missed turns at this business. You can join again in about ${wait}.`,
          );
        }
      }

      // If a service was chosen, ensure it belongs to the same business.
      if (serviceId) {
        const service = await tx.service.findUnique({
          where: { id: serviceId },
          select: { businessId: true },
        });
        if (!service || service.businessId !== queue.businessId) {
          throw new BadRequestException('Invalid service for this business');
        }
      }

      // Prevent a customer holding two active tickets in the same queue.
      const existing = await tx.ticket.findFirst({
        where: {
          queueId,
          customerId,
          status: {
            in: [
              TicketStatus.WAITING,
              TicketStatus.CALLED,
              TicketStatus.SERVING,
            ],
          },
        },
      });
      if (existing) {
        throw new BadRequestException(
          'You already have an active ticket in this queue',
        );
      }

      // Next human-facing number for this queue (monotonic across all tickets).
      const last = await tx.ticket.findFirst({
        where: { queueId },
        orderBy: { number: 'desc' },
        select: { number: true },
      });
      const number = (last?.number ?? 0) + 1;

      // Position = current waiting count + 1.
      const waitingCount = await tx.ticket.count({
        where: { queueId, status: TicketStatus.WAITING },
      });

      // Plan cap: a queue can only hold so many WAITING customers at once on
      // the business's tier. When full, ask the customer to come back later.
      const limits = await this.business.getLimits(queue.businessId);
      if (waitingCount >= limits.maxPerQueue) {
        throw new BadRequestException(
          'This queue is full right now. Please try again shortly.',
        );
      }

      const ticket = await tx.ticket.create({
        data: {
          queueId,
          businessId: queue.businessId,
          branchId: queue.branchId,
          customerId,
          number,
          position: waitingCount + 1,
          status: TicketStatus.WAITING,
          serviceId: serviceId ?? queue.serviceId ?? null,
        },
      });

      return ticket;
    });
    // Emit after the transaction commits so subscribers see fresh state.
    this.emitQueueUpdated(queueId);
    return result;
  }

  // --- Customer: get own active tickets -------------------------------------
  async getMyTickets(customerId: string) {
    return this.prisma.ticket.findMany({
      where: {
        customerId,
        status: {
          in: [
            TicketStatus.WAITING,
            TicketStatus.CALLED,
            TicketStatus.SERVING,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        queue: { select: { id: true, name: true } },
        business: { select: { id: true, name: true } },
      },
    });
  }

  // --- Customer: cancel own ticket ------------------------------------------
  async cancelTicket(ticketId: string, customerId: string) {
    const { updated, queueId } = await this.prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }
      if (ticket.customerId !== customerId) {
        throw new ForbiddenException('This is not your ticket');
      }
      if (
        ticket.status === TicketStatus.DONE ||
        ticket.status === TicketStatus.CANCELLED
      ) {
        throw new BadRequestException('Ticket is already closed');
      }

      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: { position: 0, status: TicketStatus.CANCELLED },
      });

      await this.recomputePositions(tx, ticket.queueId);
      return { updated, queueId: ticket.queueId };
    });
    this.emitQueueUpdated(queueId, ticketId);
    void this.notifyNextInLine(queueId);
    return updated;
  }

  // --- Staff: call the next waiting ticket ----------------------------------
  async callNext(queueId: string, businessId: string) {
    const called = await this.prisma.$transaction(async (tx) => {
      const queue = await tx.queue.findUnique({ where: { id: queueId } });
      if (!queue || queue.businessId !== businessId) {
        throw new NotFoundException('Queue not found');
      }

      const next = await tx.ticket.findFirst({
        where: { queueId, status: TicketStatus.WAITING },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      });
      if (!next) {
        throw new BadRequestException('No one is waiting in this queue');
      }

      const called = await tx.ticket.update({
        where: { id: next.id },
        data: {
          status: TicketStatus.CALLED,
          position: 0,
          calledAt: new Date(),
        },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          queue: { select: { name: true } },
        },
      });

      await this.recomputePositions(tx, queueId);
      return called;
    });
    this.emitQueueUpdated(queueId, called.id);
    // Notify the called customer it's their turn, and whoever is now next.
    void this.notifications.notifyYourTurn(called.customerId, called.queue.name);
    void this.notifyNextInLine(queueId);
    return called;
  }

  // --- Staff: mark a called ticket as being served --------------------------
  async serveTicket(ticketId: string, businessId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket || ticket.businessId !== businessId) {
      throw new NotFoundException('Ticket not found');
    }
    if (ticket.status !== TicketStatus.CALLED) {
      throw new BadRequestException('Only a called ticket can be served');
    }
    const updated = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: { status: TicketStatus.SERVING, servedAt: new Date() },
    });
    this.emitQueueUpdated(ticket.queueId, ticketId);
    return updated;
  }

  // --- Staff: complete a ticket ---------------------------------------------
  async completeTicket(ticketId: string, businessId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket || ticket.businessId !== businessId) {
      throw new NotFoundException('Ticket not found');
    }
    if (
      ticket.status !== TicketStatus.CALLED &&
      ticket.status !== TicketStatus.SERVING
    ) {
      throw new BadRequestException(
        'Only a called or serving ticket can be completed',
      );
    }
    const updated = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: { status: TicketStatus.DONE, position: 0, doneAt: new Date() },
    });
    this.emitQueueUpdated(ticket.queueId, ticketId);
    return updated;
  }

  // --- Staff: mark a called/serving ticket as a no-show ---------------------
  async noShowTicket(ticketId: string, businessId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
    });
    if (!ticket || ticket.businessId !== businessId) {
      throw new NotFoundException('Ticket not found');
    }
    if (
      ticket.status !== TicketStatus.CALLED &&
      ticket.status !== TicketStatus.SERVING
    ) {
      throw new BadRequestException(
        'Only a called or serving ticket can be marked as no-show',
      );
    }
    const updated = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: { status: TicketStatus.NO_SHOW, position: 0, doneAt: new Date() },
    });
    this.emitQueueUpdated(ticket.queueId, ticketId);
    void this.notifyNextInLine(ticket.queueId);
    return updated;
  }

  // --- Staff: add a walk-in customer to a queue -----------------------------
  async addWalkIn(
    queueId: string,
    businessId: string,
    opts: { name?: string; phone?: string; serviceId?: string },
  ) {
    const queue = await this.prisma.queue.findUnique({
      where: { id: queueId },
    });
    if (!queue || queue.businessId !== businessId) {
      throw new NotFoundException('Queue not found');
    }

    // Resolve or create a customer. If a phone is given, reuse/create by phone;
    // otherwise create an anonymous walk-in customer with a synthetic phone.
    let customerId: string;
    if (opts.phone && opts.phone.trim()) {
      const phone = opts.phone.trim();
      const customer = await this.prisma.customer.upsert({
        where: { phone },
        update: opts.name ? { name: opts.name } : {},
        create: { phone, name: opts.name ?? null },
      });
      customerId = customer.id;
    } else {
      const synthetic = `walkin_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      const customer = await this.prisma.customer.create({
        data: { phone: synthetic, name: opts.name ?? 'Walk-in' },
      });
      customerId = customer.id;
    }

    // Reuse the join logic (creates WAITING ticket + emits update).
    const ticket = await this.joinQueue(queueId, customerId, opts.serviceId);
    void this.activity.record(
      businessId,
      'WALK_IN_ADDED',
      `Walk-in ${opts.name ?? 'customer'} added to ${queue.name}`,
      'Staff',
    );
    return ticket;
  }

  /**
   * Renumber all WAITING tickets in a queue by creation order, 1..N.
   * Called after any change that removes someone from the line.
   */
  private async recomputePositions(tx: Tx, queueId: string): Promise<void> {
    const waiting = await tx.ticket.findMany({
      where: { queueId, status: TicketStatus.WAITING },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    await Promise.all(
      waiting.map((t, idx) =>
        tx.ticket.update({
          where: { id: t.id },
          data: { position: idx + 1 },
        }),
      ),
    );
  }
}
