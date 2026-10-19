import { apiFetch } from './api';
import type {
  BusinessReservation,
  DailyInsights,
  DayCount,
  DemandForecast,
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

// ML demand forecast for a day-of-week (omit for today).
export function getDemandForecast(dow?: number): Promise<DemandForecast> {
  const q = dow === undefined ? '' : `?dow=${dow}`;
  return apiFetch<DemandForecast>(`/analytics/forecast${q}`);
}

// Plain-language daily insights (built from the forecast + recent stats).
export function getDailyInsights(): Promise<DailyInsights> {
  return apiFetch<DailyInsights>('/analytics/insights');
}
