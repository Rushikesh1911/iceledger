'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ClipboardList,
  SlidersHorizontal,
  GitCompareArrows,
  History,
  Droplets,
  CalendarRange,
  MapPin,
  Menu,
  X,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import { API_BASE_URL, iceLedgerApi } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/requests', label: 'Requests', icon: ClipboardList },
  { href: '/allocate', label: 'Allocate', icon: SlidersHorizontal },
  { href: '/compare', label: 'Compare', icon: GitCompareArrows, badge: 'Core' },
  { href: '/season', label: 'Season Plan', icon: CalendarRange, badge: 'NEW' },
  { href: '/map', label: 'Map', icon: MapPin, badge: 'LIVE' },
  { href: '/history', label: 'History', icon: History },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [storageMode, setStorageMode] = useState<string>('');

  useEffect(() => {
    let active = true;
    iceLedgerApi
      .health()
      .then((res) => {
        if (!active) return;
        setApiStatus(res.ok ? 'online' : 'offline');
        setStorageMode(res.storageMode);
      })
      .catch(() => {
        if (!active) return;
        setApiStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#172B4D] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#102A43] text-white border-r border-[#163A5F]">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
          <div className="w-9 h-9 rounded-lg bg-[#2D9CDB]/20 border border-[#BDEBFA]/40 flex items-center justify-center">
            <Droplets className="w-5 h-5 text-[#BDEBFA]" />
          </div>
          <div>
            <div className="font-semibold tracking-tight text-base leading-tight">IceLedger</div>
            <div className="text-[11px] text-[#BDEBFA]/80">Ice Stupa Allocation Ledger</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#163A5F] text-white border border-[#2D9CDB]/40'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#BDEBFA]' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {item.badge && (
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#2D9CDB]/25 text-[#BDEBFA] border border-[#2D9CDB]/40">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 m-3 rounded-xl bg-[#163A5F]/70 border border-white/10 text-xs space-y-2">
          <div className="flex items-center gap-2 text-[#BDEBFA] font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Deterministic Engine</span>
          </div>
          <p className="text-slate-300 leading-relaxed text-[11px]">
            AI never decides who gets water. Pure deterministic code computes every litre for full auditability.
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#102A43]/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#102A43] text-white flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Droplets className="w-5 h-5 text-[#BDEBFA]" />
                <span className="font-semibold">IceLedger</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-md text-slate-300 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-[#163A5F] text-white' : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#BDEBFA]" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col md:pl-64 min-w-0">
        {/* Persistent Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg text-[#102A43] hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#102A43] truncate">
                Ladakh Community Ice Reservoir – Demo
              </p>
              <p className="hidden sm:block text-[11px] text-[#64748B] truncate">
                Every drop accounted for. Every allocation explained.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-semibold tracking-wide bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              SIMULATED DEMO DATA
            </span>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto min-w-0 overflow-x-hidden">
          {children}
        </main>

        {/* Data Disclosure & API Status Footer */}
        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 text-xs text-[#64748B]">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="leading-relaxed">
              <strong className="text-[#172B4D]">Data Disclosure:</strong> All reservoir volumes,
              village requests, entitlements, and policy weights in this app are{' '}
              <strong className="text-[#172B4D]">synthetic demo defaults</strong> — not real Ladakh
              hydrology or customary water law. IceLedger does not create water or use IoT sensors.
            </p>
            <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg">
              <Activity
                className={`w-3.5 h-3.5 ${
                  apiStatus === 'online'
                    ? 'text-[#2D9CDB]'
                    : apiStatus === 'offline'
                      ? 'text-red-600'
                      : 'text-slate-400 animate-pulse'
                }`}
              />
              <span className="text-[#172B4D] font-sans font-medium">API:</span>
              <span className="truncate max-w-[200px]" title={API_BASE_URL}>
                {apiStatus === 'online'
                  ? `Healthy (${storageMode || 'live'})`
                  : apiStatus === 'offline'
                    ? 'Offline'
                    : 'Checking…'}
              </span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
