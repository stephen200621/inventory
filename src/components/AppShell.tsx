'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/types/database';
import type { TopBarMetrics } from '@/lib/metrics';
import {
  Barcode,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  Search,
  Users,
  X,
} from 'lucide-react';

interface SidebarNavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  matchPrefixes: string[];
  adminOnly?: boolean;
}

const PRIMARY_NAV: SidebarNavItem[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    matchPrefixes: ['/dashboard', '/admin'],
    adminOnly: true,
  },
  {
    href: '/inventory',
    label: 'Inventory',
    icon: Boxes,
    matchPrefixes: ['/inventory'],
  },
  {
    href: '/scan',
    label: 'Scanner',
    icon: QrCode,
    matchPrefixes: ['/scan'],
  },
  {
    href: '/labels',
    label: 'Labels',
    icon: Barcode,
    matchPrefixes: ['/labels', '/barcodes'],
  },
];

const ADMIN_NAV: SidebarNavItem[] = [
  {
    href: '/products',
    label: 'Products',
    icon: Package,
    matchPrefixes: ['/products', '/admin/products'],
    adminOnly: true,
  },
  {
    href: '/admin/users',
    label: 'Team',
    icon: Users,
    matchPrefixes: ['/admin/users'],
    adminOnly: true,
  },
  {
    href: '/admin/logs',
    label: 'Audit Logs',
    icon: ClipboardList,
    matchPrefixes: ['/admin/logs'],
    adminOnly: true,
  },
];

