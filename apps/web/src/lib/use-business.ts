'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { useAuth } from './auth-context';
import type { BusinessStatus } from './types';

interface BusinessInfo {
  id: string;
  name: string;
}

/**
 * Fetches the current staff account's business name (for the header pill).
 * Uses the browse endpoint which is available to any authenticated account.
 */
export function useBusinessName(): string | null {
  const { account } = useAuth();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!account?.businessId) return;
    apiFetch<BusinessInfo>(`/businesses/${account.businessId}`)
      .then((b) => setName(b.name))
      .catch(() => setName(null));
  }, [account?.businessId]);

  return name;
}

/**
 * Fetches the business's current open/after-hours/closed status. Polls so the
 * header dot reflects crossing opening/closing times without a refresh.
 */
export function useBusinessStatus(): BusinessStatus | null {
  const { account } = useAuth();
  const [status, setStatus] = useState<BusinessStatus | null>(null);

  useEffect(() => {
    if (!account || account.type !== 'staff') return;
    let cancelled = false;
    const load = () => {
      apiFetch<{ name: string; status: BusinessStatus }>('/business/status')
        .then((s) => {
          if (!cancelled) setStatus(s.status);
        })
        .catch(() => {
          if (!cancelled) setStatus(null);
        });
    };
    load();
    // Re-check every 60s so the dot flips when hours change.
    const t = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [account]);

  return status;
}
