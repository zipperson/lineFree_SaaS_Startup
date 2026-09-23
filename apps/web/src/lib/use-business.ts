'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { useAuth } from './auth-context';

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
