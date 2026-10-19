import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Param,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';
import { BusinessService } from './business.service.js';
import { BusinessPlan } from '../generated/prisma/enums.js';

/**
 * Guards admin-only endpoints with a shared secret passed as the
 * `x-admin-token` header, compared against the ADMIN_TOKEN env var. Keeps a
 * lightweight manual-verification backoffice without a full admin role/UI.
 */
@Injectable()
export class AdminTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.ADMIN_TOKEN;
    if (!expected) {
      // Fail closed: if no admin token is configured, deny access.
      throw new UnauthorizedException('Admin API is not configured.');
    }
    const req = context.switchToHttp().getRequest<Request>();
    const provided = req.headers['x-admin-token'];
    if (provided !== expected) {
      throw new UnauthorizedException('Invalid admin token.');
    }
    return true;
  }
}

class SetVerifiedDto {
  @IsOptional()
  @IsBoolean()
  verified?: boolean;
}

const VALID_PLANS: BusinessPlan[] = [
  BusinessPlan.FREE,
  BusinessPlan.LOW,
  BusinessPlan.MEDIUM,
  BusinessPlan.HIGH,
];

class SetPlanDto {
  // Accept any string, normalize/validate to a BusinessPlan in the handler.
  @IsString()
  @IsIn([...VALID_PLANS, 'free', 'low', 'medium', 'high'])
  plan!: string;
}

@Controller('admin/businesses')
@UseGuards(AdminTokenGuard)
export class AdminController {
  constructor(private readonly business: BusinessService) {}

  // Businesses awaiting manual verification.
  @Get('pending')
  pending() {
    return this.business.listPendingVerification();
  }

  // Flip a business's manual-verification flag.
  @Post(':id/verify')
  verify(@Param('id') id: string, @Body() dto: SetVerifiedDto) {
    return this.business.setVerified(id, dto.verified !== false);
  }

  // Set a business's subscription tier (FREE | LOW | MEDIUM | HIGH).
  @Post(':id/plan')
  setPlan(@Param('id') id: string, @Body() dto: SetPlanDto) {
    const plan = (dto.plan ?? '').toUpperCase() as BusinessPlan;
    if (!VALID_PLANS.includes(plan)) {
      throw new BadRequestException(
        `Invalid plan. Use one of: ${VALID_PLANS.join(', ')}.`,
      );
    }
    return this.business.setPlan(id, plan);
  }
}
