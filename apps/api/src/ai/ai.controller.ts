import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service.js';
import { AiChatDto } from './dto/ai.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer } from '../auth/auth.types.js';

@Controller('ai')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

  // Customer-only AI assistant chat (can read data + take guarded actions).
  @CustomerOnly()
  @Post('chat')
  chat(@CurrentUser() user: AuthUser, @Body() dto: AiChatDto) {
    if (!isCustomer(user)) return null;
    return this.ai.chat(user.sub, dto.message, dto.history ?? []);
  }
}
