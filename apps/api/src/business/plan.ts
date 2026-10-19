import { BusinessPlan } from '../generated/prisma/enums.js';

// ---------------------------------------------------------------------------
// Subscription-tier capabilities + capacity limits. SINGLE SOURCE OF TRUTH:
// every feature gate and numeric cap reads from here, so adding/retuning a
// tier is a one-line change. Set per business via Business.plan (admin flag
// for now; billing-driven later).
// ---------------------------------------------------------------------------

export interface PlanLimits {
  // Feature gates.
  statistics: boolean; // historical analytics (summary / peak hours / breakdown)
  forecast: boolean; // ML demand forecast + expected-wait prediction
  insights: boolean; // plain-language daily insights
  // Capacity caps.
  maxQueues: number; // max active queues a business may have
  maxPerQueue: number; // max WAITING tickets in a single queue at once
  maxReservations: number; // max active bookable resources
}

export const PLAN_LIMITS: Record<BusinessPlan, PlanLimits> = {
  FREE: {
    statistics: false,
    forecast: false,
    insights: false,
    maxQueues: 1,
    maxPerQueue: 10,
    maxReservations: 1,
  },
  LOW: {
    statistics: true,
    forecast: false,
    insights: false,
    maxQueues: 3,
    maxPerQueue: 25,
    maxReservations: 3,
  },
  MEDIUM: {
    statistics: true,
    forecast: true,
    insights: true,
    maxQueues: 5,
    maxPerQueue: 50,
    maxReservations: 5,
  },
  HIGH: {
    // HIGH inherits every MEDIUM feature plus larger capacity.
    statistics: true,
    forecast: true,
    insights: true,
    maxQueues: 10,
    maxPerQueue: 150,
    maxReservations: 8,
  },
};

export function limitsFor(plan: BusinessPlan): PlanLimits {
  return PLAN_LIMITS[plan] ?? PLAN_LIMITS.FREE;
}

// Human-facing plan label (for dashboard copy).
export const PLAN_LABEL: Record<BusinessPlan, string> = {
  FREE: 'Free',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
};
