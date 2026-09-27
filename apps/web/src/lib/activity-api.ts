import { apiFetch } from './api';
import type { ActivityLogEntry } from './types';

export function getActivityLogs(limit = 100): Promise<ActivityLogEntry[]> {
  return apiFetch<ActivityLogEntry[]>(`/activity/logs?limit=${limit}`);
}
