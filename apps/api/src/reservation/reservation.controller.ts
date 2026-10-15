import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ReservationService } from './reservation.service.js';
import {
  AvailableSlotsQueryDto,
  CreateReservationDto,
  CreateStaffReservationDto,
} from './dto/reservation.dto.js';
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
export class ReservationController {
  constructor(private readonly reservations: ReservationService) {}

  // ----- Readable by any authenticated account -----------------------------

  // Staff: list own business resources. Also used by dashboard.
  @StaffOnly()
  @Get('resources')
  listResources(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.reservations.listResourcesForBusiness(user.businessId);
  }

  // Any account: resource detail (customers need this to book).
  @Get('resources/:id')
  getResource(@Param('id') id: string) {
    return this.reservations.getResource(id);
  }

  // Any account: available slots for a resource on a date.
  @Get('resources/:id/slots')
  slots(@Param('id') id: string, @Query() query: AvailableSlotsQueryDto) {
    return this.reservations.getAvailableSlots(id, query.date);
  }

  // ----- Customer -----------------------------------------------------------

  @CustomerOnly()
  @Post('reservations')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReservationDto) {
    if (!isCustomer(user)) return null;
    return this.reservations.createReservation(
      dto.resourceId,
      dto.startTime,
      user.sub,
      dto.notes,
    );
  }

  @CustomerOnly()
  @Get('my/reservations')
  myReservations(@CurrentUser() user: AuthUser) {
    if (!isCustomer(user)) return [];
    return this.reservations.getMyReservations(user.sub);
  }

  @CustomerOnly()
  @Post('reservations/:id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isCustomer(user)) return null;
    return this.reservations.cancelReservation(id, user.sub);
  }

  // ----- Staff --------------------------------------------------------------

  @StaffOnly()
  @Get('business/reservations')
  businessReservations(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.reservations.listReservationsForBusiness(user.businessId);
  }

  // Staff: full reservation history (any status). Manager view.
  @StaffOnly()
  @Get('business/reservation-history')
  reservationHistory(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.reservations.listReservationHistoryForBusiness(
      user.businessId,
    );
  }

  // Staff: a single reservation's detail (for the detail view).
  @StaffOnly()
  @Get('business/reservations/:id')
  reservationDetail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.reservations.getReservationDetail(id, user.businessId);
  }

  // Staff: accept a pending reservation (-> BOOKED, notifies customer).
  @StaffOnly()
  @Post('business/reservations/:id/accept')
  acceptReservation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.reservations.acceptReservation(id, user.businessId);
  }

  // Staff: deny a pending reservation (-> DENIED, notifies customer).
  @StaffOnly()
  @Post('business/reservations/:id/deny')
  denyReservation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.reservations.denyReservation(id, user.businessId);
  }

  // Staff: cancel a confirmed (or pending) reservation, freeing the slot.
  @StaffOnly()
  @Post('business/reservations/:id/cancel')
  cancelReservationAsStaff(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    if (!isStaff(user)) return null;
    return this.reservations.cancelReservationAsStaff(id, user.businessId);
  }

  // Staff: mark a confirmed reservation as completed.
  @StaffOnly()
  @Post('business/reservations/:id/complete')
  completeReservation(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    if (!isStaff(user)) return null;
    return this.reservations.completeReservation(id, user.businessId);
  }

  // Staff: create one or more reservations for a walk-in / phone customer.
  // Accepts a single `startTime` or multiple `startTimes` (multi-hour booking).
  @StaffOnly()
  @Post('business/reservations')
  createReservationAsStaff(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateStaffReservationDto,
  ) {
    if (!isStaff(user)) return null;
    const starts = dto.startTimes ?? (dto.startTime ? [dto.startTime] : []);
    return this.reservations.createStaffReservationsBatch(
      dto.resourceId,
      starts,
      user.businessId,
      dto.customerName,
      dto.force ?? false,
    );
  }
}
