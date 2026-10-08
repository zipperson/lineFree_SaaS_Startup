import { StaffRole } from '../generated/prisma/enums.js';

export type AccountType = 'staff' | 'customer';

/** JWT payload for a business user (owner/staff). */
export interface StaffJwtPayload {
  sub: string; // staff id
  type: 'staff';
  businessId: string;
  role: StaffRole;
  email: string;
}

/** JWT payload for a customer. */
export interface CustomerJwtPayload {
  sub: string; // customer id
  type: 'customer';
  phone: string;
}

/** Tokens carry a kind so an access token can't be replayed as a refresh. */
export type TokenKind = 'access' | 'refresh';

export type JwtPayload = StaffJwtPayload | CustomerJwtPayload;

/** Shape attached to req.user after JWT validation. */
export type AuthUser = JwtPayload;

export function isStaff(user: AuthUser): user is StaffJwtPayload {
  return user.type === 'staff';
}

export function isCustomer(user: AuthUser): user is CustomerJwtPayload {
  return user.type === 'customer';
}
