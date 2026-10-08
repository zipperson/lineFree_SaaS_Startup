import { Module } from '@nestjs/common';
import { BusinessController } from './business.controller.js';
import { AdminController } from './admin.controller.js';
import { BusinessService } from './business.service.js';

@Module({
  controllers: [BusinessController, AdminController],
  providers: [BusinessService],
  exports: [BusinessService],
})
export class BusinessModule {}
