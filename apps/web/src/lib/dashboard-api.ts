import { apiFetch } from './api';
import type {
  BusinessReservation,
  DayCount,
  HourCount,
  LiveCounts,
  StatsSummary,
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

export function getStatsSummary(days = 7): Promise<StatsSummary> {
  return apiFetch<StatsSummary>(`/analytics/summary?days=${days}`);
}
