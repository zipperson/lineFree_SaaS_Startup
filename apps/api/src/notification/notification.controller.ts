import { Body, Controller, Delete, Get, Post, UseGuards } from '@nestjs/common';
import { NotificationService } from './notification.service.js';
import { WebPushService } from './web-push.service.js';
import { RegisterTokenDto } from './dto/register-token.dto.js';
import {
  WebPushSubscribeDto,
  WebPushUnsubscribeDto,
} from './dto/web-push.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer } from '../auth/auth.types.js';

@Controller()
export class NotificationController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly webPush: WebPushService,
  ) {}

  // Customer registers/refreshes their device FCM token (called on login).
  @UseGuards(JwtAuthGuard, RolesGuard)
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

  // Public: the VAPID public key the browser needs to subscribe. Safe to
  // expose (it's a public key); no auth so the page can fetch it early.
  @Get('web-push/public-key')
  publicKey() {
    return { publicKey: this.webPush.publicKey() };
  }

  // Customer: register a browser Web Push subscription.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @CustomerOnly()
  @Post('me/web-push')
  async subscribeWebPush(
    @CurrentUser() user: AuthUser,
    @Body() dto: WebPushSubscribeDto,
  ) {
    if (!isCustomer(user)) return { ok: false };
    await this.webPush.subscribe(user.sub, {
      endpoint: dto.endpoint,
      keys: { p256dh: dto.p256dh, auth: dto.auth },
    });
    return { ok: true };
  }

  // Customer: remove a browser Web Push subscription.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @CustomerOnly()
  @Delete('me/web-push')
  async unsubscribeWebPush(
    @CurrentUser() user: AuthUser,
    @Body() dto: WebPushUnsubscribeDto,
  ) {
    if (!isCustomer(user)) return { ok: false };
    await this.webPush.unsubscribe(dto.endpoint);
    return { ok: true };
  }
}
