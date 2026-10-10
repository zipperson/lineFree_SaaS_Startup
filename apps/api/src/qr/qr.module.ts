import { Module } from '@nestjs/common';
import { JoinTokenService } from './join-token.service.js';
import { PublicQrController } from './public-qr.controller.js';
import { StaffQrController } from './staff-qr.controller.js';
import { QueueModule } from '../queue/queue.module.js';

@Module({
  imports: [QueueModule],
  controllers: [PublicQrController, StaffQrController],
  providers: [JoinTokenService],
})
export class QrModule {}
