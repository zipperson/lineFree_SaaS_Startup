// Minimal API helpers for the PUBLIC "scan to join" customer page.
//
// This flow is deliberately independent of the staff dashboard session: it
// stores the customer's access token under its OWN localStorage key so it can
// never collide with (or clobber) a staff login in the same browser.

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'
).replace(/\/+$/, '');

const CUSTOMER_TOKEN_KEY = 'lf_customer_token';

export function getCustomerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(CUSTOMER_TOKEN_KEY);
}

export function setCustomerToken(token: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
  }
}

export function clearCustomerToken(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(CUSTOMER_TOKEN_KEY);
  }
}

export class PublicApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const { method = 'GET', body, token } = init;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.message) {
        message = Array.isArray(data.message) ? data.message.join(', ') : data.message;
      }
    } catch {
      /* ignore parse errors */
    }
    throw new PublicApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface PublicQueue {
  token: string;
  queueId: string;
  queueName: string;
  businessId: string;
  businessName: string;
  businessImageUrl: string | null;
  serviceId: string | null;
  serviceName: string | null;
  status: 'open' | 'after_hours' | 'closed';
  waiting: number;
}

export interface JoinedTicket {
  id: string;
  number: number;
  position: number;
  status: string;
}

export function resolveQueue(token: string): Promise<PublicQueue> {
  return request<PublicQueue>(`/public/queues/${encodeURIComponent(token)}`);
}

export function requestOtp(phone: string): Promise<{ sent: true; devCode?: string }> {
  return request('/auth/customer/request-otp', {
    method: 'POST',
    body: { phone },
  });
}

export async function verifyOtp(
  phone: string,
  code: string,
  name?: string,
): Promise<string> {
  const res = await request<{ accessToken: string }>(
    '/auth/customer/verify-otp',
    { method: 'POST', body: { phone, code, name } },
  );
  setCustomerToken(res.accessToken);
  return res.accessToken;
}

export function joinViaToken(
  token: string,
  customerToken: string,
): Promise<JoinedTicket> {
  return request<JoinedTicket>(
    `/public/queues/${encodeURIComponent(token)}/join`,
    { method: 'POST', token: customerToken },
  );
}

export interface MyTicket {
  id: string;
  number: number;
  position: number;
  status: string;
  queue?: { id: string; name: string } | null;
  business?: { id: string; name: string } | null;
}

// The customer's currently-active tickets (WAITING/CALLED/SERVING). Used to
// restore the "you're in line" view when the customer reopens the page, and to
// poll for when they get called.
export function myTickets(customerToken: string): Promise<MyTicket[]> {
  return request<MyTicket[]>('/my/tickets', { token: customerToken });
}

// Cancel the customer's own ticket (leaves the line). Uses the existing
// customer-scoped endpoint; the page's customer token authorizes it.
export function cancelTicket(
  ticketId: string,
  customerToken: string,
): Promise<unknown> {
  return request(`/tickets/${encodeURIComponent(ticketId)}/cancel`, {
    method: 'POST',
    token: customerToken,
  });
}
