'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { TicketDetailView } from '@/components/ticket-detail';
import { useBusinessName } from '@/lib/use-business';

/**
 * Dedicated full-page view of a single ticket, opened from the Live Dashboard.
 * Routes here instead of the Live Queues list so a queue/ticket link lands on
 * just that ticket.
 */
export default function TicketDetailPage({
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
        title="Ticket Detail Manager"
        subtitle="Review the status timeline, jot notes, and finalize checkout."
        businessName={businessName ?? undefined}
      />
      <TicketDetailView
        ticketId={id}
        backLabel="Back to dashboard"
        onBack={() => router.push('/dashboard/live')}
        onDone={() => router.push('/dashboard/live')}
      />
    </div>
  );
}
