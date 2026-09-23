'use client';

import { PageHeader } from '@/components/ui';

export default function LiveQueuesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Queue Manager"
        subtitle="Manage walk-in tickets, monitor customer wait times, and call tickets in real-time."
      />
      <p className="text-sm text-slate-500">Coming next.</p>
    </div>
  );
}
