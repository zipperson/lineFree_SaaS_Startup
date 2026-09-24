import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AnalyticsService } from './analytics.service.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isStaff } from '../auth/auth.types.js';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@StaffOnly()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('live')
  live(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return null;
    return this.analytics.getLiveCounts(user.businessId);
  }

  @Get('served-per-day')
  servedPerDay(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return [];
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getServedPerDay(user.businessId, clamped);
  }

  @Get('peak-hours')
  peakHours(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return [];
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getPeakHours(user.businessId, clamped);
  }

  @Get('summary')
  summary(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return null;
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getSummary(user.businessId, clamped);
  }
}
