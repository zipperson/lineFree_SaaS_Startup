'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  createResource,
  deleteResource,
  listCatalogResources,
  updateResource,
} from '@/lib/catalog-api';
import { useBusinessName } from '@/lib/use-business';
import {
  Card,
  GhostButton,
  IconButton,
  PageHeader,
  PencilIcon,
  PrimaryButton,
  Reveal,
  TrashIcon,
} from '@/components/ui';
import type { CatalogResource, OpeningHoursRow } from '@/lib/types';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface FormState {
  name: string;
  capacity: string;
  durationMinutes: string;
  price: string;
  description: string;
}

interface DayRow {
  open: boolean;
  openTime: string;
  closeTime: string;
}

const EMPTY: FormState = {
  name: '',
  capacity: '1',
  durationMinutes: '60',
  price: '0',
  description: '',
};

// Default weekly hours: closed everywhere (staff opens the days they operate).
function emptyDayRows(): DayRow[] {
  return DAY_NAMES.map(() => ({
    open: false,
    openTime: '09:00',
    closeTime: '17:00',
  }));
}

function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function buildDayRows(hours: OpeningHoursRow[]): DayRow[] {
  const byDay = new Map<number, OpeningHoursRow>();
  for (const h of hours) byDay.set(h.dayOfWeek, h);
  return DAY_NAMES.map((_, day) => {
    const h = byDay.get(day);
    return h
      ? {
          open: true,
          openTime: minutesToTime(h.openMinute),
          closeTime: minutesToTime(h.closeMinute),
        }
      : { open: false, openTime: '09:00', closeTime: '17:00' };
  });
}

function fmtPrice(price: number): string {
  return price > 0 ? `₱${price.toLocaleString()}` : 'Free';
}

