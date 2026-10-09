import { apiFetch } from './api';
import type {
  BusinessProfile,
  BusinessStatusInfo,
  OpeningHoursRow,
} from './types';

export function getBusinessProfile(): Promise<BusinessProfile> {
  return apiFetch<BusinessProfile>('/business/profile');
}

export function getBusinessStatus(): Promise<BusinessStatusInfo> {
  return apiFetch<BusinessStatusInfo>('/business/status');
}

export function setBusinessClosed(
  closed: boolean,
): Promise<BusinessProfile> {
  return apiFetch<BusinessProfile>('/business/closed', {
    method: 'PATCH',
    body: { closed },
  });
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

export function updateBusinessHours(
  hours: Omit<OpeningHoursRow, 'id'>[],
): Promise<BusinessProfile> {
  return apiFetch<BusinessProfile>('/business/hours', {
    method: 'PATCH',
    body: { hours },
  });
}
