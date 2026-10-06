import { apiFetch } from './api';
import type { ActivityCategory, ActivityLogEntry } from './types';

/** Categories the Activity Log can be filtered by (mirrors the backend list). */
export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  'Reservations',
  'Queues',
  'Catalog',
  'Complaints',
  'Business',
  'Other',
];

export function getActivityLogs(
  limit = 100,
  category?: string,
): Promise<ActivityLogEntry[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (category && category !== 'All') params.set('category', category);
  return apiFetch<ActivityLogEntry[]>(`/activity/logs?${params.toString()}`);
}
