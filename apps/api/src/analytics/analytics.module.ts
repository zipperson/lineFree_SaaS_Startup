import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { ForecastService } from './forecast.service.js';
import { InsightsService } from './insights.service.js';
import { BusinessModule } from '../business/business.module.js';

@Module({
  imports: [BusinessModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, ForecastService, InsightsService],
})
export class AnalyticsModule {}
