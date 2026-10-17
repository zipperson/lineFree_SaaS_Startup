import { Global, Module } from '@nestjs/common';
import { NotificationService } from './notification.service.js';
import { NotificationController } from './notification.controller.js';
import { WebPushService } from './web-push.service.js';

/**
 * Global so QueueService / ReservationService can trigger pushes without
 * re-importing.
 */
@Global()
@Module({
  controllers: [NotificationController],
  providers: [NotificationService, WebPushService],
  exports: [NotificationService, WebPushService],
})
export class NotificationModule {}
