import { Module } from '@nestjs/common';
import { QueueGateway } from './queue.gateway.js';

@Module({
  providers: [QueueGateway],
  exports: [QueueGateway],
})
export class RealtimeModule {}
