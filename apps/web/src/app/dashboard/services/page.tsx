'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { listCatalogResources, listServices } from '@/lib/catalog-api';
import { useBusinessName } from '@/lib/use-business';
import { Card, PageHeader, Reveal } from '@/components/ui';
import type { CatalogResource, Service } from '@/lib/types';

function fmtPrice(price: number): string {
  return price > 0 ? `₱${price.toLocaleString()}` : 'Free';
}

/**
 * Services Manager overview: shows existing services AND existing bookable
 * reservations side by side, each linking to its management sub-page.
 */
export default function ServicesOverviewPage() {
  const businessName = useBusinessName();
  const [services, setServices] = useState<Service[]>([]);
  const [resources, setResources] = useState<CatalogResource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    Promise.all([listServices(), listCatalogResources()])
      .then(([s, r]) => {
        setServices(s);
        setResources(r);
        setError(null);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load catalog'),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Services Manager"
        subtitle="Everything customers can queue for or book."
        businessName={businessName ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Summary */}
      <Reveal index={0} className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Services" value={`${services.length}`} />
        <StatCard label="Bookable reservations" value={`${resources.length}`} />
      </Reveal>

      <Reveal index={1} className="grid gap-6 lg:grid-cols-2">
        {/* Existing services */}
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Existing Services ({services.length})
            </h2>
            <Link
              href="/dashboard/services/services"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Manage services →
            </Link>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
          ) : services.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No services yet.{' '}
              <Link
                href="/dashboard/services/services"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Add one
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {services.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">
                      {s.name}
                    </p>
                    {s.description && (
                      <p className="truncate text-xs text-slate-400">
                        {s.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm text-slate-600">
                      {s.durationMinutes} min
                    </p>
                    <p className="text-xs text-slate-400">
                      {fmtPrice(s.price)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Existing reservations (bookable resources) */}
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Existing Reservations ({resources.length})
            </h2>
            <Link
              href="/dashboard/services/reservations"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Manage reservations →
            </Link>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm text-slate-400">Loading…</p>
          ) : resources.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No bookable resources yet.{' '}
              <Link
                href="/dashboard/services/reservations"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Add one
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {resources.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">
                      {r.name}
                    </p>
                    {r.openingHours.length === 0 ? (
                      <p className="text-xs text-amber-600">
                        No operating hours — not bookable yet
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Open {r.openingHours.length} day
                        {r.openingHours.length === 1 ? '' : 's'} a week
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm text-slate-600">
                      {r.slotMinutes} min · {r.capacity}x
                    </p>
                    <p className="text-xs text-slate-400">
                      {fmtPrice(r.price)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Reveal>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-slate-900">{value}</p>
    </Card>
  );
}
