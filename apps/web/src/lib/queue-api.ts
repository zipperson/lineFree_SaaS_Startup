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

export function getTicketDetail(ticketId: string): Promise<TicketDetail> {
  return apiFetch<TicketDetail>(`/tickets/${ticketId}`);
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