export default function ReservationsManagerPage() {
  const businessName = useBusinessName();
  const [resources, setResources] = useState<CatalogResource[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [dayRows, setDayRows] = useState<DayRow[]>(emptyDayRows());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    listCatalogResources()
      .then(setResources)
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : 'Failed to load reservations',
        ),
      );
  }

  useEffect(() => {
    load();
  }, []);

  function resetForm() {
    setForm(EMPTY);
    setDayRows(emptyDayRows());
    setEditingId(null);
  }

  function startEdit(r: CatalogResource) {
    setEditingId(r.id);
    setForm({
      name: r.name,
      capacity: String(r.capacity),
      durationMinutes: String(r.slotMinutes),
      price: String(r.price),
      description: r.description ?? '',
    });
    setDayRows(buildDayRows(r.openingHours));
  }

  function setRow(day: number, patch: Partial<DayRow>) {
    setDayRows((rows) =>
      rows.map((r, i) => (i === day ? { ...r, ...patch } : r)),
    );
  }

  // Build the openingHours payload from the day rows (validates ranges).
  function buildHours(): OpeningHoursRow[] | null {
    const hours: OpeningHoursRow[] = [];
    for (let day = 0; day < dayRows.length; day++) {
      const row = dayRows[day];
      if (!row.open) continue;
      const openMinute = timeToMinutes(row.openTime);
      const closeMinute = timeToMinutes(row.closeTime);
      if (closeMinute <= openMinute) {
        setError(`${DAY_NAMES[day]}: closing time must be after opening time.`);
        return null;
      }
      hours.push({ dayOfWeek: day, openMinute, closeMinute });
    }
    return hours;
  }

  async function submit() {
    if (!form.name.trim()) {
      setError('Reservation name is required');
      return;
    }
    const openingHours = buildHours();
    if (openingHours === null) return; // validation error set
    setBusy(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      capacity: Number(form.capacity) || 1,
      slotMinutes: Number(form.durationMinutes) || 60,
      price: Number(form.price) || 0,
      openingHours,
    };
    try {
      if (editingId) {
        await updateResource(editingId, payload);
      } else {
        await createResource(payload);
      }
      resetForm();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to save');
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: CatalogResource) {
    if (!confirm(`Remove "${r.name}"? It will no longer be bookable.`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteResource(r.id);
      if (editingId === r.id) resetForm();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to remove');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservations Manager"
        subtitle="Create, edit, and organize the resources customers can book."
        businessName={businessName ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* Add / edit form */}
        <Reveal index={0}>
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">
            {editingId ? 'Edit Reservation' : 'Add New Reservation'}
          </h2>
          <div className="mt-4 space-y-3">
            <Field label="Name">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Court 1"
                className={inputCls}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Available Count">
                <input
                  type="number"
                  min={1}
                  value={form.capacity}
                  onChange={(e) =>
                    setForm({ ...form, capacity: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Duration (min)">
                <input
                  type="number"
                  min={1}
                  value={form.durationMinutes}
                  onChange={(e) =>
                    setForm({ ...form, durationMinutes: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Price (₱)">
              <input
                type="number"
                min={0}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Description">
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                rows={2}
                placeholder="Short description (optional)"
                className={inputCls}
              />
            </Field>

            {/* Operating hours for this bookable resource */}
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Operating Hours
              </label>
              <p className="mb-2 text-xs text-slate-400">
                Customers can only book within these times.
              </p>
              <div className="space-y-1.5">
                {dayRows.map((row, day) => (
                  <div key={day} className="flex items-center gap-2">
                    <label className="flex w-28 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={row.open}
                        onChange={(e) =>
                          setRow(day, { open: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[var(--accent)]"
                      />
                      <span className="text-sm text-slate-700">
                        {DAY_NAMES[day].slice(0, 3)}
                      </span>
                    </label>
                    {row.open ? (
                      <div className="flex items-center gap-1 text-sm">
                        <input
                          type="time"
                          value={row.openTime}
                          onChange={(e) =>
                            setRow(day, { openTime: e.target.value })
                          }
                          className="rounded-lg border border-slate-300 px-2 py-1 outline-none focus:border-[var(--accent)]"
                        />
                        <span className="text-slate-400">–</span>
                        <input
                          type="time"
                          value={row.closeTime}
                          onChange={(e) =>
                            setRow(day, { closeTime: e.target.value })
                          }
                          className="rounded-lg border border-slate-300 px-2 py-1 outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    ) : (
                      <span className="text-sm text-slate-400">Closed</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <PrimaryButton disabled={busy} onClick={submit}>
              {editingId ? 'Save Changes' : 'Add Reservation'}
            </PrimaryButton>
            {editingId && (
              <GhostButton onClick={resetForm} disabled={busy}>
                Cancel
              </GhostButton>
            )}
          </div>
        </Card>
        </Reveal>

        {/* Existing resources */}
        <Reveal index={1}>
        <Card>
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
            Existing Reservations ({resources.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                  <th className="pb-2">Name</th>
                  <th className="pb-2">Available</th>
                  <th className="pb-2">Duration</th>
                  <th className="pb-2">Price</th>
                  <th className="pb-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((r) => (
                  <tr key={r.id} className="border-b border-slate-50">
                    <td className="py-3">
                      <p className="font-medium text-slate-900">{r.name}</p>
                      {r.description && (
                        <p className="text-xs text-slate-400">
                          {r.description}
                        </p>
                      )}
                      {r.openingHours.length === 0 && (
                        <p className="text-xs text-amber-600">
                          No operating hours set — not bookable yet.
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-slate-500">{r.capacity}</td>
                    <td className="py-3 text-slate-500">{r.slotMinutes} min</td>
                    <td className="py-3 text-slate-500">{fmtPrice(r.price)}</td>
                    <td className="py-3">
                      <div className="flex justify-end gap-1">
                        <IconButton
                          label="Edit"
                          disabled={busy}
                          onClick={() => startEdit(r)}
                        >
                          <PencilIcon />
                        </IconButton>
                        <IconButton
                          label="Delete"
                          tone="danger"
                          disabled={busy}
                          onClick={() => remove(r)}
                        >
                          <TrashIcon />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
                {resources.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No bookable resources yet. Add one to get started.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
        </Reveal>
      </div>
    </div>
  );
}

const inputCls =
  'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
    </div>
  );
}
