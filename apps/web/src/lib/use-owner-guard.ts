'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from './auth-context';

/**
 * Redirects non-owner accounts away from an owner-only page.
 * Returns true once the current account is confirmed to be an owner.
 */
export function useOwnerGuard(): boolean {
  const { account, loading } = useAuth();
  const router = useRouter();
  const isOwner = account?.role === 'OWNER';

  useEffect(() => {
    if (!loading && account && !isOwner) {
      router.replace('/dashboard/live/queues');
    }
  }, [loading, account, isOwner, router]);

  return isOwner;
}
