'use client';

import { PageHeader } from '@/components/ui';
import { useOwnerGuard } from '@/lib/use-owner-guard';

export default function ComplaintsPage() {
  const isOwner = useOwnerGuard();
  if (!isOwner) return null;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Complaints"
        subtitle="Review and resolve complaints submitted by customers."
      />
      <p className="text-sm text-slate-500">Coming next.</p>
    </div>
  );
}
