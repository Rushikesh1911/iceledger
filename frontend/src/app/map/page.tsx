'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Globe2, MapPin, Snowflake, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { iceLedgerApi } from '@/lib/api';
import { formatLitres, POLICY_META } from '@/lib/format';
import type { CompareResponse, LehWeatherResponse, PolicyType } from '@/lib/types';
import { ErrorBanner, PageSkeleton, UrgencyBadge } from '@/components/StatusViews';

const IndiaLadakhMap = dynamic(() => import('@/components/IndiaLadakhMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[460px] rounded-xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center text-sm text-[#64748B]">
      Loading interactive India → Ladakh map…
    </div>
  ),
});

export default function MapPage() {
  const [compare, setCompare] = useState<CompareResponse | null>(null);
  const [weather, setWeather] = useState<LehWeatherResponse | null>(null);
  const [policy, setPolicy] = useState<PolicyType>('iceledger');
  const [viewMode, setViewMode] = useState<'india' | 'ladakh'>('ladakh');
  const [selectedId, setSelectedId] = useState<string>('D');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cmp, wx] = await Promise.all([
        iceLedgerApi.compare({ persist: false }),
        iceLedgerApi.getWeather(2025).catch(() => null),
      ]);
      setCompare(cmp);
      setWeather(wx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageSkeleton cards={2} />;
  if (error || !compare) {
    return <ErrorBanner message={error ?? 'No allocation data returned.'} onRetry={load} />;
  }

  const activeRun =
    policy === 'fcfs'
      ? compare.fcfs
      : policy === 'equal'
        ? compare.equal
        : compare.iceledger;

  const selectedVillage =
    activeRun.results.find((r) => r.villageId === selectedId) ?? activeRun.results[0]!;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB] inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            India → Ladakh Regional View
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Ice Stupa &amp; Village Allocation Map
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Switch policies to watch starved villages turn red under FCFS and protected blue under IceLedger.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 shrink-0 self-start sm:self-auto">
          Illustrative demo pins near Leh
        </span>
      </div>

      {/* Controls Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {(['iceledger', 'fcfs', 'equal'] as PolicyType[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPolicy(p)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                policy === p
                  ? 'bg-[#102A43] text-white border-[#102A43]'
                  : 'bg-white text-[#172B4D] border-slate-300 hover:bg-slate-50'
              }`}
            >
              {POLICY_META[p].name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode('india')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border ${
              viewMode === 'india'
                ? 'bg-[#2D9CDB] text-white border-[#2D9CDB]'
                : 'bg-white text-[#172B4D] border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5" />
            India View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('ladakh')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border ${
              viewMode === 'ladakh'
                ? 'bg-[#2D9CDB] text-white border-[#2D9CDB]'
                : 'bg-white text-[#172B4D] border-slate-300 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            Ladakh Valley View
          </button>
        </div>
      </div>

      {/* Map + Selected Village Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-3">
          <IndiaLadakhMap
            results={activeRun.results}
            viewMode={viewMode}
            selectedVillageId={selectedVillage.villageId}
            onSelectVillage={(id) => {
              setSelectedId(id);
              if (viewMode === 'india') setViewMode('ladakh');
            }}
          />

          {/* Legend */}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
            <div className="flex flex-wrap gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#102A43] border-2 border-[#BDEBFA]" />
                Demo Ice Reservoir
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#2D9CDB]" />
                Floor Protected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-600" />
                Shortfall / Violation
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-red-600" />
                Starved (0 L ✕)
              </span>
            </div>
            <span className="text-[11px]">
              Illustrative layout near Leh — not real surveys or pipe routes.
            </span>
          </div>
        </div>

        {/* Right Detail Card */}
        <div className="lg:col-span-4 space-y-4">
          {weather && (
            <div className="rounded-xl bg-[#102A43] text-white p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#BDEBFA] inline-flex items-center gap-1.5">
                  <Snowflake className="w-3.5 h-3.5" />
                  Live Leh Weather
                </span>
                <span className="text-lg font-bold tabular-nums">
                  {weather.current.temperatureC.toFixed(1)}°C
                </span>
              </div>
              <p className="text-xs text-slate-200">{weather.current.phaseLabel}</p>
              <p className="text-[10px] text-slate-400">
                Humidity {weather.current.humidityPct}% · Wind {weather.current.windKmh} km/h · Open-Meteo
              </p>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
                  Selected Pin · {POLICY_META[policy].short}
                </p>
                <h2 className="text-xl font-bold text-[#102A43] mt-0.5">
                  {selectedVillage.villageName}
                </h2>
                <p className="text-xs text-[#64748B]">
                  {selectedVillage.crop} · {selectedVillage.cropStage} · {selectedVillage.areaHa} ha
                </p>
              </div>
              <UrgencyBadge urgency={selectedVillage.urgency} />
            </div>

            <div
              className={`rounded-lg border p-3 flex items-center gap-2 text-xs font-semibold ${
                selectedVillage.allocated === 0
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : selectedVillage.belowMinimum || !selectedVillage.entitlementMet
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {selectedVillage.allocated === 0 ? (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Starved — received 0 L ✕</span>
                </>
              ) : selectedVillage.belowMinimum || !selectedVillage.entitlementMet ? (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Constraint violation flagged</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Floor protected ({Math.round(selectedVillage.percentFulfilled)}% fulfilled)</span>
                </>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs tabular-nums">
              <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                <dt className="text-[#64748B]">Allocated</dt>
                <dd className="text-base font-bold text-[#102A43] mt-0.5">
                  {formatLitres(selectedVillage.allocated)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                <dt className="text-[#64748B]">Requested</dt>
                <dd className="text-base font-bold text-[#102A43] mt-0.5">
                  {formatLitres(selectedVillage.requested)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                <dt className="text-[#64748B]">Floor</dt>
                <dd className="text-sm font-semibold text-[#102A43] mt-0.5">
                  {formatLitres(selectedVillage.floor)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                <dt className="text-[#64748B]">Unmet</dt>
                <dd className="text-sm font-semibold text-[#102A43] mt-0.5">
                  {formatLitres(selectedVillage.unmet)}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-[#172B4D] leading-relaxed border-t border-slate-100 pt-3">
              {selectedVillage.explanation}
            </p>

            {/* Quick pin selector */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {activeRun.results.map((r) => (
                <button
                  key={r.villageId}
                  type="button"
                  onClick={() => {
                    setSelectedId(r.villageId);
                    setViewMode('ladakh');
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    r.villageId === selectedVillage.villageId
                      ? 'bg-[#102A43] text-white border-[#102A43]'
                      : r.allocated === 0
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-slate-50 text-[#172B4D] border-slate-200'
                  }`}
                >
                  {r.villageId}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