export default function AppShell({
  profile,
  metrics,
  children,
}: {
  profile: Profile;
  metrics: TopBarMetrics;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [quickSearch, setQuickSearch] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isAdmin = profile.role === 'admin';
  const primaryItems = PRIMARY_NAV.filter((item) => !item.adminOnly || isAdmin);
  const adminItems = isAdmin ? ADMIN_NAV : [];

  function isActive(item: SidebarNavItem): boolean {
    if (item.href === '/dashboard') {
      return pathname === '/dashboard' || pathname === '/admin';
    }
    return item.matchPrefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = quickSearch.trim();
    router.push(q ? `/inventory?q=${encodeURIComponent(q)}` : '/inventory');
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.replace('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  function renderNavLink(item: SidebarNavItem, isCompact: boolean) {
    const Icon = item.icon;
    const active = isActive(item);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileDrawerOpen(false)}
        title={isCompact ? item.label : undefined}
        className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition ${
          isCompact ? 'justify-center' : ''
        } ${
          active
            ? 'bg-[#FCEFD9] text-[#B45309] shadow-[0_1px_2px_rgba(28,25,23,0.06)]'
            : 'text-[#78716C] hover:bg-[#FFFDF9]/75 hover:text-[#1C1917]'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 transition ${
            active ? 'text-[#B45309]' : 'text-[#78716C] group-hover:text-[#1C1917]'
          }`}
        />
        {!isCompact && <span className="truncate flex-1">{item.label}</span>}
        {active && !isCompact && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[#B45309] shrink-0"
          />
        )}
      </Link>
    );
  }

  return (
    <div className="min-h-screen flex text-[#1C1917]">
      {/* Desktop Collapsible Translucent Ivory Sidebar */}
      <aside
        className={`no-print print:hidden hidden lg:flex flex-col sticky top-0 h-screen shrink-0 bg-[#FAF7F2]/72 backdrop-blur-xl border-r border-[#D8CFC2]/70 transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[76px]' : 'w-60'
        }`}
      >
        {/* Top Logo & Collapse Toggle */}
        <div className="h-16 px-4 border-b border-[#D8CFC2]/70 flex items-center justify-between gap-2">
          <Link
            href={isAdmin ? '/dashboard' : '/inventory'}
            className={`flex items-center gap-2.5 min-w-0 ${
              collapsed ? 'justify-center mx-auto' : ''
            }`}
          >
            <span className="h-9 w-9 shrink-0 rounded-xl bg-[#18181B] text-[#FAF8F5] flex items-center justify-center font-bold text-xs tracking-tight shadow-sm">
              SP
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-bold text-base tracking-tight text-[#1C1917] block leading-none">
                  StockPulse
                </span>
                <span className="text-[10px] font-medium text-[#78716C] tracking-wide">
                  Editorial Studio
                </span>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#FFFDF9]/75 transition"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-2 pt-2.5 flex justify-center">
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#FFFDF9]/75 transition"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto py-5 px-3 space-y-6">
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#78716C]">
                Workspace
              </p>
            )}
            {primaryItems.map((item) => renderNavLink(item, collapsed))}
          </div>

          {adminItems.length > 0 && (
            <div className="space-y-1 pt-4 border-t border-[#D8CFC2]/65">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#78716C]">
                  Administration
                </p>
              )}
              {adminItems.map((item) => renderNavLink(item, collapsed))}
            </div>
          )}
        </div>

        {/* Pinned User Badge & Sign Out */}
        <div className="p-3 border-t border-[#D8CFC2]/70 space-y-2.5">
          {!collapsed ? (
            <div className="px-3 py-2.5 rounded-xl bg-[#FFFDF9]/65 border border-[#D8CFC2]/75">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1C1917] truncate">
                  {profile.full_name || profile.email}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                    isAdmin
                      ? 'bg-[#FCEFD9] text-[#B45309]'
                      : 'bg-[#E6F2EC] text-[#2F6B4F]'
                  }`}
                >
                  {profile.role}
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#78716C] truncate mt-0.5">
                {profile.email}
              </p>
            </div>
          ) : (
            <div className="flex justify-center">
              <span
                title={`${profile.full_name || profile.email} (${profile.role.toUpperCase()})`}
                className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                  isAdmin ? 'bg-[#FCEFD9] text-[#B45309]' : 'bg-[#E6F2EC] text-[#2F6B4F]'
                }`}
              >
                {isAdmin ? 'ADM' : 'STF'}
              </span>
            </div>
          )}

          <button
            suppressHydrationWarning
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            title="Sign Out"
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[#D8CFC2]/75 bg-[#FFFDF9]/55 hover:bg-[#FDE8E8] hover:border-[#B91C1C]/35 hover:text-[#B91C1C] text-xs font-semibold text-[#78716C] transition disabled:opacity-50 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print print:hidden lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#FAF7F2]/92 backdrop-blur-xl border-r border-[#D8CFC2]/80 flex flex-col shadow-xl">
            <div className="h-16 px-4 border-b border-[#D8CFC2]/70 flex items-center justify-between">
              <Link
                href={isAdmin ? '/dashboard' : '/inventory'}
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2.5"
              >
                <span className="h-8 w-8 rounded-xl bg-[#18181B] text-[#FAF8F5] flex items-center justify-center font-bold text-xs">
                  SP
                </span>
                <span className="font-bold text-base tracking-tight text-[#1C1917]">
                  StockPulse
                </span>
              </Link>
              <button
                suppressHydrationWarning
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917]"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
              <div className="space-y-1">
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#78716C]">
                  Workspace
                </p>
                {primaryItems.map((item) => renderNavLink(item, false))}
              </div>

              {adminItems.length > 0 && (
                <div className="space-y-1 pt-4 border-t border-[#D8CFC2]/65">
                  <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#78716C]">
                    Administration
                  </p>
                  {adminItems.map((item) => renderNavLink(item, false))}
                </div>
              )}
            </div>

            <div className="p-3 border-t border-[#D8CFC2]/70 space-y-2.5">
              <div className="px-3 py-2.5 rounded-xl bg-[#FFFDF9]/75 border border-[#D8CFC2]/75">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1C1917] truncate">
                    {profile.full_name || profile.email}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                      isAdmin ? 'bg-[#FCEFD9] text-[#B45309]' : 'bg-[#E6F2EC] text-[#2F6B4F]'
                    }`}
                  >
                    {profile.role}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#78716C] truncate mt-0.5">
                  {profile.email}
                </p>
              </div>
              <button
                suppressHydrationWarning
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[#D8CFC2]/75 bg-[#FFFDF9]/65 text-xs font-semibold text-[#B91C1C]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column + Clean Top Header Bar */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print print:hidden sticky top-0 z-20 h-16 bg-[#FAF7F2]/62 backdrop-blur-xl border-b border-[#D8CFC2]/70 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#FFFDF9]/75 border border-[#D8CFC2]/75 text-[#1C1917]"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <form
              onSubmit={handleSearchSubmit}
              className="relative flex-1 max-w-md"
            >
              <Search className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                suppressHydrationWarning
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search items, SKUs, or collections..."
                className="w-full pl-10 pr-4 py-2 bg-[#FFFDF9]/75 border border-[#D8CFC2]/75 rounded-full text-xs font-medium text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#18181B] transition"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FFFDF9]/70 border border-[#D8CFC2]/75 text-[11px] font-semibold text-[#78716C] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#2F6B4F]" />
              <span>{metrics.totalUnits.toLocaleString('en-IN')} Units Live</span>
            </div>

            <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-[#FFFDF9]/75 border border-[#D8CFC2]/75 text-[11px] font-bold text-[#1C1917] tabular-nums">
              INR (₹)
            </span>

            <Link
              href="/scan"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Open Scanner</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
