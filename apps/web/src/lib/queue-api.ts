import { apiFetch } from './api';
import type {
  QueueDetail,
  QueueSummary,
  TicketDetail,
  TicketHistoryRow,
  TicketWithCustomer,
} from './types';

export function listQueues(): Promise<QueueSummary[]> {
  return apiFetch<QueueSummary[]>('/queues');
}

export function getQueueDetail(queueId: string): Promise<QueueDetail> {
  return apiFetch<QueueDetail>(`/queues/${queueId}`);
}

// --- Queue CRUD (owner/staff) ---------------------------------------------

export function createQueue(body: {
  name: string;
  serviceId?: string;
}): Promise<QueueSummary> {
  return apiFetch<QueueSummary>('/queues', { method: 'POST', body });
}

export function updateQueue(
  queueId: string,
  body: { name?: string; serviceId?: string; active?: boolean },
): Promise<QueueSummary> {
  return apiFetch<QueueSummary>(`/queues/${queueId}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteQueue(queueId: string): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/queues/${queueId}`, {
    method: 'DELETE',
  });
}

export function getTicketDetail(ticketId: string): Promise<TicketDetail> {
  return apiFetch<TicketDetail>(`/tickets/${ticketId}`);
}

// Call this specific ticket (only succeeds if it's at the front of its queue).
export function callTicket(ticketId: string): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/tickets/${ticketId}/call`, {
    method: 'POST',
  });
}

// Save internal staff notes on a ticket.
export function updateTicketNotes(
  ticketId: string,
  notes: string,
): Promise<TicketDetail> {
  return apiFetch<TicketDetail>(`/tickets/${ticketId}/notes`, {
    method: 'PATCH',
    body: { notes },
  });
}

export function getQueueHistory(queueId?: string): Promise<TicketHistoryRow[]> {
  const qs = queueId ? `?queueId=${encodeURIComponent(queueId)}` : '';
  return apiFetch<TicketHistoryRow[]>(`/business/queue-history${qs}`);
}

export function callNext(queueId: string): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/queues/${queueId}/call-next`, {
    method: 'POST',
  });
}

export function serveTicket(ticketId: string): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/tickets/${ticketId}/serve`, {
    method: 'POST',
  });
}

export function completeTicket(ticketId: string): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/tickets/${ticketId}/complete`, {
    method: 'POST',
  });
}

export function noShowTicket(ticketId: string): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/tickets/${ticketId}/no-show`, {
    method: 'POST',
  });
}

export function addWalkIn(
  queueId: string,
  body: { name?: string; phone?: string; serviceId?: string },
): Promise<TicketWithCustomer> {
  return apiFetch<TicketWithCustomer>(`/queues/${queueId}/add-walk-in`, {
    method: 'POST',
    body,
  });
}

// --- QR "scan to join" token ----------------------------------------------

export interface JoinToken {
  token: string;
  queueId: string;
}

// Get (or lazily create) this queue's public join token.
export function getJoinToken(queueId: string): Promise<JoinToken> {
  return apiFetch<JoinToken>(`/queues/${queueId}/join-token`, {
    method: 'POST',
  });
}

// Rotate the token, invalidating any previously printed QR codes.
export function rotateJoinToken(queueId: string): Promise<JoinToken> {
  return apiFetch<JoinToken>(`/queues/${queueId}/join-token/rotate`, {
    method: 'POST',
  });
}
