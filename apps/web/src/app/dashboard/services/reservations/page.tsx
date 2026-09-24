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
  TrashIcon,
} from '@/components/ui';
import type { CatalogResource } from '@/lib/types';

interface FormState {
  name: string;
  capacity: string;
  slotMinutes: string;
  price: string;
  description: string;
}

const EMPTY: FormState = {
  name: '',
  capacity: '1',
  slotMinutes: '60',
  price: '0',
  description: '',
};

function fmtPrice(price: number): string {
  return price > 0 ? `₱${price.toLocaleString()}` : 'Free';
}

export default function ReservationsManagerPage() {
  const businessName = useBusinessName();
  const [resources, setResources] = useState<CatalogResource[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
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
    setEditingId(null);
  }

  function startEdit(r: CatalogResource) {
    setEditingId(r.id);
    setForm({
      name: r.name,
      capacity: String(r.capacity),
      slotMinutes: String(r.slotMinutes),
      price: String(r.price),
      description: r.description ?? '',
    });
  }

  async function submit() {
    if (!form.name.trim()) {
      setError('Reservation name is required');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      capacity: Number(form.capacity) || 1,
      slotMinutes: Number(form.slotMinutes) || 60,
      price: Number(form.price) || 0,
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

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Add / edit form */}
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
              <Field label="Slot (min)">
                <input
                  type="number"
                  min={5}
                  value={form.slotMinutes}
                  onChange={(e) =>
                    setForm({ ...form, slotMinutes: e.target.value })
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
                rows={3}
                placeholder="Short description (optional)"
                className={inputCls}
              />
            </Field>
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
          {editingId && (
            <p className="mt-3 text-xs text-slate-400">
              Operating hours for this resource are managed in Business Profile.
            </p>
          )}
        </Card>

        {/* Existing resources */}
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
                  <th className="pb-2">Slot</th>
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
