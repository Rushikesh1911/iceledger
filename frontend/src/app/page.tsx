'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  GitCompareArrows,
  Scale,
  TrendingDown,
  CheckCircle2,
  ClipboardList,
  Snowflake,
  MapPin,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { iceLedgerApi } from '@/lib/api';
import { formatLitres, formatNumber, formatPercent, formatTimestamp } from '@/lib/format';
import type { LehWeatherResponse, StateResponse } from '@/lib/types';
import {
  ErrorBanner,
  InfoHint,
  PageSkeleton,
  PolicyBadge,
  renderZeroBarLabel,
  SEASONAL_BUDGET_TOOLTIP,
} from '@/components/StatusViews';

export default function OverviewPage() {
  const [data, setData] = useState<StateResponse | null>(null);
  const [weather, setWeather] = useState<LehWeatherResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [state, wx] = await Promise.all([
        iceLedgerApi.getState(),
        iceLedgerApi.getWeather(2025).catch(() => null),
      ]);
      setData(state);
      setWeather(wx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reservoir state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageSkeleton cards={4} />;
  if (error || !data) return <ErrorBanner message={error ?? 'No data returned.'} onRetry={load} />;

  const { reservoir, requests, latestRun } = data;
  const available = reservoir.availableWater;
  const totalRequested = requests.reduce((sum, r) => sum + r.requested, 0);
  const shortage = Math.max(0, totalRequested - available);
  const isShortage = shortage > 0;
  const latestAllocated = latestRun?.totals.totalAllocated ?? 0;
  const latestUnmet = latestRun?.totals.totalUnmet ?? shortage;

  const allocByVillage = new Map(
    (latestRun?.results ?? []).map((r) => [r.villageId, r.allocated])
  );

  const chartData = requests.map((r) => ({
    village: r.villageName,
    Requested: r.requested,
    Allocated: allocByVillage.get(r.villageId) ?? 0,
    Minimum: r.minimum,
    Entitlement: r.entitlement,
  }));

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB]">
            {reservoir.seasonLabel}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Water Allocation Overview
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            {reservoir.location} · All figures are synthetic demo values.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/requests"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-[#102A43] text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <ClipboardList className="w-4 h-4" />
            Edit Requests
          </Link>
          <Link
            href="/compare"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#102A43] text-white text-sm font-medium hover:bg-[#163A5F] transition-colors"
          >
            <GitCompareArrows className="w-4 h-4 text-[#BDEBFA]" />
            Compare 3 Policies
          </Link>
        </div>
      </div>

      {/* Shortage Banner (amber/red only for shortage!) */}
      {isShortage ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-200/80 text-amber-900">
                  SHORTAGE
                </span>
                <span className="text-sm font-semibold text-amber-950">
                  {formatLitres(available)} seasonal water budget (estimated) vs{' '}
                  {formatLitres(totalRequested)} requested, short by {formatLitres(shortage)}
                </span>
              </div>
              <p className="text-xs text-amber-900/80 mt-1">
                Supply covers {Math.round((available / Math.max(1, totalRequested)) * 100)}% of total
                village demand. Compare policies to see who bears the shortfall and why.
              </p>
            </div>
          </div>
          <Link
            href="/compare"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-950 hover:text-amber-800 shrink-0"
          >
            Inspect trade-offs
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="rounded-xl border border-[#2D9CDB]/40 bg-[#BDEBFA]/30 p-4 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#163A5F] shrink-0" />
          <p className="text-sm text-[#102A43]">
            <strong>Supply meets demand:</strong> {formatLitres(available)} available covers{' '}
            {formatLitres(totalRequested)} requested across all {requests.length} villages.
          </p>
        </div>
      )}

      {/* Live Leh Weather Context Banner (Real Open-Meteo data via Lambda) */}
      {weather && (
        <div className="rounded-xl border border-[#2D9CDB]/30 bg-gradient-to-r from-[#102A43] to-[#163A5F] text-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#2D9CDB]/25 border border-[#BDEBFA]/30 flex items-center justify-center shrink-0">
              <Snowflake className="w-5 h-5 text-[#BDEBFA]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#BDEBFA]/20 text-[#BDEBFA] border border-[#BDEBFA]/30">
                  {weather.source === 'open-meteo-live' ? 'Live Weather · Open-Meteo' : 'Cached Weather'}
                </span>
                <span className="text-xs text-slate-300">{weather.location} · {weather.current.elevationM} m</span>
              </div>
              <div className="flex items-baseline gap-3 mt-1 flex-wrap">
                <span className="text-xl font-bold tabular-nums">
                  {weather.current.temperatureC.toFixed(1)}°C
                </span>
                <span className="text-sm font-medium text-[#BDEBFA]">
                  {weather.current.phaseLabel}
                </span>
                <span className="text-xs text-slate-300">
                  Next 7d: {weather.current.next7DaysMinC}°C to {weather.current.next7DaysMaxC}°C ·{' '}
                  {weather.current.freezeDaysNext7} freeze / {weather.current.thawDaysNext7} thaw days
                </span>
              </div>
              <p className="text-[11px] text-slate-300/90 mt-1">
                Real atmospheric context only — not an Ice Stupa flow sensor or melt-volume forecast.
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <Link
              href="/map"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium border border-white/15"
            >
              <MapPin className="w-3.5 h-3.5 text-[#BDEBFA]" />
              India / Ladakh Map
            </Link>
            <Link
              href="/season"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2D9CDB] hover:bg-[#2D9CDB]/90 text-white text-xs font-semibold"
            >
              Weather Melt Curve
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
              Seasonal water budget (estimated)
              <InfoHint text={SEASONAL_BUDGET_TOOLTIP} />
            </span>
            <Droplets className="w-4 h-4 text-[#2D9CDB] shrink-0" />
          </div>
          <p className="text-2xl font-bold text-[#102A43] mt-2 tabular-nums">
            {formatLitres(available)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">Simulated reservoir supply</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#64748B]">
              Total Requested
            </span>
            <Scale className="w-4 h-4 text-[#163A5F]" />
          </div>
          <p className="text-2xl font-bold text-[#102A43] mt-2 tabular-nums">
            {formatLitres(totalRequested)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">Across {requests.length} villages</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#64748B]">
              Allocated (Latest Run)
            </span>
            <CheckCircle2 className="w-4 h-4 text-[#2D9CDB]" />
          </div>
          <p className="text-2xl font-bold text-[#102A43] mt-2 tabular-nums">
            {formatLitres(latestAllocated)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            {latestRun
              ? `${formatPercent(latestRun.metrics.demandSatisfactionRate)} of demand satisfied`
              : 'No saved run yet'}
          </p>
        </div>

        <div
          className={`rounded-xl border p-5 shadow-xs ${
            latestUnmet > 0
              ? 'bg-red-50/60 border-red-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-medium uppercase tracking-wider ${
                latestUnmet > 0 ? 'text-red-800' : 'text-[#64748B]'
              }`}
            >
              Unmet Demand
            </span>
            <TrendingDown
              className={`w-4 h-4 ${latestUnmet > 0 ? 'text-red-600' : 'text-[#64748B]'}`}
            />
          </div>
          <p
            className={`text-2xl font-bold mt-2 tabular-nums ${
              latestUnmet > 0 ? 'text-red-900' : 'text-[#102A43]'
            }`}
          >
            {formatLitres(latestUnmet)}
          </p>
          <p className={`text-xs mt-1 ${latestUnmet > 0 ? 'text-red-700' : 'text-[#64748B]'}`}>
            {latestUnmet > 0 ? 'Due to finite ice reservoir supply' : 'Zero shortfall'}
          </p>
        </div>
      </div>

      {/* Main Grid: Demand vs Allocation Chart + Latest Run Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#102A43]">
                Village Demand vs Latest Allocation
              </h2>
              <p className="text-xs text-[#64748B]">
                Server-computed litres across {requests.length} demo villages (simulated).
              </p>
            </div>
            {latestRun && <PolicyBadge policy={latestRun.policy} />}
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="village"
                  tick={{ fill: '#172B4D', fontSize: 12 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'transparent' }}
                  formatter={(value: number) => [formatLitres(value), '']}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', fontWeight: 600, color: '#102A43' }}
                />
                <Bar
                  dataKey="Requested"
                  fill="#94A3B8"
                  stroke="#475569"
                  strokeWidth={1}
                  radius={[4, 4, 0, 0]}
                />
                <Bar dataKey="Allocated" fill="#2D9CDB" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="Allocated" content={renderZeroBarLabel} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Latest Run Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#102A43]">Latest Saved Run</h2>
            {latestRun ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <PolicyBadge policy={latestRun.policy} />
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      latestRun.approvalStatus === 'approved'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {latestRun.approvalStatus === 'approved' && (
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    )}
                    {latestRun.approvalStatus === 'approved' ? 'Approved' : 'Draft'}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-medium text-[#102A43]">{latestRun.label}</p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {latestRun.approvalStatus === 'approved' && latestRun.approvedAt
                      ? `Approved ${formatTimestamp(latestRun.approvedAt)}`
                      : formatTimestamp(latestRun.timestamp)}{' '}
                    · ID: <code>{latestRun.id}</code>
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <dt className="text-[#64748B]">Min Fulfilment</dt>
                    <dd className="text-sm font-semibold text-[#102A43] tabular-nums mt-0.5">
                      {formatPercent(latestRun.metrics.minFulfilmentRatio)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Std-Dev (Ratio)</dt>
                    <dd className="text-sm font-semibold text-[#102A43] tabular-nums mt-0.5">
                      {latestRun.metrics.fulfilmentStdDev.toFixed(3)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Entitlement Viol.</dt>
                    <dd
                      className={`text-sm font-semibold tabular-nums mt-0.5 ${
                        latestRun.metrics.entitlementViolationsCount > 0
                          ? 'text-red-700'
                          : 'text-[#102A43]'
                      }`}
                    >
                      {formatNumber(latestRun.metrics.entitlementViolationsCount)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Below Minimum</dt>
                    <dd
                      className={`text-sm font-semibold tabular-nums mt-0.5 ${
                        latestRun.metrics.belowMinimumCount > 0
                          ? 'text-red-700'
                          : 'text-[#102A43]'
                      }`}
                    >
                      {formatNumber(latestRun.metrics.belowMinimumCount)}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3 text-xs text-[#64748B]">
                  Sum check:{' '}
                  <strong className="text-[#102A43] tabular-nums">
                    {formatLitres(latestRun.totals.totalAllocated)}
                  </strong>{' '}
                  allocated ≤{' '}
                  <strong className="text-[#102A43] tabular-nums">
                    {formatLitres(latestRun.totals.availableWater)}
                  </strong>{' '}
                  seasonal budget.
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#64748B] mt-4">
                No saved allocation runs found. Visit Allocate or Compare to create one.
              </p>
            )}
          </div>

          <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between text-sm">
            <Link
              href="/allocate"
              className="font-medium text-[#2D9CDB] hover:text-[#163A5F] inline-flex items-center gap-1"
            >
              Run policy <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/history"
              className="font-medium text-[#64748B] hover:text-[#102A43]"
            >
              View {data.runCount} runs
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
