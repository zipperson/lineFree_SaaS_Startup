import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JoinTokenService } from './join-token.service.js';
import { QueueService } from '../queue/queue.service.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer } from '../auth/auth.types.js';

/**
 * Public "scan to join" surface. The GET is unauthenticated so the customer
 * web page can render a landing card before login. The join POST requires a
 * customer JWT (obtained via phone+OTP on the same page).
 */
@Controller('public/queues')
export class PublicQrController {
  constructor(
    private readonly joinTokens: JoinTokenService,
    private readonly queue: QueueService,
  ) {}

  // Unauthenticated: resolve a QR token to queue + business info.
  @Get(':token')
  resolve(@Param('token') token: string) {
    return this.joinTokens.resolvePublic(token);
  }

  // Customer (post-OTP): join the queue behind this token.
  @Post(':token/join')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @CustomerOnly()
  async join(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    if (!isCustomer(user)) return null;
    const queueId = await this.joinTokens.queueIdForToken(token);
    return this.queue.joinQueue(queueId, user.sub);
  }
}
