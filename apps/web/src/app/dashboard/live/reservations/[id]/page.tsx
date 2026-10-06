'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { ReservationDetailView } from '@/components/reservation-detail';
import { useBusinessName } from '@/lib/use-business';

/**
 * Dedicated full-page view of a single reservation, opened from the Live
 * Dashboard. Routes here instead of the Live Reservations list.
 */
export default function ReservationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const businessName = useBusinessName();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservation Detail"
        subtitle="Review the booking and update its status."
        businessName={businessName ?? undefined}
      />
      <ReservationDetailView
        reservationId={id}
        backLabel="Back to dashboard"
        onBack={() => router.push('/dashboard/live')}
        onDone={() => router.push('/dashboard/live')}
      />
    </div>
  );
}
