












// Types mirror the LineFree API contract (docs/api/auth-contract.md).
// This app owns its own copies (apps are independent).

export type StaffRole = 'OWNER' | 'MANAGER' | 'STAFF';

export type TicketStatus =
  | 'WAITING'
  | 'CALLED'
  | 'SERVING'
  | 'DONE'
  | 'CANCELLED'
  | 'NO_SHOW';

export type ReservationStatus =
  | 'PENDING'
  | 'BOOKED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'DENIED';

export interface StaffAccount {
  id: string;
  type: 'staff';
  name: string | null;
  role: StaffRole;
  businessId: string;
  email: string;
  emailVerified?: boolean;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  account: StaffAccount;
}

export interface QueueSummary {
  id: string;
  name: string;
  active: boolean;
  serviceId: string | null;
  service: { id: string; name: string } | null;
  _count: { tickets: number };
}

export interface TicketWithCustomer {
  id: string;
  number: number;
  position: number;
  status: TicketStatus;
  createdAt: string;
  customer: { id: string; name: string | null; phone: string };
  service?: { id: string; name: string } | null;
}

export interface QueueDetail {
  queue: {
    id: string;
    name: string;
    active: boolean;
    service: { id: string; name: string } | null;
  };
  tickets: TicketWithCustomer[];
}

// A single ticket with its full detail (status timeline + relations).
export interface TicketDetail {
  id: string;
  number: number;
  position: number;
  status: TicketStatus;
  createdAt: string;
  calledAt: string | null;
  servedAt: string | null;
  doneAt: string | null;
  notes: string | null;
  // How many still-waiting tickets are ahead of this one (0 = at the front).
  aheadCount: number;
  // Customer reliability from their completed-vs-no-show history.
  reliability: {
    score: number | null; // 0..100, null when no history
    label: 'new' | 'excellent' | 'good' | 'fair' | 'poor';
    completed: number;
    noShows: number;
  };
  customer: { id: string; name: string | null; phone: string };
  service: { id: string; name: string } | null;
  queue: { id: string; name: string };
}

// A history row (any status) across all queues for the business.
export interface TicketHistoryRow {
  id: string;
  number: number;
  status: TicketStatus;
  createdAt: string;
  customer: { id: string; name: string | null; phone: string };
  service: { id: string; name: string } | null;
  queue: { id: string; name: string };
}

export interface ResourceWithHours {
  id: string;
  name: string;
  description: string | null;
  slotMinutes: number;
  openingHours: {
    id: string;
    dayOfWeek: number;
    openMinute: number;
    closeMinute: number;
  }[];
  business: { id: string; name: string };
}

export interface BusinessReservation {
  id: string;
  startTime: string;
  endTime: string;
  status: ReservationStatus;
  guestName: string | null;
  notes: string | null;
  resource: { id: string; name: string };
  // Null for staff-created (walk-in / phone) reservations.
  customer: { id: string; name: string | null; phone: string } | null;
}

export interface AvailableSlot {
  startTime: string;
  endTime: string;
  available: boolean;
}

export type ComplaintStatus = 'OPEN' | 'RESOLVED';

export interface Complaint {
  id: string;
  subject: string;
  message: string;
  reply: string | null;
  repliedAt: string | null;
  status: ComplaintStatus;
  createdAt: string;
  resolvedAt: string | null;
  customer: { id: string; name: string | null; phone: string } | null;
}

export type BusinessPlan = 'FREE' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface PlanLimits {
  statistics: boolean;
  forecast: boolean;
  insights: boolean;
  maxQueues: number;
  maxPerQueue: number;
  maxReservations: number;
}

export interface BusinessProfile {
  id: string;
  // Frozen public handle used for the shareable /b/[slug] link.
  slug: string;
  // Admin discovery flag: true once LineFree verifies the business, which is
  // when it starts appearing in customer search. The share link works either
  // way.
  verified?: boolean;
  // Subscription tier + resolved feature/capacity limits.
  plan?: BusinessPlan;
  limits?: PlanLimits;
  name: string;
  description: string | null;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
  imageUrl?: string | null;
  manuallyClosed?: boolean;
  hours: { dayOfWeek: number; openMinute: number; closeMinute: number }[];
}

export type BusinessStatus = 'open' | 'after_hours' | 'closed';

export interface BusinessStatusInfo {
  name: string;
  status: BusinessStatus;
}

export interface Service {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  active: boolean;
}

export interface OpeningHoursRow {
  id?: string;
  dayOfWeek: number;
  openMinute: number;
  closeMinute: number;
}

export interface CatalogResource {
  id: string;
  name: string;
  description: string | null;
  slotMinutes: number;
  capacity: number;
  price: number;
  active: boolean;
  openingHours: OpeningHoursRow[];
}

export interface LiveCounts {
  waitingNow: number;
  servingNow: number;
  servedToday: number;
  reservationsToday: number;
}

export interface DayCount {
  date: string;
  count: number;
}

export interface HourCount {
  hour: number;
  count: number;
}

export interface ServiceBreakdownRow {
  serviceId: string | null;
  name: string;
  count: number;
}

export type ActivityCategory =
  | 'Reservations'
  | 'Queues'
  | 'Catalog'
  | 'Complaints'
  | 'Business'
  | 'Other';

export interface ActivityLogEntry {
  id: string;
  action: string;
  message: string;
  actor: string | null;
  createdAt: string;
  category: ActivityCategory;
}

export interface StatsSummary {
  days: number;
  servedCount: number;
  noShowCount: number;
  cancelledCount: number;
  totalResolved: number;
  completionRate: number; // 0..1
  avgWaitMinutes: number;
  serviceBreakdown: ServiceBreakdownRow[];
}

// --- ML demand forecast + daily insights ---------------------------------

export interface HourForecast {
  hour: number; // 0..23 (PH local)
  expected: number; // predicted tickets that hour
  level: 'quiet' | 'normal' | 'busy';
}

export interface DemandForecast {
  dayOfWeek: number; // 0=Sun..6=Sat
  basedOnDays: number;
  sampleTickets: number;
  confidence: 'low' | 'medium' | 'high';
  hours: HourForecast[];
  peakHour: number | null;
  expectedTotal: number;
  predictedWaitMinutes: number | null;
}

export type InsightTone = 'good' | 'warn' | 'info';

export interface Insight {
  kind: string;
  tone: InsightTone;
  title: string;
  detail: string;
}

export interface DailyInsights {
  generatedAt: string;
  forecast: DemandForecast;
  insights: Insight[];
}

export interface DailyDigest {
  generatedAt: string;
  headline: string;
  waitingNow: number;
  servingNow: number;
  servedToday: number;
  reservationsToday: number;
  peakHour: number | null;
  expectedTotal: number | null;
}

// Live queue state pushed over the WebSocket.
export interface QueueState {
  queueId: string;
  waitingCount: number;
  tickets: {
    id: string;
    number: number;
    position: number;
    status: TicketStatus;
    customerId: string;
  }[];
  at: string;
}
