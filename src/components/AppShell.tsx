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

interface NavItem {
  href: string;
  label: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'Dashboard', adminOnly: true },
  { href: '/inventory', label: 'Inventory' },
  { href: '/barcodes', label: 'Labels' },
  { href: '/admin/products', label: 'Products', adminOnly: true },
  { href: '/admin/users', label: 'Team', adminOnly: true },
  { href: '/admin/logs', label: 'Logs', adminOnly: true },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || profile.role === 'admin');

  function isActive(href: string): boolean {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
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

  const mobileTabs =
    profile.role === 'admin'
      ? [
          { href: '/admin', label: 'Dash', icon: LayoutDashboard },
          { href: '/inventory', label: 'Catalog', icon: Boxes },
          { href: '/scan', label: 'Scan', icon: QrCode },
          { href: '/barcodes', label: 'Labels', icon: Barcode },
        ]
      : [
          { href: '/inventory', label: 'Catalog', icon: Boxes },
          { href: '/scan', label: 'Scan', icon: QrCode },
          { href: '/barcodes', label: 'Labels', icon: Barcode },
        ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F6] text-[#0A0A0A]">
      {/* Slim Top Black Announcement / Live Metrics Bar */}
      <div className="no-print bg-[#0A0A0A] text-white text-[11px] font-bold tracking-[0.14em] uppercase">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-8 flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
          <div className="flex items-center gap-4 tabular-nums">
            <span>TOTAL UNITS IN STOCK: {metrics.totalUnits.toLocaleString()}</span>
            <span className="text-neutral-600">·</span>
            <span className={metrics.lowStockCount > 0 ? 'text-amber-400' : 'text-emerald-400'}>
              LOW STOCK ALERTS: {metrics.lowStockCount}
            </span>
            <span className="text-neutral-600">·</span>
            <span>TODAY&apos;S SCANS: {metrics.scansToday}</span>
          </div>
          <div className="hidden md:flex items-center gap-2 text-neutral-400">
            <span className="truncate max-w-[200px]">
              {profile.full_name || profile.email}
            </span>
          </div>
        </div>
      </div>

      {/* Sticky White Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand Wordmark + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 -ml-2 border border-[#E5E5E5] rounded-md text-[#0A0A0A] hover:bg-[#F6F6F6]"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link
              href={profile.role === 'admin' ? '/admin' : '/inventory'}
              className="flex items-center gap-2.5 group"
            >
              <span className="h-7 w-7 bg-[#0A0A0A] text-white flex items-center justify-center rounded-sm font-extrabold text-xs tracking-tighter">
                SP
              </span>
              <span className="font-extrabold text-base sm:text-lg tracking-[-0.03em] uppercase text-[#0A0A0A]">
                STOCKPULSE
              </span>
            </Link>
          </div>

          {/* Center: Inline Quick-Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex flex-1 max-w-md relative"
          >
            <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="SEARCH SKU, BARCODE, OR DROP..."
              className="w-full pl-10 pr-4 py-2 bg-[#F6F6F6] border border-[#E5E5E5] rounded-md text-xs font-medium tracking-wide placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-[#0A0A0A] transition"
            />
          </form>

          {/* Right: Crisp Uppercase Nav Links + Role Pill + Solid Black SCAN CTA */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <nav className="hidden lg:flex items-center gap-5">
              {visibleNav.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`text-xs font-bold uppercase tracking-[0.08em] py-1 border-b-2 transition ${
                      active
                        ? 'text-[#0A0A0A] border-[#0A0A0A]'
                        : 'text-neutral-500 border-transparent hover:text-[#0A0A0A]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <span
              className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-sm text-[10px] font-extrabold uppercase tracking-[0.12em] border ${
                profile.role === 'admin'
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : 'bg-[#F6F6F6] text-[#0A0A0A] border-[#E5E5E5]'
              }`}
            >
              {profile.role}
            </span>

            <Link
              href="/scan"
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] rounded-md transition"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>SCAN</span>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title="Sign Out"
              className="hidden sm:inline-flex items-center justify-center p-2 border border-[#E5E5E5] rounded-md text-neutral-600 hover:text-[#0A0A0A] hover:border-[#0A0A0A] transition disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#E5E5E5] bg-white px-4 py-4 space-y-4">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="SEARCH SKU OR PRODUCT..."
                className="w-full pl-9 pr-3 py-2 bg-[#F6F6F6] border border-[#E5E5E5] rounded-md text-xs font-medium"
              />
            </form>

            <div className="grid grid-cols-2 gap-2">
              {visibleNav.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`px-3 py-2.5 rounded-md text-xs font-bold uppercase tracking-wider border ${
                      active
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-[#F6F6F6] text-[#0A0A0A] border-[#E5E5E5]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[#E5E5E5] flex items-center justify-between text-xs">
              <span className="text-neutral-500 truncate">{profile.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 lg:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className={`no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E5E5] grid ${
          profile.role === 'admin' ? 'grid-cols-5' : 'grid-cols-4'
        } h-16`}
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
                active ? 'text-[#0A0A0A]' : 'text-neutral-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}

        {profile.role === 'admin' ? (
          <Link
            href="/admin/products"
            className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
              isActive('/admin/products') || isActive('/admin/users') || isActive('/admin/logs')
                ? 'text-[#0A0A0A]'
                : 'text-neutral-400'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>Manage</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleSignOut}
            className="flex flex-col items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400"
          >
            <LogOut className="h-4 w-4" />
            <span>Exit</span>
          </button>
        )}
      </nav>

      {/* Hidden icon imports kept clean if needed */}
      <span className="hidden">
        <ClipboardList />
        <Users />
      </span>
    </div>
  );
}
