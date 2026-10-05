import { Module } from '@nestjs/common';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { QueueModule } from '../queue/queue.module.js';
import { ReservationModule } from '../reservation/reservation.module.js';

@Module({
  imports: [QueueModule, ReservationModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
