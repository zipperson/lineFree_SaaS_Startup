import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service.js';
import { AiChatDto, AiConfirmDto } from './dto/ai.dto.js';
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

  // Customer AI chat — read-only tools run; action tools become pendingAction.
  @CustomerOnly()
  @Post('chat')
  chat(@CurrentUser() user: AuthUser, @Body() dto: AiChatDto) {
    if (!isCustomer(user)) return null;
    return this.ai.chat(user.sub, dto.message, dto.history ?? []);
  }

  // Customer confirms a pending action → it actually executes now.
  @CustomerOnly()
  @Post('confirm')
  confirm(@CurrentUser() user: AuthUser, @Body() dto: AiConfirmDto) {
    if (!isCustomer(user)) return null;
    return this.ai.confirm(user.sub, {
      tool: dto.tool,
      args: dto.args,
      summary: dto.summary ?? '',
    });
  }
}
