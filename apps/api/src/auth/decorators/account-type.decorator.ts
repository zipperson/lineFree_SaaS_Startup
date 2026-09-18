import { SetMetadata } from '@nestjs/common';
import type { AccountType } from '../auth.types.js';

export const ACCOUNT_TYPES_KEY = 'accountTypes';

/**
 * Restrict a route to specific account types.
 * @StaffOnly() -> business users; @CustomerOnly() -> mobile customers.
 */
export const AccountTypes = (...types: AccountType[]) =>
  SetMetadata(ACCOUNT_TYPES_KEY, types);

export const StaffOnly = () => AccountTypes('staff');
export const CustomerOnly = () => AccountTypes('customer');
