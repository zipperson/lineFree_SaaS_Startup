import { apiFetch } from './api';
import type {
  AvailableSlot,
  BusinessReservation,
  ResourceWithHours,
} from './types';

export function listResources(): Promise<ResourceWithHours[]> {
  return apiFetch<ResourceWithHours[]>('/resources');
}

export function getResourceSlots(
  resourceId: string,
  date: string,
): Promise<AvailableSlot[]> {
  return apiFetch<AvailableSlot[]>(
    `/resources/${resourceId}/slots?date=${date}`,
  );
}

export function listBusinessReservations(): Promise<BusinessReservation[]> {
  return apiFetch<BusinessReservation[]>('/business/reservations');
}

// Full reservation history (any status) for the manager "all" view.
export function listReservationHistory(): Promise<BusinessReservation[]> {
  return apiFetch<BusinessReservation[]>('/business/reservation-history');
}

export function getReservationDetail(
  id: string,
): Promise<BusinessReservation> {
  return apiFetch<BusinessReservation>(`/business/reservations/${id}`);
}

export function acceptReservation(id: string): Promise<BusinessReservation> {
  return apiFetch<BusinessReservation>(`/business/reservations/${id}/accept`, {
    method: 'POST',
  });
}

export function denyReservation(id: string): Promise<BusinessReservation> {
  return apiFetch<BusinessReservation>(`/business/reservations/${id}/deny`, {
    method: 'POST',
  });
}

export function cancelReservation(id: string): Promise<BusinessReservation> {
  return apiFetch<BusinessReservation>(`/business/reservations/${id}/cancel`, {
    method: 'POST',
  });
}

export function completeReservation(id: string): Promise<BusinessReservation> {
  return apiFetch<BusinessReservation>(
    `/business/reservations/${id}/complete`,
    { method: 'POST' },
  );
}

export function createStaffReservation(body: {
  resourceId: string;
  startTimes: string[];
  customerName: string;
  // Book even if the business is currently closed (staff override).
  force?: boolean;
}): Promise<BusinessReservation[]> {
  return apiFetch<BusinessReservation[]>('/business/reservations', {
    method: 'POST',
    body,
  });
}
