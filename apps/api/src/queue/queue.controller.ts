import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { QueueService } from './queue.service.js';
import {
  AddWalkInDto,
  CreateQueueDto,
  JoinQueueDto,
  UpdateQueueDto,
  UpdateTicketNotesDto,
} from './dto/queue.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import {
  CustomerOnly,
  StaffOnly,
} from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer, isStaff } from '../auth/auth.types.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  // ----- Staff endpoints (business-scoped) ---------------------------------

  @StaffOnly()
  @Get('queues')
  listQueues(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.queue.listQueuesForBusiness(user.businessId);
  }

  // Staff: full ticket history across all queues (any status). Manager view.
  @StaffOnly()
  @Get('business/queue-history')
  queueHistory(
    @CurrentUser() user: AuthUser,
    @Query('queueId') queueId?: string,
  ) {
    if (!isStaff(user)) return [];
    return this.queue.listTicketHistoryForBusiness(user.businessId, {
      queueId,
    });
  }

  @StaffOnly()
  @Get('queues/:id')
  queueDetail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.getQueueDetail(id, user.businessId);
  }

  // Staff: create a queue (subject to the plan's maxQueues cap).
  @StaffOnly()
  @Post('queues')
  createQueue(@CurrentUser() user: AuthUser, @Body() dto: CreateQueueDto) {
    if (!isStaff(user)) return null;
    return this.queue.createQueue(user.businessId, {
      name: dto.name,
      serviceId: dto.serviceId,
    });
  }

  // Staff: rename / set service / pause-resume a queue.
  @StaffOnly()
  @Patch('queues/:id')
  updateQueue(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateQueueDto,
  ) {
    if (!isStaff(user)) return null;
    return this.queue.updateQueue(user.businessId, id, dto);
  }

  // Staff: delete a queue (refuses while it has active customers).
  @StaffOnly()
  @Delete('queues/:id')
  deleteQueue(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.deleteQueue(user.businessId, id);
  }

  // Staff: a single ticket's detail (for the ticket detail view).
  @StaffOnly()
  @Get('tickets/:id')
  ticketDetail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.getTicketDetail(id, user.businessId);
  }

  // Staff: call this specific ticket (only if it's at the front).
  @StaffOnly()
  @Post('tickets/:id/call')
  callTicket(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.callTicket(id, user.businessId);
  }

  // Staff: save internal notes on a ticket.
  @StaffOnly()
  @Patch('tickets/:id/notes')
  updateTicketNotes(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTicketNotesDto,
  ) {
    if (!isStaff(user)) return null;
    return this.queue.updateTicketNotes(id, user.businessId, dto.notes ?? '');
  }

  @StaffOnly()
  @Post('queues/:id/call-next')
  callNext(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.callNext(id, user.businessId);
  }

  @StaffOnly()
  @Post('tickets/:id/serve')
  serve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.serveTicket(id, user.businessId);
  }

  @StaffOnly()
  @Post('tickets/:id/complete')
  complete(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.completeTicket(id, user.businessId);
  }

  @StaffOnly()
  @Post('tickets/:id/no-show')
  noShow(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.queue.noShowTicket(id, user.businessId);
  }

  @StaffOnly()
  @Post('queues/:id/add-walk-in')
  addWalkIn(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AddWalkInDto,
  ) {
    if (!isStaff(user)) return null;
    return this.queue.addWalkIn(id, user.businessId, {
      name: dto.name,
      phone: dto.phone,
      serviceId: dto.serviceId,
    });
  }

  // ----- Customer endpoints ------------------------------------------------

  @CustomerOnly()
  @Post('queue/join')
  join(@CurrentUser() user: AuthUser, @Body() dto: JoinQueueDto) {
    if (!isCustomer(user)) return null;
    return this.queue.joinQueue(dto.queueId, user.sub, dto.serviceId);
  }

  @CustomerOnly()
  @Get('my/tickets')
  myTickets(@CurrentUser() user: AuthUser) {
    if (!isCustomer(user)) return [];
    return this.queue.getMyTickets(user.sub);
  }

  @CustomerOnly()
  @Post('tickets/:id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isCustomer(user)) return null;
    return this.queue.cancelTicket(id, user.sub);
  }
}
