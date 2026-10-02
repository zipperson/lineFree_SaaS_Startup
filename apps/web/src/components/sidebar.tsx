'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth-context';

interface NavLeaf {
  href: string;
  label: string;
  icon: ReactNode;
}
interface NavGroup {
  label: string;
  icon: ReactNode;
  basePath: string; // used to decide if the group is "active"/expanded
  children: { href: string; label: string; icon: ReactNode }[];
}
type NavItem = NavLeaf | NavGroup;

function isGroup(i: NavItem): i is NavGroup {
  return (i as NavGroup).children !== undefined;
}

export function Sidebar({
  mobileOpen = false,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const { account, logout } = useAuth();
  const pathname = usePathname();
  const isOwner = account?.role === 'OWNER';

  const nav: NavItem[] = [
    {
      label: 'Live Dashboard',
      icon: <IconLive />,
      basePath: '/dashboard/live',
      children: [
        { href: '/dashboard/live/queues', label: 'Live Queues', icon: <IconList /> },
        {
          href: '/dashboard/live/reservations',
          label: 'Live Reservations',
          icon: <IconList />,
        },
      ],
    },
    {
      label: 'Services Manager',
      icon: <IconServices />,
      basePath: '/dashboard/services',
      children: [
        { href: '/dashboard/services/services', label: 'Services', icon: <IconServices /> },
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
    { href: '/dashboard/statistics', label: 'Daily Statistics', icon: <IconStats /> },
  ];

  return (
    <>
      {/* Backdrop (mobile only, when drawer is open) */}
      <div
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/40 transition-opacity lg:hidden ${
          mobileOpen
            ? 'opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-[var(--sidebar)] text-slate-300 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Logo */}
        <div className="flex items-center gap-2 px-6 py-5">
          <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-white">
            <Image
              src="/logo.png"
              alt="LineFree"
              width={36}
              height={36}
              className="h-9 w-9 object-contain"
              priority
            />
          </span>
          <span className="text-lg font-bold text-white">LineFree</span>
        </div>

        {/* Nav */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {nav.map((item) =>
            isGroup(item) ? (
              <NavGroupBlock
                key={item.label}
                group={item}
                pathname={pathname}
                onNavigate={onClose}
              />
            ) : (
              <NavLink
                key={item.href}
                href={item.href}
                label={item.label}
                icon={item.icon}
                active={pathname === item.href || pathname.startsWith(item.href + '/')}
                onNavigate={onClose}
              />
            ),
          )}
        </nav>

      {/* User footer */}
      <div className="border-t border-white/10 px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-600 text-sm font-semibold text-white">
            {(account?.name ?? account?.email ?? '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">
              {account?.name ?? account?.email}
            </p>
            <p className="truncate text-xs text-slate-400">
              {account?.role === 'OWNER' ? 'Owner' : 'Staff'}
            </p>
          </div>
          <button
            onClick={logout}
            aria-label="Sign out"
            className="text-slate-400 hover:text-white"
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

function NavGroupBlock({
  group,
  pathname,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  onNavigate?: () => void;
}) {
  const groupActive = pathname.startsWith(group.basePath);
  return (
    <div>
      <div
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
          groupActive ? 'text-white' : 'text-slate-300'
        }`}
      >
        <span className="text-slate-400">{group.icon}</span>
        {group.label}
      </div>
      <div className="mt-1 space-y-1 pl-4">
        {group.children.map((c) => (
          <NavLink
            key={c.href}
            href={c.href}
            label={c.label}
            icon={c.icon}
            active={pathname === c.href || pathname.startsWith(c.href + '/')}
            small
            onNavigate={onNavigate}
          />
        ))}
      </div>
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
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  small?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 ${
        small ? 'text-[13px]' : 'text-sm font-medium'
      } transition ${
        active
          ? 'bg-[var(--sidebar-active)] text-white'
          : 'text-slate-300 hover:bg-white/5 hover:text-white'
      }`}
    >
      <span className={active ? 'text-[var(--accent)]' : 'text-slate-400'}>
        {icon}
      </span>
      {label}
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
function IconLogout() {
  return (
    <svg {...sv} width="16" height="16">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
