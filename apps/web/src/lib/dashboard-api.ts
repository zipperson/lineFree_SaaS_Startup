import { apiFetch } from './api';
import type {
  BusinessReservation,
  DayCount,
  HourCount,
  LiveCounts,
} from './types';

export function getLiveCounts(): Promise<LiveCounts> {
  return apiFetch<LiveCounts>('/analytics/live');
}

export function getServedPerDay(days = 7): Promise<DayCount[]> {
  return apiFetch<DayCount[]>(`/analytics/served-per-day?days=${days}`);
}

export function getPeakHours(days = 7): Promise<HourCount[]> {
  return apiFetch<HourCount[]>(`/analytics/peak-hours?days=${days}`);
}

export function getBusinessReservations(): Promise<BusinessReservation[]> {
  return apiFetch<BusinessReservation[]>('/business/reservations');
}
