import { apiFetch } from './api';
import type { Complaint } from './types';

export function listBusinessComplaints(): Promise<Complaint[]> {
  return apiFetch<Complaint[]>('/business/complaints');
}

export function resolveComplaint(id: string): Promise<Complaint> {
  return apiFetch<Complaint>(`/business/complaints/${id}/resolve`, {
    method: 'POST',
  });
}

export function replyToComplaint(
  id: string,
  reply: string,
): Promise<Complaint> {
  return apiFetch<Complaint>(`/business/complaints/${id}/reply`, {
    method: 'POST',
    body: { reply },
  });
}
