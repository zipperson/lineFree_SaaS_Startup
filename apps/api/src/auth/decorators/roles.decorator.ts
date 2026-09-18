import { SetMetadata } from '@nestjs/common';
import { StaffRole } from '../../generated/prisma/enums.js';

export const ROLES_KEY = 'roles';

/**
 * Restrict a route to specific staff roles (e.g. @Roles('OWNER')).
 * Implies the caller must be a staff account.
 */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);
