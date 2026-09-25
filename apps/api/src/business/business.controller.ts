import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { BusinessService } from './business.service.js';
import { UpdateBusinessDto, UpdateBusinessHoursDto } from './dto/business.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/account-type.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isStaff } from '../auth/auth.types.js';

@Controller('business')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  // Any staff can read their business profile.
  @StaffOnly()
  @Get('profile')
  getProfile(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return null;
    return this.business.getProfile(user.businessId);
  }

  // Only owners can edit business info.
  @Roles('OWNER')
  @Patch('profile')
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBusinessDto,
  ) {
    if (!isStaff(user)) return null;
    return this.business.updateProfile(user.businessId, dto);
  }

  // Only owners can edit the business's weekly operating hours.
  @Roles('OWNER')
  @Patch('hours')
  updateHours(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBusinessHoursDto,
  ) {
    if (!isStaff(user)) return null;
    return this.business.updateHours(user.businessId, dto.hours);
  }
}
