import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { NotificationService } from './notification.service.js';
import { RegisterTokenDto } from './dto/register-token.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer } from '../auth/auth.types.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  // Customer registers/refreshes their device FCM token (called on login).
  @CustomerOnly()
  @Post('me/fcm-token')
  async registerToken(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterTokenDto,
  ) {
    if (!isCustomer(user)) return { ok: false };
    await this.notifications.registerToken(user.sub, dto.token);
    return { ok: true };
  }
}
