'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/types/database';
import {
  Barcode,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, adminOnly: true },
  { href: '/inventory', label: 'Inventory', icon: Boxes },
  { href: '/scan', label: 'Stock Scanner', icon: QrCode },
  { href: '/barcodes', label: 'Barcode Labels', icon: Barcode },
  { href: '/admin/products', label: 'Products', icon: Package, adminOnly: true },
  { href: '/admin/users', label: 'Staff Users', icon: Users, adminOnly: true },
  { href: '/admin/logs', label: 'Audit Logs', icon: ClipboardList, adminOnly: true },
];

export default function AppShell({
  profile,
  children,
}: {
  profile: Profile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || profile.role === 'admin');

  function isActive(href: string): boolean {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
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

  const SidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div className="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
        <Link
          href={profile.role === 'admin' ? '/admin' : '/inventory'}
          className="flex items-center gap-3"
          onClick={() => setMobileOpen(false)}
        >
          <div className="h-9 w-9 rounded-lg bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-teal-400">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <span className="font-bold text-base tracking-tight block leading-tight">
              StockPulse
            </span>
            <span className="text-[11px] text-slate-400 uppercase tracking-wider">
              {profile.role === 'admin' ? 'Admin Portal' : 'Staff Portal'}
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition ${
                active
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="flex items-center gap-3 px-2">
          <div className="h-9 w-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-teal-400 font-semibold text-sm shrink-0">
            {(profile.full_name || profile.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white truncate">
              {profile.full_name || profile.email}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                  profile.role === 'admin'
                    ? 'bg-teal-500/20 text-teal-300'
                    : 'bg-slate-700 text-slate-300'
                }`}
              >
                {profile.role === 'admin' && <ShieldCheck className="h-2.5 w-2.5" />}
                {profile.role}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" />
          {signingOut ? 'Signing Out...' : 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="no-print lg:hidden sticky top-0 z-20 bg-slate-900 text-white px-4 py-3 flex items-center justify-between shadow-sm">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-1.5 -ml-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <Boxes className="h-5 w-5 text-teal-400" />
            <span className="font-bold text-sm">StockPulse</span>
          </div>
          <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-teal-500/20 text-teal-300">
            {profile.role}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-20 lg:pb-8">
          {children}
        </main>

        {/* Mobile Quick Bottom Nav */}
        <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 grid grid-cols-4 h-15">
          {(profile.role === 'admin'
            ? [
                { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
                { href: '/inventory', label: 'Inventory', icon: Boxes },
                { href: '/scan', label: 'Scan', icon: QrCode },
                { href: '/barcodes', label: 'Labels', icon: Barcode },
              ]
            : [
                { href: '/inventory', label: 'Inventory', icon: Boxes },
                { href: '/scan', label: 'Scan', icon: QrCode },
                { href: '/barcodes', label: 'Labels', icon: Barcode },
              ]
          ).map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active ? 'text-teal-600' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {profile.role === 'staff' && (
            <button
              type="button"
              onClick={handleSignOut}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          )}
        </nav>
      </div>
    </div>
  );
}
