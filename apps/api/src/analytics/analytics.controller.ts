import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AnalyticsService } from './analytics.service.js';
import { ForecastService } from './forecast.service.js';
import { InsightsService } from './insights.service.js';
import { BusinessService } from '../business/business.service.js';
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
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly forecast: ForecastService,
    private readonly insights: InsightsService,
    private readonly business: BusinessService,
  ) {}

  @Get('live')
  live(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return null;
    return this.analytics.getLiveCounts(user.businessId);
  }

  @Get('served-per-day')
  async servedPerDay(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return [];
    await this.business.assertFeature(user.businessId, 'statistics');
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getServedPerDay(user.businessId, clamped);
  }

  @Get('peak-hours')
  async peakHours(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return [];
    await this.business.assertFeature(user.businessId, 'statistics');
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getPeakHours(user.businessId, clamped);
  }

  @Get('summary')
  async summary(
    @CurrentUser() user: AuthUser,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    if (!isStaff(user)) return null;
    await this.business.assertFeature(user.businessId, 'statistics');
    const clamped = Math.min(Math.max(days, 1), 90);
    return this.analytics.getSummary(user.businessId, clamped);
  }

  // ML demand forecast for a PH-local day-of-week (default today), trained on
  // the business's own ticket history. Gated on the `forecast` feature.
  @Get('forecast')
  async forecastDemand(
    @CurrentUser() user: AuthUser,
    @Query('dow', new DefaultValuePipe(-1), ParseIntPipe) dow: number,
  ) {
    if (!isStaff(user)) return null;
    await this.business.assertFeature(user.businessId, 'forecast');
    const targetDow = dow >= 0 && dow <= 6 ? dow : undefined;
    return this.forecast.getDemandForecast(user.businessId, 56, targetDow);
  }

  // Plain-language daily insights derived from the forecast + recent stats.
  // Gated on the `insights` feature.
  @Get('insights')
  async dailyInsights(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return null;
    await this.business.assertFeature(user.businessId, 'insights');
    return this.insights.getDailyInsights(user.businessId);
  }
}
