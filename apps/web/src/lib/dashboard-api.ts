import { apiFetch, API_URL, getToken } from './api';
import type {
  BusinessReservation,
  DailyDigest,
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

// "Today at a glance" owner briefing (works on any plan).
export function getDailyDigest(): Promise<DailyDigest> {
  return apiFetch<DailyDigest>('/analytics/digest');
}

// Download the ticket-history CSV. Fetches with the bearer token and triggers
// a browser save (apiFetch can't be used — it expects JSON). Throws on non-OK
// so the caller can surface plan/permission errors.
export async function downloadTicketsCsv(days = 30): Promise<void> {
  const res = await fetch(`${API_URL}/analytics/export.csv?days=${days}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}` },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 403
        ? 'Exporting is a paid feature. Upgrade your plan to enable it.'
        : `Export failed (${res.status})`,
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linefree-tickets-${days}d.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
