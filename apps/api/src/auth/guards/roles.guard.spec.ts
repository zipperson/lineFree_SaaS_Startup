import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard.js';
import { ACCOUNT_TYPES_KEY } from '../decorators/account-type.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import type { AuthUser } from '../auth.types.js';

function makeContext(user: AuthUser | undefined): any {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  };
}

function makeReflector(meta: Record<string, unknown>): Reflector {
  return {
    getAllAndOverride: (key: string) => meta[key],
  } as unknown as Reflector;
}

const owner: AuthUser = {
  sub: 's1',
  type: 'staff',
  businessId: 'b1',
  role: 'OWNER',
  email: 'o@t.test',
};
const staff: AuthUser = {
  sub: 's2',
  type: 'staff',
  businessId: 'b1',
  role: 'STAFF',
  email: 's@t.test',
};
const customer: AuthUser = { sub: 'c1', type: 'customer', phone: '+639170000001' };

describe('RolesGuard', () => {
  it('allows when no metadata is set', () => {
    const guard = new RolesGuard(makeReflector({}));
    expect(guard.canActivate(makeContext(customer))).toBe(true);
  });

  it('blocks a customer from a staff-only route', () => {
    const guard = new RolesGuard(
      makeReflector({ [ACCOUNT_TYPES_KEY]: ['staff'] }),
    );
    expect(() => guard.canActivate(makeContext(customer))).toThrow(
      ForbiddenException,
    );
  });

  it('allows staff on a staff-only route', () => {
    const guard = new RolesGuard(
      makeReflector({ [ACCOUNT_TYPES_KEY]: ['staff'] }),
    );
    expect(guard.canActivate(makeContext(staff))).toBe(true);
  });

  it('blocks STAFF role from an OWNER-only route', () => {
    const guard = new RolesGuard(makeReflector({ [ROLES_KEY]: ['OWNER'] }));
    expect(() => guard.canActivate(makeContext(staff))).toThrow(
      ForbiddenException,
    );
  });

  it('allows OWNER on an OWNER-only route', () => {
    const guard = new RolesGuard(makeReflector({ [ROLES_KEY]: ['OWNER'] }));
    expect(guard.canActivate(makeContext(owner))).toBe(true);
  });

  it('blocks a customer from a role-restricted route', () => {
    const guard = new RolesGuard(makeReflector({ [ROLES_KEY]: ['STAFF'] }));
    expect(() => guard.canActivate(makeContext(customer))).toThrow(
      ForbiddenException,
    );
  });
});
