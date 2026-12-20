'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Droplets,
  Info,
  Scale,
  XCircle,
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
import { formatLitres, formatPercent, POLICY_META } from '@/lib/format';
import type { CompareResponse } from '@/lib/types';
import {
  ErrorBanner,
  InfoHint,
  PageSkeleton,
  renderZeroBarLabel,
  SEASONAL_BUDGET_TOOLTIP,
} from '@/components/StatusViews';

const SLIDER_MIN = 60_000;
const SLIDER_MAX = 160_000;
const SLIDER_STEP = 5_000;

export default function ComparePage() {
  const [availableWater, setAvailableWater] = useState(100_000);
  const [entitlementsAreHard, setEntitlementsAreHard] = useState(true);
  const [data, setData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runCompare = useCallback(
    async (water: number, hardEnt: boolean, initial = false) => {
      if (initial) setLoading(true);
      else setUpdating(true);
      setError(null);
      try {
        const res = await iceLedgerApi.compare({
          availableWaterOverride: water,
          persist: false,
          config: { entitlementsAreHard: hardEnt },
        });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to compare policies.');
      } finally {
        setLoading(false);
        setUpdating(false);
      }
    },
    []
  );

  useEffect(() => {
    runCompare(100_000, true, true);
  }, [runCompare]);

  const handleSliderChange = (nextVal: number) => {
    setAvailableWater(nextVal);
    setToast(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runCompare(nextVal, entitlementsAreHard, false);
    }, 180);
  };

  const handleToggleHard = (checked: boolean) => {
    setEntitlementsAreHard(checked);
    setToast(null);
    runCompare(availableWater, checked, false);
  };

  const handlePersistComparison = async () => {
    setSaving(true);
    setToast(null);
    setError(null);
    try {
      const res = await iceLedgerApi.compare({
        availableWaterOverride: availableWater,
        persist: true,
        config: { entitlementsAreHard },
        label: `What-If Snapshot (${formatLitres(availableWater)})`,
      });
      setData(res);
      setToast(
        `Saved ${res.persistedRunIds.length} comparison runs to History (${formatLitres(availableWater)}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save comparison.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageSkeleton cards={3} />;
  if (error && !data) {
    return (
      <ErrorBanner
        message={error}
        onRetry={() => runCompare(availableWater, entitlementsAreHard, true)}
      />
    );
  }
  if (!data) return null;

  const { fcfs, equal, iceledger } = data;
  const totalVillages = iceledger.results.length;

  const groupedChartData = iceledger.results.map((iceRow) => {
    const fcfsRow = fcfs.results.find((r) => r.villageId === iceRow.villageId);
    const eqRow = equal.results.find((r) => r.villageId === iceRow.villageId);
    return {
      village: iceRow.villageName,
      Requested: iceRow.requested,
      FCFS: fcfsRow?.allocated ?? 0,
      Equal: eqRow?.allocated ?? 0,
      IceLedger: iceRow.allocated,
    };
  });

  const columns = [
    { key: 'fcfs' as const, result: fcfs, meta: POLICY_META.fcfs },
    { key: 'equal' as const, result: equal, meta: POLICY_META.equal },
    { key: 'iceledger' as const, result: iceledger, meta: POLICY_META.iceledger },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB]">
            Centrepiece Policy Analysis
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Compare Allocation Policies Side by Side
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            All three policies run on the exact same village requests inside the deterministic
            backend engine.
          </p>
        </div>
        <button
          onClick={handlePersistComparison}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#102A43] text-white text-sm font-medium hover:bg-[#163A5F] disabled:opacity-50 transition-colors shrink-0"
        >
          <BookmarkPlus className="w-4 h-4 text-[#BDEBFA]" />
          {saving ? 'Saving…' : 'Save Snapshot to History'}
        </button>
      </div>

      {/* Top 3-Card Scorecard + Verdict */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {columns.map(({ key, result, meta }) => {
            const starvedBad = result.metrics.starvedCount > 0;
            const entBad = result.metrics.entitlementViolationsCount > 0;
            const floorsGood = result.metrics.floorsMet === totalVillages;
            const allGood = !starvedBad && !entBad && floorsGood;
            return (
              <div
                key={key}
                className={`rounded-xl border p-5 shadow-xs transition-colors ${
                  key === 'iceledger' && allGood
                    ? 'bg-emerald-50/50 border-emerald-300'
                    : key === 'iceledger'
                      ? 'bg-[#BDEBFA]/20 border-[#2D9CDB]/50'
                      : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-sm font-bold text-[#102A43]">{meta.name}</span>
                  {allGood ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                  )}
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-[#64748B]">Starved villages (0 L)</dt>
                    <dd
                      className={`font-bold tabular-nums px-2 py-0.5 rounded ${
                        starvedBad
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {result.metrics.starvedCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#64748B]">Entitlements broken</dt>
                    <dd
                      className={`font-bold tabular-nums px-2 py-0.5 rounded ${
                        entBad
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {result.metrics.entitlementViolationsCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#64748B]">Floors met</dt>
                    <dd
                      className={`font-bold tabular-nums px-2 py-0.5 rounded ${
                        floorsGood
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {result.metrics.floorsMet}/{totalVillages}
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
        <div className="rounded-xl border border-[#2D9CDB]/30 bg-[#102A43] text-white px-4 py-3 text-sm font-medium flex items-center gap-2.5">
          <Scale className="w-4 h-4 text-[#BDEBFA] shrink-0" />
          <span>{data.verdict}</span>
        </div>
      </div>

      {/* Interactive What-If Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="water-slider"
                className="text-sm font-semibold text-[#102A43] inline-flex items-center gap-2"
              >
                <Droplets className="w-4 h-4 text-[#2D9CDB]" />
                Seasonal water budget (estimated)
                <InfoHint text={SEASONAL_BUDGET_TOOLTIP} />
              </label>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold text-[#102A43] tabular-nums">
                  {formatLitres(availableWater)}
                </span>
                {updating && (
                  <span className="text-[11px] text-[#2D9CDB] font-medium">Recalculating…</span>
                )}
              </div>
            </div>
            <input
              id="water-slider"
              type="range"
              min={SLIDER_MIN}
              max={SLIDER_MAX}
              step={SLIDER_STEP}
              value={availableWater}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              className="w-full h-2 rounded-lg cursor-pointer water-slider"
            />
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Drought 75k', value: 75_000 },
                { label: 'Seed 100k', value: 100_000 },
                { label: 'Full 160k', value: 160_000 },
              ].map((preset) => {
                const active = availableWater === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSliderChange(preset.value)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#102A43] text-white border-[#102A43]'
                        : preset.value === 75_000
                          ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                          : 'bg-slate-50 text-[#172B4D] border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] text-[#64748B] tabular-nums">
              <span>60,000 L (severe drought)</span>
              <span>100,000 L (seed demo)</span>
              <span>160,000 L (full demand)</span>
            </div>
          </div>

          <div className="lg:border-l lg:border-slate-200 lg:pl-6 flex flex-col gap-2 shrink-0">
            <label className="inline-flex items-center gap-2.5 text-sm text-[#172B4D] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={entitlementsAreHard}
                onChange={(e) => handleToggleHard(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#2D9CDB]"
              />
              <span className="font-medium">Hard Entitlements</span>
            </label>
            <p className="text-[11px] text-[#64748B] max-w-[230px] leading-snug">
              {entitlementsAreHard
                ? 'Entitlements are protected in Stage 1 floors (default true).'
                : 'Entitlements act only as a soft priority scoring factor.'}
            </p>
          </div>
        </div>

        {/* Shortage Mode Indicator when floors > supply */}
        {iceledger.shortageMode && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                <strong>
                  SHORTAGE MODE: floors {formatLitres(iceledger.totals.totalFloors)} exceed the
                  budget ({formatLitres(availableWater)}).
                </strong>
              </p>
              {iceledger.violations.length > 0 && (
                <p>
                  Flagged shortfalls:{' '}
                  {iceledger.violations
                    .map(
                      (v) =>
                        `${v.villageName} (${v.type === 'BELOW_MINIMUM' ? 'min' : 'entitlement'} −${formatLitres(v.shortfall)})`
                    )
                    .join(', ')}
                  .
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="rounded-xl border border-[#2D9CDB]/40 bg-[#BDEBFA]/30 px-4 py-3 text-sm text-[#102A43] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#2D9CDB] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => runCompare(availableWater, entitlementsAreHard)}
        />
      )}

      {/* Plain-Language "Why They Differ" Summary */}
      <div className="rounded-xl bg-[#163A5F] text-white p-5 sm:p-6 shadow-xs">
        <div className="flex items-center gap-2 text-[#BDEBFA] text-xs font-semibold uppercase tracking-wider mb-2">
          <Scale className="w-4 h-4" />
          <span>Why They Differ (Computed From Current Results)</span>
        </div>
        <p className="text-sm sm:text-[15px] text-slate-100 leading-relaxed">{data.summary}</p>
      </div>

      {/* Grouped Bar Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#102A43]">
              Per-Village Allocation Comparison
            </h2>
            <p className="text-xs text-[#64748B]">
              Grouped litres awarded by FCFS, Equal Share, and IceLedger against village requests.
            </p>
          </div>
          <span className="text-xs text-[#64748B] tabular-nums">
            Seasonal budget:{' '}
            <strong className="text-[#102A43]">{formatLitres(availableWater)}</strong>
          </span>
        </div>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={groupedChartData} margin={{ top: 20, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="village"
                tick={{ fill: '#172B4D', fontSize: 12, fontWeight: 500 }}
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
              <Bar dataKey="FCFS" fill="#64748B" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="FCFS" content={renderZeroBarLabel} />
              </Bar>
              <Bar dataKey="Equal" fill="#163A5F" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="Equal" content={renderZeroBarLabel} />
              </Bar>
              <Bar dataKey="IceLedger" fill="#2D9CDB" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="IceLedger" content={renderZeroBarLabel} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Metrics Comparison Table (reordered, Demand Satisfaction Rate removed) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-base font-semibold text-[#102A43]">Fairness &amp; Constraint Metrics</h2>
          <span className="text-xs text-[#64748B]">Red highlights indicate violated constraints</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-3 font-semibold">Metric</th>
                <th className="px-4 py-3 font-semibold text-right">FCFS</th>
                <th className="px-4 py-3 font-semibold text-right">Equal Share</th>
                <th className="px-4 py-3 font-semibold text-right text-[#102A43] bg-[#BDEBFA]/25">
                  IceLedger
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Floors Met</td>
                {columns.map(({ key, result }) => {
                  const good = result.metrics.floorsMet === totalVillages;
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 text-right font-bold ${
                        good
                          ? key === 'iceledger'
                            ? 'text-emerald-800 bg-emerald-50'
                            : 'text-emerald-800'
                          : 'text-red-700 bg-red-50'
                      }`}
                    >
                      {result.metrics.floorsMet}/{totalVillages}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Entitlement Violations</td>
                {columns.map(({ key, result }) => {
                  const bad = result.metrics.entitlementViolationsCount > 0;
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 text-right font-bold ${
                        bad
                          ? 'text-red-700 bg-red-50'
                          : key === 'iceledger'
                            ? 'text-emerald-800 bg-emerald-50'
                            : 'text-[#172B4D]'
                      }`}
                    >
                      {result.metrics.entitlementViolationsCount}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Villages Below Minimum</td>
                {columns.map(({ key, result }) => {
                  const bad = result.metrics.belowMinimumCount > 0;
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 text-right font-bold ${
                        bad
                          ? 'text-red-700 bg-red-50'
                          : key === 'iceledger'
                            ? 'text-emerald-800 bg-emerald-50'
                            : 'text-[#172B4D]'
                      }`}
                    >
                      {result.metrics.belowMinimumCount}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Starved Villages (0 L)</td>
                {columns.map(({ key, result }) => {
                  const bad = result.metrics.starvedCount > 0;
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 text-right font-bold ${
                        bad
                          ? 'text-red-700 bg-red-50'
                          : key === 'iceledger'
                            ? 'text-emerald-800 bg-emerald-50'
                            : 'text-[#172B4D]'
                      }`}
                    >
                      {result.metrics.starvedCount}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Min Fulfilment Ratio</td>
                {columns.map(({ key, result }) => (
                  <td
                    key={key}
                    className={`px-4 py-3 text-right font-semibold ${
                      result.metrics.minFulfilmentRatio === 0
                        ? 'text-red-700 bg-red-50'
                        : key === 'iceledger'
                          ? 'bg-[#BDEBFA]/15 text-[#102A43]'
                          : ''
                    }`}
                  >
                    {formatPercent(result.metrics.minFulfilmentRatio, 1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Std-Dev of Fulfilment Ratios</td>
                {columns.map(({ key, result }) => (
                  <td
                    key={key}
                    className={`px-4 py-3 text-right ${key === 'iceledger' ? 'bg-[#BDEBFA]/15' : ''}`}
                  >
                    {result.metrics.fulfilmentStdDev.toFixed(3)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-[#172B4D]">Total Allocated (Sum Check)</td>
                {columns.map(({ key, result }) => (
                  <td
                    key={key}
                    className={`px-4 py-3 text-right font-semibold ${
                      key === 'iceledger' ? 'bg-[#BDEBFA]/15 text-[#102A43]' : ''
                    }`}
                  >
                    {formatLitres(result.totals.totalAllocated)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Village Side-by-Side Breakdown */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#102A43]">Village-by-Village Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Village</th>
                <th className="px-3 py-3 font-semibold text-right">Request</th>
                <th className="px-3 py-3 font-semibold text-right">Min / Ent</th>
                <th className="px-3 py-3 font-semibold text-right">FCFS</th>
                <th className="px-3 py-3 font-semibold text-right">Equal</th>
                <th className="px-4 py-3 font-semibold text-right bg-[#BDEBFA]/25 text-[#102A43]">
                  IceLedger
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {iceledger.results.map((iceRow) => {
                const fRow = fcfs.results.find((r) => r.villageId === iceRow.villageId)!;
                const eRow = equal.results.find((r) => r.villageId === iceRow.villageId)!;
                return (
                  <tr key={iceRow.villageId}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#102A43]">{iceRow.villageName}</div>
                      <div className="text-[11px] text-[#64748B]">
                        {iceRow.crop} · {iceRow.cropStage} · {iceRow.urgency}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">{formatLitres(iceRow.requested)}</td>
                    <td className="px-3 py-3 text-right text-xs text-[#64748B]">
                      {formatLitres(iceRow.minimum)} / {formatLitres(iceRow.effectiveEntitlement)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right ${
                        fRow.belowMinimum || !fRow.entitlementMet ? 'bg-red-50 text-red-800 font-semibold' : ''
                      }`}
                    >
                      <div>{formatLitres(fRow.allocated)}</div>
                      <div className="text-[10px] opacity-80">{Math.round(fRow.percentFulfilled)}%</div>
                    </td>
                    <td
                      className={`px-3 py-3 text-right ${
                        eRow.belowMinimum || !eRow.entitlementMet ? 'bg-red-50 text-red-800 font-semibold' : ''
                      }`}
                    >
                      <div>{formatLitres(eRow.allocated)}</div>
                      <div className="text-[10px] opacity-80">{Math.round(eRow.percentFulfilled)}%</div>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${
                        iceRow.belowMinimum || !iceRow.entitlementMet
                          ? 'bg-red-50 text-red-800'
                          : 'bg-[#BDEBFA]/15 text-[#102A43]'
                      }`}
                    >
                      <div>{formatLitres(iceRow.allocated)}</div>
                      <div className="text-[10px] font-medium opacity-80">
                        {Math.round(iceRow.percentFulfilled)}% · floor {formatLitres(iceRow.floor)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* How to Read This Legend */}
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A43]">
          How to read this comparison
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-[#64748B]">
          <div className="flex items-start gap-2">
            <span className="w-3 h-3 rounded-xs bg-emerald-500 shrink-0 mt-0.5" />
            <span><strong className="text-[#172B4D]">Green:</strong> floor protected &amp; 0 broken rules.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-3 h-3 rounded-xs bg-red-600 shrink-0 mt-0.5" />
            <span><strong className="text-[#172B4D]">Red / 0 L ✕:</strong> starved village, missed minimum, or broken entitlement.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-3 h-3 rounded-xs bg-[#94A3B8] border border-[#475569] shrink-0 mt-0.5" />
            <span><strong className="text-[#172B4D]">Requested bar:</strong> village&apos;s full seasonal demand before caps.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-3 h-3 rounded-xs bg-[#2D9CDB] shrink-0 mt-0.5" />
            <span><strong className="text-[#172B4D]">IceLedger bar:</strong> Stage 1 floor + Stage 2 priority share (exact integer L).</span>
          </div>
        </div>
      </div>

      {/* Required Fairness Caveat */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-start gap-2.5 text-xs text-[#64748B]">
        <Info className="w-4 h-4 text-[#163A5F] shrink-0 mt-0.5" />
        <p>
          Fairness metrics are indicators, not a complete measure of social fairness. Weights are
          demo defaults, configurable by the community.
        </p>
      </div>
    </div>
  );
}
