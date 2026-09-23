'use client';

import { PageHeader } from '@/components/ui';

export default function LiveReservationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Reservation Manager"
        subtitle="Manage reservations, see active reservations, see late reservations"
      />
      <p className="text-sm text-slate-500">Coming next.</p>
    </div>
  );
}
