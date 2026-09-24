import { apiFetch } from './api';
import type { BusinessProfile } from './types';

export function getBusinessProfile(): Promise<BusinessProfile> {
  return apiFetch<BusinessProfile>('/business/profile');
}

export function updateBusinessProfile(body: {
  name?: string;
  description?: string;
  address?: string;
  phone?: string;
  logoUrl?: string;
}): Promise<BusinessProfile> {
  return apiFetch<BusinessProfile>('/business/profile', {
    method: 'PATCH',
    body,
  });
}
