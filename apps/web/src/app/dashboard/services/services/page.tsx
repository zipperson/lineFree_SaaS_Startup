'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  createService,
  deleteService,
  listServices,
  updateService,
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
import type { Service } from '@/lib/types';

interface FormState {
  name: string;
  durationMinutes: string;
  price: string;
  description: string;
}

const EMPTY: FormState = {
  name: '',
  durationMinutes: '15',
  price: '0',
  description: '',
};

function fmtPrice(price: number): string {
  return price > 0 ? `₱${price.toLocaleString()}` : 'Free';
}

/** Render a minutes value as hours + minutes (e.g. 90 -> "1h 30m"). */
function fmtDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export default function ServicesPage() {
  const businessName = useBusinessName();
  const [services, setServices] = useState<Service[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    listServices()
      .then(setServices)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load services'),
      );
  }

  useEffect(() => {
    load();
  }, []);

  function resetForm() {
    setForm(EMPTY);
    setEditingId(null);
  }

  function startEdit(s: Service) {
    setEditingId(s.id);
    setForm({
      name: s.name,
      durationMinutes: String(s.durationMinutes),
      price: String(s.price),
      description: s.description ?? '',
    });
  }

  async function submit() {
    if (!form.name.trim()) {
      setError('Service name is required');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      durationMinutes: Number(form.durationMinutes) || 15,
      price: Number(form.price) || 0,
    };
    try {
      if (editingId) {
        await updateService(editingId, payload);
      } else {
        await createService(payload);
      }
      resetForm();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to save service');
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Service) {
    if (!confirm(`Remove "${s.name}"? It will no longer be available.`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteService(s.id);
      if (editingId === s.id) resetForm();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to remove service');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Services Manager"
        subtitle="Create, edit, and organize services available for customer ticketing."
        businessName={businessName ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Add / edit form */}
        <Reveal index={0}>
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">
            {editingId ? 'Edit Service' : 'Add New Service'}
          </h2>
          <div className="mt-4 space-y-3">
            <Field label="Service Name">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Consultation"
                className={inputCls}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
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
                {Number(form.durationMinutes) >= 60 && (
                  <p className="mt-1 text-xs text-slate-400">
                    = {fmtDuration(Number(form.durationMinutes) || 0)}
                  </p>
                )}
              </Field>
              <Field label="Price (₱)">
                <input
                  type="number"
                  min={0}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Description">
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                rows={3}
                placeholder="Short description (optional)"
                className={inputCls}
              />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <PrimaryButton disabled={busy} onClick={submit}>
              {editingId ? 'Save Changes' : 'Add Service'}
            </PrimaryButton>
            {editingId && (
              <GhostButton onClick={resetForm} disabled={busy}>
                Cancel
              </GhostButton>
            )}
          </div>
        </Card>
        </Reveal>

        {/* Existing services */}
        <Reveal index={1}>
        <Card>
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
            Existing Services ({services.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                  <th className="pb-2">Name</th>
                  <th className="pb-2">Duration</th>
                  <th className="pb-2">Price</th>
                  <th className="pb-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.id} className="border-b border-slate-50">
                    <td className="py-3">
                      <p className="font-medium text-slate-900">{s.name}</p>
                      {s.description && (
                        <p className="text-xs text-slate-400">
                          {s.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-slate-500">
                      {fmtDuration(s.durationMinutes)}
                    </td>
                    <td className="py-3 text-slate-500">{fmtPrice(s.price)}</td>
                    <td className="py-3">
                      <div className="flex justify-end gap-1">
                        <IconButton
                          label="Edit"
                          disabled={busy}
                          onClick={() => startEdit(s)}
                        >
                          <PencilIcon />
                        </IconButton>
                        <IconButton
                          label="Delete"
                          tone="danger"
                          disabled={busy}
                          onClick={() => remove(s)}
                        >
                          <TrashIcon />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
                {services.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      No services yet. Add one to get started.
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
