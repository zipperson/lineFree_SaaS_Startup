import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ComplaintService } from './complaint.service.js';
import { CreateComplaintDto, ReplyComplaintDto } from './dto/complaint.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer, isStaff } from '../auth/auth.types.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ComplaintController {
  constructor(private readonly complaints: ComplaintService) {}

  // ----- Customer ----------------------------------------------------------

  @CustomerOnly()
  @Post('complaints')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateComplaintDto) {
    if (!isCustomer(user)) return null;
    return this.complaints.create(user.sub, dto);
  }

  @CustomerOnly()
  @Get('my/complaints')
  mine(@CurrentUser() user: AuthUser) {
    if (!isCustomer(user)) return [];
    return this.complaints.listForCustomer(user.sub);
  }

  // ----- Owner -------------------------------------------------------------

  @Roles('OWNER')
  @Get('business/complaints')
  businessComplaints(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.complaints.listForBusiness(user.businessId);
  }

  @Roles('OWNER')
  @Post('business/complaints/:id/reply')
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReplyComplaintDto,
  ) {
    if (!isStaff(user)) return null;
    return this.complaints.reply(id, user.businessId, dto.reply);
  }

  @Roles('OWNER')
  @Post('business/complaints/:id/resolve')
  resolve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.complaints.resolve(id, user.businessId);
  }
}
