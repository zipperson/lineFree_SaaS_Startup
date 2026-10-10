import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { QueueModule } from './queue/queue.module.js';
import { ReservationModule } from './reservation/reservation.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { NotificationModule } from './notification/notification.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { BrowseModule } from './browse/browse.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { BusinessModule } from './business/business.module.js';
import { ComplaintModule } from './complaint/complaint.module.js';
import { ActivityModule } from './activity/activity.module.js';
import { AiModule } from './ai/ai.module.js';
import { QrModule } from './qr/qr.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    PrismaModule,
    ActivityModule,
    HealthModule,
    AuthModule,
    NotificationModule,
    QueueModule,
    ReservationModule,
    RealtimeModule,
    AnalyticsModule,
    BrowseModule,
    CatalogModule,
    BusinessModule,
    ComplaintModule,
    AiModule,
    QrModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
