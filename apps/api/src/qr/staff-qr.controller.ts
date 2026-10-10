import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JoinTokenService } from './join-token.service.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isStaff } from '../auth/auth.types.js';

/**
 * Staff endpoints to manage a queue's "scan to join" token. The dashboard
 * calls these to render / rotate the QR code.
 */
@Controller('queues')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StaffQrController {
  constructor(private readonly joinTokens: JoinTokenService) {}

  // Get (or lazily create) the queue's active join token.
  @StaffOnly()
  @Post(':id/join-token')
  getOrCreate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.joinTokens.getOrCreateForQueue(id, user.businessId);
  }

  // Rotate the token (invalidates any previously printed QR codes).
  @StaffOnly()
  @Post(':id/join-token/rotate')
  rotate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.joinTokens.rotateForQueue(id, user.businessId);
  }
}
