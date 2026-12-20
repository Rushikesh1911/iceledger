'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CloudSun,
  Pause,
  Play,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { iceLedgerApi } from '@/lib/api';
import { formatLitres, POLICY_META } from '@/lib/format';
import type { LehWeatherResponse, PolicyType, SeasonResponse } from '@/lib/types';
import { ErrorBanner, PageSkeleton } from '@/components/StatusViews';

const POLICIES: PolicyType[] = ['iceledger', 'fcfs', 'equal'];
const VILLAGE_COLORS: Record<string, string> = {
  A: '#102A43',
  B: '#163A5F',
  C: '#2D9CDB',
  D: '#38BDF8',
  E: '#7DD3FC',
};

export default function SeasonPlanPage() {
  const [policy, setPolicy] = useState<PolicyType>('iceledger');
  const [curveMode, setCurveMode] = useState<'default' | '2025' | '2026'>('default');
  const [customTranches, setCustomTranches] = useState<number[] | undefined>(undefined);
  const [weatherInfo, setWeatherInfo] = useState<LehWeatherResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weekOverrides, setWeekOverrides] = useState<Record<string, number>>({});
  const [data, setData] = useState<SeasonResponse | null>(null);
  const [selectedWeekIdx, setSelectedWeekIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [actualInput, setActualInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (
      nextPolicy: PolicyType,
      nextOverrides: Record<string, number>,
      initial = false,
      tranchesOverride?: number[]
    ) => {
      if (initial) setLoading(true);
      else setUpdating(true);
      setError(null);
      try {
        const res = await iceLedgerApi.planSeason({
          policy: nextPolicy,
          tranches: tranchesOverride,
          weekOverrides: nextOverrides,
        });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to compute season plan.');
      } finally {
        setLoading(false);
        setUpdating(false);
      }
    },
    []
  );

  useEffect(() => {
    load(policy, weekOverrides, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback loop stepping through weeks
  useEffect(() => {
    if (!playing || !data) return;
    const totalWeeks = data.plan.weeks.length;
    const timer = setInterval(() => {
      setSelectedWeekIdx((prev) => {
        if (prev >= totalWeeks - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 900);
    return () => clearInterval(timer);
  }, [playing, data]);

  // Keep actual melt input synced with selected week
  useEffect(() => {
    if (!data) return;
    const wk = data.plan.weeks[selectedWeekIdx];
    if (wk) {
      setActualInput(String(wk.effectiveTranche));
    }
  }, [selectedWeekIdx, data]);

  const handlePolicyChange = (next: PolicyType) => {
    setPolicy(next);
    setPlaying(false);
    load(next, weekOverrides, false, customTranches);
  };

  const handleSelectWeatherCurve = async (mode: 'default' | '2025' | '2026') => {
    setCurveMode(mode);
    setPlaying(false);
    setWeekOverrides({});
    if (mode === 'default') {
      setCustomTranches(undefined);
      setWeatherInfo(null);
      load(policy, {}, false, undefined);
      return;
    }
    setWeatherLoading(true);
    setError(null);
    try {
      const year = mode === '2026' ? 2026 : 2025;
      const wx = await iceLedgerApi.getWeather(year);
      const tranches = wx.curve.weeks.map((w) => w.trancheLitres);
      setWeatherInfo(wx);
      setCustomTranches(tranches);
      await load(policy, {}, false, tranches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Leh weather curve.');
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleApplyActual = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(actualInput));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const nextOverrides = { ...weekOverrides, [String(selectedWeekIdx)]: parsed };
    setWeekOverrides(nextOverrides);
    load(policy, nextOverrides, false, customTranches);
  };

  const handleClearOverrides = () => {
    setWeekOverrides({});
    load(policy, {}, false, customTranches);
  };

  if (loading) return <PageSkeleton cards={3} />;
  if (error && !data) {
    return <ErrorBanner message={error} onRetry={() => load(policy, weekOverrides, true)} />;
  }
  if (!data) return null;

  const { plan, fcfsComparison, iceledgerComparison } = data;
  const currentWeek = plan.weeks[selectedWeekIdx] ?? plan.weeks[0]!;
  const villageIds = plan.perVillage.map((v) => v.villageId);

  const meltCurveData = plan.weeks.map((w) => ({
    week: `W${w.weekNumber}`,
    Tranche: w.effectiveTranche,
    isOverridden: w.isOverridden,
    shortageMode: w.shortageMode,
  }));

  const cumulativeStackedData = plan.weeks.map((w) => ({
    week: `W${w.weekNumber}`,
    ...w.cumulative,
  }));

  const fcfsWeek = fcfsComparison?.weeks[selectedWeekIdx] ?? null;
  const iceWeek = iceledgerComparison?.weeks[selectedWeekIdx] ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB] inline-flex items-center gap-1.5">
            <CalendarRange className="w-3.5 h-3.5" />
            Time-Phased Weekly Release · Simulated Melt Curve
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Season Plan
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Real melt varies with weather. Managers can enter the actual figure and the plan updates.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 shrink-0 self-start sm:self-auto">
          Simulated melt curve · Not a forecast
        </span>
      </div>

      {/* Policy Selector + Replan Notice */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {POLICIES.map((p) => {
            const active = policy === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => handlePolicyChange(p)}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  active
                    ? 'bg-[#102A43] text-white border-[#102A43]'
                    : 'bg-white text-[#172B4D] border-slate-300 hover:bg-slate-50'
                }`}
              >
                {POLICY_META[p].name}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 flex-wrap text-xs">
          {plan.replannedFromWeek !== null && (
            <span className="px-2.5 py-1 rounded-full bg-[#BDEBFA]/50 text-[#102A43] border border-[#2D9CDB]/40 font-semibold">
              Re-planned from week {plan.replannedFromWeek}
            </span>
          )}
          {Object.keys(weekOverrides).length > 0 && (
            <button
              type="button"
              onClick={handleClearOverrides}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-[#172B4D] hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset melt curve
            </button>
          )}
          {updating && <span className="text-[#2D9CDB] font-medium">Updating…</span>}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load(policy, weekOverrides, false, customTranches)} />}

      {/* Real Leh Weather Positive Degree-Day Curve Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CloudSun className="w-5 h-5 text-[#2D9CDB] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#102A43]">
                Release Curve Source (Default vs Real Leh Spring Weather)
              </h2>
              <p className="text-xs text-[#64748B]">
                Uses real daily Leh max temperatures (Open-Meteo Archive) converted to Positive Degree-Days (Σ max(0, T_max °C)).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {[
              { id: 'default' as const, label: 'Default Simulated' },
              { id: '2025' as const, label: 'Leh 2025 Spring (PDD)' },
              { id: '2026' as const, label: 'Leh 2026 Spring (PDD)' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={weatherLoading}
                onClick={() => handleSelectWeatherCurve(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  curveMode === opt.id
                    ? 'bg-[#2D9CDB] text-white border-[#2D9CDB]'
                    : 'bg-slate-50 text-[#172B4D] border-slate-300 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {weatherLoading && (
          <p className="text-xs text-[#2D9CDB] font-medium">Fetching real Leh temperatures from Open-Meteo via Lambda…</p>
        )}

        {weatherInfo && (
          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#102A43]">
                {weatherInfo.sourceNote} ({weatherInfo.curve.startDate} → {weatherInfo.curve.endDate})
              </span>
              <span className="text-[#64748B] tabular-nums">
                Total PDD: <strong>{weatherInfo.curve.totalPdd}°C·d</strong>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5 text-[10px]">
              {weatherInfo.curve.weeks.map((w) => (
                <div
                  key={w.weekIndex}
                  className={`rounded border px-2 py-1.5 tabular-nums ${
                    w.weekIndex === selectedWeekIdx
                      ? 'bg-[#102A43] text-white border-[#102A43]'
                      : 'bg-white text-[#172B4D] border-slate-200'
                  }`}
                >
                  <div className="font-bold">W{w.weekNumber}</div>
                  <div className="opacity-80">{w.avgMaxTempC}°C max</div>
                  <div className="opacity-80">PDD {w.daytimePdd}</div>
                  <div className="font-semibold">{formatLitres(w.trancheLitres)}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-amber-800">{weatherInfo.curve.disclaimer}</p>
          </div>
        )}
      </div>

      {/* Melt-Curve Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#102A43]">
              Simulated Melt Curve (Weekly Release Tranches)
            </h2>
            <p className="text-xs text-[#64748B]">
              Total planned: {formatLitres(plan.totals.totalPlannedTranches)} · Effective season
              total: <strong className="text-[#102A43]">{formatLitres(plan.totals.totalTranches)}</strong>
            </p>
          </div>
          <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full font-medium">
            Amber bars = Shortage mode week
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={meltCurveData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="week" tick={{ fill: '#172B4D', fontSize: 12 }} />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11 }}
                tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'transparent' }}
                formatter={(value: number) => [formatLitres(value), 'Weekly Tranche']}
                contentStyle={{ borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}
              />
              <Bar dataKey="Tranche" radius={[4, 4, 0, 0]}>
                {meltCurveData.map((entry, idx) => (
                  <Cell
                    key={entry.week}
                    fill={
                      idx === selectedWeekIdx
                        ? '#102A43'
                        : entry.isOverridden
                          ? '#2D9CDB'
                          : entry.shortageMode
                            ? '#D97706'
                            : '#94A3B8'
                    }
                    className="cursor-pointer"
                    onClick={() => setSelectedWeekIdx(idx)}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Week Slider + Play + Actual Melt Override */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (selectedWeekIdx >= plan.weeks.length - 1 && !playing) {
                    setSelectedWeekIdx(0);
                  }
                  setPlaying((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D9CDB] text-white text-xs font-semibold hover:bg-[#163A5F] transition-colors"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <span className="text-sm font-bold text-[#102A43]">
                {currentWeek.weekLabel} of {plan.weeks.length}
              </span>
              {currentWeek.shortageMode && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                  <AlertTriangle className="w-3 h-3" />
                  Shortage mode
                </span>
              )}
            </div>
            <span className="text-xs text-[#64748B] tabular-nums">
              Tranche: <strong className="text-[#102A43]">{formatLitres(currentWeek.effectiveTranche)}</strong>
              {currentWeek.isOverridden && ' (actual override)'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={plan.weeks.length - 1}
            step={1}
            value={selectedWeekIdx}
            onChange={(e) => {
              setPlaying(false);
              setSelectedWeekIdx(Number(e.target.value));
            }}
            className="w-full h-2 rounded-lg cursor-pointer water-slider"
            aria-label="Select week"
          />
          <div className="flex justify-between text-[11px] text-[#64748B]">
            {plan.weeks.map((w) => (
              <span key={w.weekIndex} className={w.weekIndex === selectedWeekIdx ? 'font-bold text-[#102A43]' : ''}>
                W{w.weekNumber}
              </span>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleApplyActual}
          className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-6 space-y-2"
        >
          <label
            htmlFor="actual-melt-input"
            className="block text-xs font-semibold text-[#102A43]"
          >
            Actual melt this week (L) — {currentWeek.weekLabel}
          </label>
          <div className="flex gap-2">
            <input
              id="actual-melt-input"
              type="number"
              min={0}
              step={500}
              value={actualInput}
              onChange={(e) => setActualInput(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:border-[#2D9CDB]"
            />
            <button
              type="submit"
              disabled={updating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102A43] text-white text-xs font-semibold hover:bg-[#163A5F] disabled:opacity-50 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-plan
            </button>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Weeks after {currentWeek.weekLabel} keep their planned tranches; unmet demand carries forward.
          </p>
        </form>
      </div>

      {/* Cumulative Stacked Bar Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#102A43]">
          Cumulative Allocation per Village ({POLICY_META[policy].name})
        </h2>
        <p className="text-xs text-[#64748B] mb-4">
          Running total received by each village from Week 1 through Week {plan.weeks.length}.
        </p>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cumulativeStackedData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="week" tick={{ fill: '#172B4D', fontSize: 12 }} />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11 }}
                tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'transparent' }}
                formatter={(value: number) => [formatLitres(value), '']}
                contentStyle={{ borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 600 }} />
              {villageIds.map((vid) => (
                <Bar
                  key={vid}
                  dataKey={vid}
                  name={`Village ${vid}`}
                  stackId="cum"
                  fill={VILLAGE_COLORS[vid] ?? '#2D9CDB'}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Cumulative % at Selected Week + Side-by-Side FCFS vs IceLedger Mini View */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-base font-semibold text-[#102A43]">
            Cumulative Fulfilment at {currentWeek.weekLabel} ({POLICY_META[policy].short})
          </h2>
          <div className="space-y-3">
            {plan.perVillage.map((pv) => {
              const cumVal = currentWeek.cumulative[pv.villageId] ?? 0;
              const pct = currentWeek.cumulativePercent[pv.villageId] ?? 0;
              const isZero = cumVal === 0;
              return (
                <div key={pv.villageId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-[#102A43]">
                      {pv.villageName}{' '}
                      <span className="font-normal text-[#64748B]">({pv.urgency})</span>
                    </span>
                    <span
                      className={`tabular-nums font-semibold ${
                        isZero ? 'text-red-700' : 'text-[#102A43]'
                      }`}
                    >
                      {isZero ? '0 L ✕' : `${formatLitres(cumVal)} (${pct}%)`}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isZero ? 'bg-red-500' : 'bg-[#2D9CDB]'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Mini Side-by-Side: FCFS vs IceLedger at selected week */}
        {fcfsWeek && iceWeek && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-[#102A43]">
                FCFS vs IceLedger at {currentWeek.weekLabel}
              </h2>
              <p className="text-xs text-[#64748B]">
                Cumulative litres received through {currentWeek.weekLabel} (red = starved at 0 L).
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Village</th>
                    <th className="px-3 py-2.5 font-semibold text-right">FCFS Cum.</th>
                    <th className="px-4 py-2.5 font-semibold text-right bg-[#BDEBFA]/25 text-[#102A43]">
                      IceLedger Cum.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plan.perVillage.map((pv) => {
                    const fCum = fcfsWeek.cumulative[pv.villageId] ?? 0;
                    const iCum = iceWeek.cumulative[pv.villageId] ?? 0;
                    return (
                      <tr key={pv.villageId}>
                        <td className="px-4 py-2.5 font-semibold text-[#102A43]">
                          {pv.villageName}
                          <span className="ml-1.5 text-[10px] font-normal text-[#64748B]">
                            ({pv.urgency})
                          </span>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold ${
                            fCum === 0 ? 'bg-red-50 text-red-700' : ''
                          }`}
                        >
                          {fCum === 0 ? '0 L ✕' : formatLitres(fCum)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-bold ${
                            iCum === 0
                              ? 'bg-red-50 text-red-700'
                              : 'bg-[#BDEBFA]/15 text-[#102A43]'
                          }`}
                        >
                          {iCum === 0 ? '0 L ✕' : formatLitres(iCum)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Season-End Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-wrap gap-6 justify-between items-center text-sm">
        <div className="space-y-0.5">
          <p className="text-xs uppercase tracking-wider text-[#64748B] font-semibold">
            Season-End Outcome ({POLICY_META[policy].name})
          </p>
          <p className="text-[#102A43] font-bold tabular-nums">
            Total Allocated: {formatLitres(plan.totals.totalAllocated)} /{' '}
            {formatLitres(plan.totals.totalTranches)}
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          <span
            className={`px-3 py-1.5 rounded-lg font-bold ${
              plan.metrics.floorsMet === plan.metrics.totalVillages
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            Floors met: {plan.metrics.floorsMet}/{plan.metrics.totalVillages}
          </span>
          <span
            className={`px-3 py-1.5 rounded-lg font-bold ${
              plan.metrics.entitlementViolationsCount === 0
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            Entitlement violations: {plan.metrics.entitlementViolationsCount}
          </span>
          <span
            className={`px-3 py-1.5 rounded-lg font-bold ${
              plan.metrics.starvedCount === 0
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            Starved: {plan.metrics.starvedCount}
          </span>
        </div>
      </div>
    </div>
  );
}
