'use client';

import { PageHeader } from '@/components/ui';
import { useOwnerGuard } from '@/lib/use-owner-guard';

export default function BusinessProfilePage() {
  const isOwner = useOwnerGuard();
  if (!isOwner) return null;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Profile"
        subtitle="Update your business hours, contact info, and branding details visible to customers."
      />
      <p className="text-sm text-slate-500">Coming next.</p>
    </div>
  );
}
