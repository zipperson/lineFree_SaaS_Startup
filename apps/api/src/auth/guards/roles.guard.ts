import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '../../generated/prisma/enums.js';
import { ACCOUNT_TYPES_KEY } from '../decorators/account-type.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import type { AccountType, AuthUser } from '../auth.types.js';
import { isStaff } from '../auth.types.js';

/**
 * Enforces @AccountTypes(...) and @Roles(...) metadata. Must run after
 * JwtAuthGuard so req.user is populated. If no metadata is present, allows.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredTypes = this.reflector.getAllAndOverride<AccountType[]>(
      ACCOUNT_TYPES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredRoles = this.reflector.getAllAndOverride<StaffRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No restrictions declared.
    if (
      (!requiredTypes || requiredTypes.length === 0) &&
      (!requiredRoles || requiredRoles.length === 0)
    ) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user) {
      throw new ForbiddenException('Not authenticated');
    }

    // A @Roles restriction implies staff.
    const mustBeStaff =
      (requiredRoles && requiredRoles.length > 0) ||
      (requiredTypes && requiredTypes.includes('staff'));

    if (requiredTypes && requiredTypes.length > 0) {
      if (!requiredTypes.includes(user.type)) {
        throw new ForbiddenException(
          `This resource requires account type: ${requiredTypes.join(', ')}`,
        );
      }
    }

    if (requiredRoles && requiredRoles.length > 0) {
      if (!isStaff(user)) {
        throw new ForbiddenException('This resource requires a staff account');
      }
      if (!requiredRoles.includes(user.role)) {
        throw new ForbiddenException(
          `This resource requires role: ${requiredRoles.join(', ')}`,
        );
      }
    }

    void mustBeStaff;
    return true;
  }
}
