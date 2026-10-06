import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ACTIVITY_CATEGORIES, ActivityService } from './activity.service.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isStaff } from '../auth/auth.types.js';

@Controller('activity')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  // Owner-only: recent activity log for the business.
  // Optional ?category=Reservations|Queues|Catalog|Complaints|Business|Other
  @Roles('OWNER')
  @Get('logs')
  logs(
    @CurrentUser() user: AuthUser,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
    @Query('category') category?: string,
  ) {
    if (!isStaff(user)) return [];
    return this.activity.list(user.businessId, limit, category);
  }

  // The list of categories the UI can filter by.
  @Roles('OWNER')
  @Get('categories')
  categories() {
    return ACTIVITY_CATEGORIES;
  }
}
