'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useOwnerGuard } from '@/lib/use-owner-guard';
import {
  getBusinessProfile,
  setBusinessClosed,
  updateBusinessHours,
  updateBusinessProfile,
} from '@/lib/business-api';
import {
  Card,
  GhostButton,
  PageHeader,
  PrimaryButton,
  Reveal,
} from '@/components/ui';
import { BusinessLinkCard } from '@/components/business-link-card';
import { useToast } from '@/lib/toast';
import type { BusinessProfile } from '@/lib/types';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface InfoForm {
  name: string;
  description: string;
  address: string;
  phone: string;
  logoUrl: string;
}

// A per-day editable row. `open` toggles whether the business is open that day.
interface DayRow {
  open: boolean;
  openTime: string; // "HH:MM"
  closeTime: string;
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

function buildDayRows(
  hours: { dayOfWeek: number; openMinute: number; closeMinute: number }[],
): DayRow[] {
  const byDay = new Map<number, (typeof hours)[number]>();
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

export default function BusinessProfilePage() {
  const isOwner = useOwnerGuard();
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [info, setInfo] = useState<InfoForm | null>(null);
  const [dayRows, setDayRows] = useState<DayRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingInfo, setSavingInfo] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const [togglingClosed, setTogglingClosed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const toast = useToast();

  function applyProfile(p: BusinessProfile) {
    setProfile(p);
    setInfo({
      name: p.name ?? '',
      description: p.description ?? '',
      address: p.address ?? '',
      phone: p.phone ?? '',
      logoUrl: p.logoUrl ?? '',
    });
    setDayRows(buildDayRows(p.hours ?? []));
  }

  function loadProfile() {
    getBusinessProfile()
      .then(applyProfile)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load profile'),
      );
  }

  useEffect(() => {
    if (!isOwner) return;
    loadProfile();
  }, [isOwner]);

  if (!isOwner || !info) return null;

  async function saveInfo() {
    if (!info) return;
    if (!info.name.trim()) {
      setError('Business name is required');
      return;
    }
    setSavingInfo(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateBusinessProfile({
        name: info.name.trim(),
        description: info.description.trim(),
        address: info.address.trim(),
        phone: info.phone.trim(),
        logoUrl: info.logoUrl.trim(),
      });
      setProfile(updated);
      setNotice('Business info saved.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to save info');
    } finally {
      setSavingInfo(false);
    }
  }

  async function toggleClosed(closed: boolean) {
    setTogglingClosed(true);
    setError(null);
    try {
      const updated = await setBusinessClosed(closed);
      setProfile(updated);
      toast.success(
        closed ? 'Business marked as temporarily closed.' : 'Business reopened.',
      );
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to update status';
      setError(msg);
      toast.error(msg);
    } finally {
      setTogglingClosed(false);
    }
  }

  function discardInfo() {
    if (!profile) return;
    setInfo({
      name: profile.name ?? '',
      description: profile.description ?? '',
      address: profile.address ?? '',
      phone: profile.phone ?? '',
      logoUrl: profile.logoUrl ?? '',
    });
    setNotice(null);
    setError(null);
  }

  async function saveHours() {
    // Validate open days have close > open.
    const hours: { dayOfWeek: number; openMinute: number; closeMinute: number }[] =
      [];
    for (let day = 0; day < dayRows.length; day++) {
      const row = dayRows[day];
      if (!row.open) continue;
      const openMinute = timeToMinutes(row.openTime);
      const closeMinute = timeToMinutes(row.closeTime);
      if (closeMinute <= openMinute) {
        setError(`${DAY_NAMES[day]}: closing time must be after opening time.`);
        return;
      }
      hours.push({ dayOfWeek: day, openMinute, closeMinute });
    }
    setSavingHours(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateBusinessHours(hours);
      applyProfile(updated);
      setNotice('Operating hours saved.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to save hours');
    } finally {
      setSavingHours(false);
    }
  }

  function setRow(day: number, patch: Partial<DayRow>) {
    setDayRows((rows) =>
      rows.map((r, i) => (i === day ? { ...r, ...patch } : r)),
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Profile"
        subtitle="Update your business info, operating hours, and branding."
        businessName={profile?.name ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      {/* Shareable public link */}
      {profile?.slug && (
        <Reveal index={0}>
          <BusinessLinkCard slug={profile.slug} verified={profile.verified} />
        </Reveal>
      )}

      {/* General info */}
      <Reveal index={1}>
      <Card>
        <h2 className="text-lg font-semibold text-slate-900">General Info</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-[120px_1fr]">
          {/* Logo */}
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 text-slate-400">
              {info.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={info.logoUrl}
                  alt="Business logo"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-slate-300">
                  {info.name.charAt(0).toUpperCase() || '?'}
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400">Logo &amp; thumbnail</span>
          </div>

          <div className="space-y-3">
            <Field label="Business Name">
              <input
                value={info.name}
                onChange={(e) => setInfo({ ...info, name: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Logo / Thumbnail Image URL">
              <input
                value={info.logoUrl}
                onChange={(e) => setInfo({ ...info, logoUrl: e.target.value })}
                placeholder="https://…"
                className={inputCls}
              />
              <p className="mt-1 text-xs text-slate-400">
                This image is also used as your business thumbnail that
                customers see in the app.
              </p>
            </Field>
            <Field label="Description">
              <textarea
                value={info.description}
                onChange={(e) =>
                  setInfo({ ...info, description: e.target.value })
                }
                rows={3}
                className={inputCls}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Address">
                <input
                  value={info.address}
                  onChange={(e) =>
                    setInfo({ ...info, address: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Phone">
                <input
                  value={info.phone}
                  inputMode="tel"
                  onChange={(e) =>
                    setInfo({
                      ...info,
                      phone: e.target.value.replace(/[^0-9+\s()-]/g, ''),
                    })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <GhostButton onClick={discardInfo} disabled={savingInfo}>
            Discard
          </GhostButton>
          <PrimaryButton onClick={saveInfo} disabled={savingInfo}>
            {savingInfo ? 'Saving…' : 'Save Settings'}
          </PrimaryButton>
        </div>
      </Card>
      </Reveal>

      {/* Availability (temporary close) */}
      <Reveal index={2}>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Availability
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {profile?.manuallyClosed
                ? 'Your business is temporarily closed and shows as Closed to customers, regardless of hours.'
                : 'Your business follows its operating hours. Temporarily close it to override and show as Closed.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
                profile?.manuallyClosed
                  ? 'bg-red-50 text-red-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  profile?.manuallyClosed ? 'bg-red-400' : 'bg-emerald-400'
                }`}
              />
              {profile?.manuallyClosed ? 'Closed' : 'Following hours'}
            </span>
            {profile?.manuallyClosed ? (
              <PrimaryButton
                disabled={togglingClosed}
                onClick={() => toggleClosed(false)}
              >
                {togglingClosed ? 'Reopening…' : 'Reopen business'}
              </PrimaryButton>
            ) : (
              <GhostButton
                tone="danger"
                disabled={togglingClosed}
                onClick={() => toggleClosed(true)}
              >
                {togglingClosed ? 'Closing…' : 'Temporarily close'}
              </GhostButton>
            )}
          </div>
        </div>
      </Card>
      </Reveal>

      {/* Business operating hours */}
      <Reveal index={3}>
      <Card>
        <h2 className="text-lg font-semibold text-slate-900">
          Operating Hours
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Your business&apos;s weekly hours, shown to customers. Per-resource
          booking hours are set in the Reservations Manager.
        </p>
        <div className="mt-4 space-y-2">
          {dayRows.map((row, day) => (
            <div
              key={day}
              className="flex flex-wrap items-center gap-3 border-b border-slate-50 py-2"
            >
              <label className="flex w-40 items-center gap-2">
                <input
                  type="checkbox"
                  checked={row.open}
                  onChange={(e) => setRow(day, { open: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-[var(--accent)]"
                />
                <span className="text-sm font-medium text-slate-700">
                  {DAY_NAMES[day]}
                </span>
              </label>
              {row.open ? (
                <div className="flex items-center gap-2 text-sm">
                  <input
                    type="time"
                    value={row.openTime}
                    onChange={(e) => setRow(day, { openTime: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2 py-1 outline-none focus:border-[var(--accent)]"
                  />
                  <span className="text-slate-400">to</span>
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
        <div className="mt-4 flex justify-end">
          <PrimaryButton onClick={saveHours} disabled={savingHours}>
            {savingHours ? 'Saving…' : 'Save Hours'}
          </PrimaryButton>
        </div>
      </Card>
      </Reveal>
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
