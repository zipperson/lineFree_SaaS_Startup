'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { apiFetch } from '@/lib/api';
import type { BusinessReservation, LiveCounts } from '@/lib/types';

interface NavLeaf {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
}
interface NavChild {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
}
interface NavGroup {
  label: string;
  icon: ReactNode;
  basePath: string; // group is "active" when the path starts with this
  href?: string; // optional overview page for the group header
  children: NavChild[];
}
type NavItem = NavLeaf | NavGroup;

function isGroup(i: NavItem): i is NavGroup {
  return (i as NavGroup).children !== undefined;
}

const COLLAPSED_KEY = 'lf_sidebar_collapsed';
const EXPANDED_KEY = 'lf_sidebar_expanded';

export function Sidebar({
  mobileOpen = false,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const { account, logout } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();
  const pathname = usePathname();
  const isOwner = account?.role === 'OWNER';

  // Icon-rail collapse (desktop only), persisted.
  const [collapsed, setCollapsed] = useState(false);
  // Which tree groups are expanded, persisted by group label.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);

  // Live pending counts for the nav badges.
  const [waitingCount, setWaitingCount] = useState(0);
  const [pendingReservations, setPendingReservations] = useState(0);

  useEffect(() => {
    if (!account || account.type !== 'staff') return;
    let cancelled = false;
    const load = () => {
      void apiFetch<LiveCounts>('/analytics/live')
        .then((c) => {
          if (!cancelled) setWaitingCount(c.waitingNow ?? 0);
        })
        .catch(() => {});
      void apiFetch<BusinessReservation[]>('/business/reservations')
        .then((rs) => {
          if (!cancelled) {
            setPendingReservations(
              rs.filter((r) => r.status === 'PENDING').length,
            );
          }
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 8000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [account]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === '1');
      const raw = window.localStorage.getItem(EXPANDED_KEY);
      if (raw) setExpanded(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      // ignore unavailable/corrupt storage
    }
    setHydrated(true);
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try {
        window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const toggleGroup = useCallback((label: string, fallbackOpen: boolean) => {
    setExpanded((prev) => {
      const current = prev[label] ?? fallbackOpen;
      const next = { ...prev, [label]: !current };
      try {
        window.localStorage.setItem(EXPANDED_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const nav: NavItem[] = [
    {
      label: 'Live Dashboard',
      icon: <IconLive />,
      basePath: '/dashboard/live',
      href: '/dashboard/live',
      children: [
        {
          href: '/dashboard/live/queues',
          label: 'Live Queues',
          icon: <IconList />,
          badge: waitingCount,
        },
        {
          href: '/dashboard/live/reservations',
          label: 'Live Reservations',
          icon: <IconList />,
          badge: pendingReservations,
        },
      ],
    },
    {
      label: 'Services Manager',
      icon: <IconServices />,
      basePath: '/dashboard/services',
      href: '/dashboard/services',
      children: [
        {
          href: '/dashboard/services/services',
          label: 'Services',
          icon: <IconServices />,
        },
        {
          href: '/dashboard/services/reservations',
          label: 'Reservations',
          icon: <IconServices />,
        },
      ],
    },
    ...(isOwner
      ? [
          {
            href: '/dashboard/business',
            label: 'Business Profile',
            icon: <IconBusiness />,
          },
          {
            href: '/dashboard/complaints',
            label: 'Complaints',
            icon: <IconComplaints />,
          },
        ]
      : []),
    {
      href: '/dashboard/statistics',
      label: 'Daily Statistics',
      icon: <IconStats />,
    },
  ];

  // When collapsed to the icon rail, groups render as icon-only links.
  const railMode = collapsed;

  return (
    <>
      {/* Backdrop (mobile only, when drawer is open) */}
      <div
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/40 transition-opacity lg:hidden ${
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col bg-[var(--sidebar)] text-slate-300 transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${railMode ? 'w-64 lg:w-[72px]' : 'w-64'}`}
      >
        {/* In rail mode the expand button sits ABOVE the logo so the logo
            keeps the same vertical position whether expanded or collapsed. */}
        {railMode && (
          <div className="hidden pt-3 lg:flex lg:justify-center">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <IconExpand />
            </button>
          </div>
        )}

        {/* Logo + collapse toggle */}
        <div
          className={`flex items-center gap-2 py-5 ${
            railMode ? 'px-4 lg:justify-center' : 'px-6'
          }`}
        >
          {/* Logo + name link to the Live Dashboard */}
          <Link
            href="/dashboard/live"
            onClick={onClose}
            className="flex items-center gap-2 rounded-lg transition hover:opacity-90"
            title="Go to Live Dashboard"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
              <Image
                src="/logo.png"
                alt="LineFree"
                width={36}
                height={36}
                className="h-9 w-9 object-contain"
                priority
              />
            </span>
            <span
              className={`text-lg font-bold text-white ${
                railMode ? 'lg:hidden' : ''
              }`}
            >
              LineFree
            </span>
          </Link>
          {/* Desktop-only rail toggle (collapse) */}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`ml-auto hidden h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white lg:flex ${
              railMode ? 'lg:hidden' : ''
            }`}
          >
            <IconCollapse />
          </button>
        </div>

        {/* Nav tree */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {nav.map((item) =>
            isGroup(item) ? (
              <NavGroupBlock
                key={item.label}
                group={item}
                pathname={pathname}
                rail={railMode}
                // Default: expanded when the group contains the active route.
                open={
                  expanded[item.label] ?? pathname.startsWith(item.basePath)
                }
                onToggle={() =>
                  toggleGroup(item.label, pathname.startsWith(item.basePath))
                }
                onNavigate={onClose}
                hydrated={hydrated}
              />
            ) : (
              <NavLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={item.icon}
                rail={railMode}
                active={
                  pathname === item.href ||
                  pathname.startsWith(item.href + '/')
                }
                onNavigate={onClose}
              />
            ),
          )}
        </nav>

        {/* Theme toggle */}
        <div className="px-3 pb-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            title={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white ${
              railMode ? 'lg:justify-center' : ''
            }`}
          >
            <span className="text-slate-400">
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
            </span>
            <span className={railMode ? 'lg:hidden' : ''}>
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>

        {/* User footer */}
        <div className="border-t border-white/10 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-600 text-sm font-semibold text-white">
              {(account?.name ?? account?.email ?? '?')
                .slice(0, 1)
                .toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${railMode ? 'lg:hidden' : ''}`}>
              <p className="truncate text-sm font-medium text-white">
                {account?.name ?? account?.email}
              </p>
              <p className="truncate text-xs text-slate-400">
                {roleLabel(account?.role)}
              </p>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              className={`text-slate-400 hover:text-white ${
                railMode ? 'lg:hidden' : ''
              }`}
              title="Sign out"
            >
              <IconLogout />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function roleLabel(role?: string): string {
  switch (role) {
    case 'OWNER':
      return 'Owner';
    case 'MANAGER':
      return 'Manager';
    default:
      return 'Staff';
  }
}

/** A collapsible tree group: clickable header + chevron + indented children. */
function NavGroupBlock({
  group,
  pathname,
  open,
  onToggle,
  onNavigate,
  rail,
  hydrated,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
  rail: boolean;
  hydrated: boolean;
}) {
  const groupActive = pathname.startsWith(group.basePath);

  // In rail mode the group collapses to a single icon linking to its overview.
  if (rail) {
    return (
      <Link
        href={group.href ?? group.children[0].href}
        onClick={onNavigate}
        title={group.label}
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition lg:justify-center ${
          groupActive
            ? 'bg-[var(--sidebar-active)] text-white'
            : 'text-slate-300 hover:bg-white/5 hover:text-white'
        }`}
      >
        <span
          className={groupActive ? 'text-[var(--accent)]' : 'text-slate-400'}
        >
          {group.icon}
        </span>
        <span className="lg:hidden">{group.label}</span>
      </Link>
    );
  }

  return (
    <div>
      <div
        className={`flex items-center rounded-lg ${
          groupActive ? 'text-white' : 'text-slate-300'
        }`}
      >
        {/* Header navigates to the group's overview page */}
        <Link
          href={group.href ?? group.children[0].href}
          onClick={onNavigate}
          className={`flex flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-white/5 hover:text-white ${
            pathname === group.href
              ? 'bg-[var(--sidebar-active)] text-white'
              : ''
          }`}
        >
          <span
            className={groupActive ? 'text-[var(--accent)]' : 'text-slate-400'}
          >
            {group.icon}
          </span>
          {group.label}
        </Link>
        {/* Chevron toggles the subtree */}
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${group.label}`}
          aria-expanded={open}
          className="mr-1 flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <IconChevron open={open} />
        </button>
      </div>

      {/* Children: hidden until hydrated to avoid a flash of the wrong state */}
      {open && hydrated && (
        <div className="mt-1 space-y-1 border-l border-white/10 pl-3 ml-4">
          {group.children.map((c) => (
            <NavLink
              key={c.href}
              href={c.href}
              label={c.label}
              icon={c.icon}
              badge={c.badge}
              active={
                pathname === c.href || pathname.startsWith(c.href + '/')
              }
              small
              onNavigate={onNavigate}
              rail={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NavLink({
  href,
  label,
  icon,
  active,
  small,
  onNavigate,
  rail,
  badge,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  small?: boolean;
  onNavigate?: () => void;
  rail?: boolean;
  badge?: number;
}) {
  const showBadge = typeof badge === 'number' && badge > 0;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={rail ? label : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 ${
        small ? 'text-[13px]' : 'text-sm font-medium'
      } transition duration-100 active:scale-[0.98] ${rail ? 'lg:justify-center' : ''} ${
        active
          ? 'bg-[var(--sidebar-active)] text-white'
          : 'text-slate-300 hover:bg-white/5 hover:text-white'
      }`}
    >
      <span
        className={`relative ${active ? 'text-[var(--accent)]' : 'text-slate-400'}`}
      >
        {icon}
        {/* In rail mode the label is hidden, so show a dot on the icon. */}
        {showBadge && rail && (
          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[var(--accent)]" />
        )}
      </span>
      <span className={rail ? 'lg:hidden' : ''}>{label}</span>
      {showBadge && !rail && (
        <span className="ml-auto inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-semibold text-white">
          {badge}
        </span>
      )}
    </Link>
  );
}

/* ---- icons (inline, 18px) ---- */
const sv = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};
function IconChevron({ open }: { open: boolean }) {
  return (
    <svg
      {...sv}
      width="16"
      height="16"
      className={`transition-transform ${open ? 'rotate-90' : ''}`}
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}
function IconCollapse() {
  return (
    <svg {...sv} width="16" height="16">
      <polyline points="11 17 6 12 11 7" />
      <polyline points="18 17 13 12 18 7" />
    </svg>
  );
}
function IconExpand() {
  return (
    <svg {...sv} width="16" height="16">
      <polyline points="13 17 18 12 13 7" />
      <polyline points="6 17 11 12 6 7" />
    </svg>
  );
}
function IconLive() {
  return (
    <svg {...sv}>
      <path d="M3 3v18h18" />
      <path d="M7 14l3-3 3 3 5-6" />
    </svg>
  );
}
function IconList() {
  return (
    <svg {...sv}>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <circle cx="3.5" cy="6" r="1" />
      <circle cx="3.5" cy="12" r="1" />
      <circle cx="3.5" cy="18" r="1" />
    </svg>
  );
}
function IconServices() {
  return (
    <svg {...sv}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
function IconBusiness() {
  return (
    <svg {...sv}>
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21v-6h6v6" />
    </svg>
  );
}
function IconComplaints() {
  return (
    <svg {...sv}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function IconStats() {
  return (
    <svg {...sv}>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  );
}
function IconMoon() {
  return (
    <svg {...sv}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}
function IconSun() {
  return (
    <svg {...sv}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
function IconLogout() {
  return (
    <svg {...sv} width="16" height="16">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
