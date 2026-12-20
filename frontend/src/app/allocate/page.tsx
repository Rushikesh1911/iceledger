'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Play,
  CheckCircle2,
  AlertTriangle,
  Info,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { iceLedgerApi } from '@/lib/api';
import {
  formatLitres,
  formatPercent,
  formatTimestamp,
  POLICY_META,
} from '@/lib/format';
import type { AllocationRunRecord, PolicyType } from '@/lib/types';
import {
  ErrorBanner,
  InfoHint,
  PageSkeleton,
  PolicyBadge,
  SEASONAL_BUDGET_TOOLTIP,
  UrgencyBadge,
} from '@/components/StatusViews';

const POLICIES: PolicyType[] = ['iceledger', 'equal', 'fcfs'];

export default function AllocatePage() {
  const [policy, setPolicy] = useState<PolicyType>('iceledger');
  const [entitlementsAreHard, setEntitlementsAreHard] = useState(true);
  const [run, setRun] = useState<AllocationRunRecord | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [running, setRunning] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadLatest = useCallback(async () => {
    setLoadingInitial(true);
    setError(null);
    try {
      const state = await iceLedgerApi.getState();
      setRun(state.latestRun);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load state.');
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    loadLatest();
  }, [loadLatest]);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setToast(null);
    try {
      const res = await iceLedgerApi.runAllocation({
        policy,
        persist: true,
        config: { entitlementsAreHard },
      });
      setRun(res.run);
      setToast(`Saved allocation run ${res.run.id} (${POLICY_META[policy].short}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleApprove = async () => {
    if (!run || run.approvalStatus === 'approved') return;
    setApproving(true);
    setError(null);
    setToast(null);
    try {
      const res = await iceLedgerApi.approveRun(run.id, 'Water Committee (Demo)');
      setRun(res.run);
      setToast(`Run ${res.run.id} marked as Approved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setApproving(false);
    }
  };

  if (loadingInitial) return <PageSkeleton cards={3} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB]">
            Deterministic Run
          </p>
          <h1 className="text-2xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Run Allocation Policy
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Every run executes on the backend server, writes a structured log line, and persists an
            immutable snapshot.
          </p>
        </div>
      </div>

      {/* Controls Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {POLICIES.map((p) => {
            const active = policy === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPolicy(p)}
                className={`text-left rounded-xl border p-4 transition-all ${
                  active
                    ? 'border-[#2D9CDB] bg-[#BDEBFA]/25 ring-2 ring-[#2D9CDB]/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-[#102A43]">
                    {POLICY_META[p].name}
                  </span>
                  {p === 'iceledger' && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#102A43] text-[#BDEBFA]">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">
                  {POLICY_META[p].description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <label className="inline-flex items-center gap-2.5 text-sm text-[#172B4D] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={entitlementsAreHard}
              onChange={(e) => setEntitlementsAreHard(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-[#2D9CDB]"
            />
            <span>
              <strong>Treat entitlements as hard floors</strong>{' '}
              <span className="text-xs text-[#64748B]">
                (when off, entitlements act only as a priority scoring factor)
              </span>
            </span>
          </label>

          <button
            onClick={handleRun}
            disabled={running}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#102A43] text-white text-sm font-semibold hover:bg-[#163A5F] disabled:opacity-50 transition-colors shrink-0"
          >
            <Play className="w-4 h-4 text-[#BDEBFA]" />
            {running ? 'Running engine…' : 'Run & Save Allocation'}
          </button>
        </div>
      </div>

      {/* How IceLedger Decides Explainer Panel */}
      <details className="bg-[#102A43] text-white rounded-xl p-5 shadow-xs group" open>
        <summary className="cursor-pointer list-none flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Info className="w-4 h-4 text-[#BDEBFA]" />
            <span className="font-semibold text-sm">How IceLedger Decides (Plain-Words Formula)</span>
          </div>
          <span className="text-[11px] text-[#BDEBFA]/80">Demo default weights</span>
        </summary>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 pt-4 border-t border-white/10 text-xs text-slate-200 leading-relaxed">
          <div className="bg-[#163A5F]/60 rounded-lg p-3.5 border border-white/10">
            <p className="font-semibold text-[#BDEBFA] mb-1">Stage 1 · Guaranteed Floors</p>
            <p>
              Each village&apos;s floor is{' '}
              <code className="text-[#BDEBFA]">min(request, max(minimum, entitlement))</code>{' '}
              (or just minimum if hard entitlements are turned off). If total floors exceed supply,
              <strong> SHORTAGE MODE</strong> scales floors proportionally and flags every shortfall.
            </p>
          </div>
          <div className="bg-[#163A5F]/60 rounded-lg p-3.5 border border-white/10">
            <p className="font-semibold text-[#BDEBFA] mb-1">Stage 2 · Priority-Weighted Extra</p>
            <p>
              Remaining water splits across unmet demand weighted by{' '}
              <code className="text-[#BDEBFA]">priority × remainingNeed</code> with capped
              water-filling:
              <br />
              25% entitlement · 25% crop stage · 20% urgency · 15% area · 15% prior fairness.
            </p>
          </div>
          <div className="bg-[#163A5F]/60 rounded-lg p-3.5 border border-white/10">
            <p className="font-semibold text-[#BDEBFA] mb-1">Exact Integer Rounding</p>
            <p>
              Uses the <strong>largest-remainder method</strong> so zero litres are created or lost.
              Ties break alphabetically by village ID. Same inputs always produce identical output.
            </p>
          </div>
        </div>
      </details>

      {error && <ErrorBanner message={error} onRetry={handleRun} />}

      {toast && (
        <div className="rounded-xl border border-[#2D9CDB]/40 bg-[#BDEBFA]/30 px-4 py-3 text-sm text-[#102A43] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#2D9CDB] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {run && (
        <div className="space-y-5">
          {/* Run Header & Approval */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <PolicyBadge policy={run.policy} />
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    run.approvalStatus === 'approved'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-slate-100 text-slate-600 border-slate-300'
                  }`}
                >
                  {run.approvalStatus === 'approved' && (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  )}
                  {run.approvalStatus === 'approved' ? 'Approved' : 'Draft'}
                </span>
                {run.shortageMode && (
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-300">
                    Shortage Mode
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-[#102A43]">{run.label}</p>
              <p className="text-xs text-[#64748B]">
                Run ID: <code>{run.id}</code> · {formatTimestamp(run.timestamp)} · Sum:{' '}
                <strong className="text-[#102A43] tabular-nums">
                  {formatLitres(run.totals.totalAllocated)}
                </strong>{' '}
                / {formatLitres(run.totals.availableWater)}
              </p>
            </div>

              <button
                onClick={handleApprove}
                disabled={approving || run.approvalStatus === 'approved'}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors shrink-0 ${
                  run.approvalStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 cursor-default'
                    : 'bg-[#2D9CDB] text-white hover:bg-[#163A5F]'
                }`}
              >
                {run.approvalStatus === 'approved' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                {run.approvalStatus === 'approved'
                  ? 'Approved'
                  : approving
                    ? 'Approving…'
                    : 'Approve Run'}
              </button>
          </div>

          {/* Violations / Warnings */}
          {run.violations.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span>{run.violations.length} Constraint Violation(s) Flagged</span>
              </div>
              <ul className="space-y-1 text-xs text-red-800 list-disc list-inside">
                {run.violations.map((v, i) => (
                  <li key={`${v.villageId}-${v.type}-${i}`}>
                    <strong>{v.villageName}</strong> ({v.type.replace('_', ' ')}): received{' '}
                    {formatLitres(v.allocated)} vs required {formatLitres(v.required)} (shortfall{' '}
                    {formatLitres(v.shortfall)}) — {v.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {run.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1">
              {run.warnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-900">
                  <strong>Warning:</strong> {w.message}
                </p>
              ))}
            </div>
          )}

          {/* IceLedger Two-Stage Stacked Bar Chart (Stage 1 Floor + Stage 2 Extra) */}
          {run.policy === 'iceledger' && (() => {
            const stage1Total = run.results.reduce((s, r) => s + r.floorAllocated, 0);
            const stage2Total = run.results.reduce((s, r) => s + r.extraAllocated, 0);
            const stackedData = run.results.map((r) => ({
              village: r.villageName,
              Stage1Floor: r.floorAllocated,
              Stage2Extra: r.extraAllocated,
            }));
            return (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#102A43]">
                      IceLedger Two-Stage Breakdown (Floor + Priority Extra)
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Dark = Stage 1 guaranteed floor · Light = Stage 2 priority-weighted share.
                    </p>
                  </div>
                  <div className="text-xs font-semibold text-[#102A43] tabular-nums bg-[#F8FAFC] border border-slate-200 px-3 py-1.5 rounded-lg">
                    {formatLitres(stage1Total)} + {formatLitres(stage2Total)} ={' '}
                    {formatLitres(run.totals.totalAllocated)}
                  </div>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stackedData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="village" tick={{ fill: '#172B4D', fontSize: 12 }} />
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
                      <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 600 }} />
                      <Bar
                        dataKey="Stage1Floor"
                        name="Stage 1: Hard Floor"
                        stackId="ice"
                        fill="#102A43"
                      />
                      <Bar
                        dataKey="Stage2Extra"
                        name="Stage 2: Priority Extra"
                        stackId="ice"
                        fill="#2D9CDB"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })()}

          {/* Per-Village Table with Deterministic Explanations */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Village</th>
                    <th className="px-3 py-3 font-semibold">Urgency / Stage</th>
                    <th className="px-3 py-3 font-semibold text-right">Requested</th>
                    <th className="px-3 py-3 font-semibold text-right">Floor</th>
                    <th className="px-3 py-3 font-semibold text-right">Allocated</th>
                    <th className="px-3 py-3 font-semibold text-right">Unmet</th>
                    <th className="px-3 py-3 font-semibold text-right">Fulfilled</th>
                    <th className="px-3 py-3 font-semibold text-right">Priority</th>
                    <th className="px-4 py-3 font-semibold">Deterministic Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {run.results.map((r) => (
                    <tr
                      key={r.villageId}
                      className={r.belowMinimum || !r.entitlementMet ? 'bg-red-50/40' : 'hover:bg-slate-50/60'}
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap align-top">
                        <div className="font-semibold text-[#102A43]">{r.villageName}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {r.crop} · {r.areaHa} ha
                        </div>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap align-top">
                        <UrgencyBadge urgency={r.urgency} />
                        <div className="text-[11px] text-[#64748B] mt-1">{r.cropStage}</div>
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums align-top">
                        {formatLitres(r.requested)}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[#64748B] align-top">
                        {formatLitres(r.floor)}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums font-bold text-[#102A43] align-top">
                        {formatLitres(r.allocated)}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[#64748B] align-top">
                        {formatLitres(r.unmet)}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums align-top">
                        <span
                          className={`font-semibold ${
                            r.belowMinimum ? 'text-red-700' : 'text-[#102A43]'
                          }`}
                        >
                          {Math.round(r.percentFulfilled)}%
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums align-top">
                        {r.priorityScore !== null ? r.priorityScore.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-3.5 align-top min-w-[280px] max-w-md">
                        <p className="text-xs text-[#172B4D] leading-relaxed">{r.explanation}</p>
                        {r.topFactors.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {r.topFactors.map((f) => (
                              <span
                                key={f.factor}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#BDEBFA]/40 border border-[#2D9CDB]/30 text-[10px] font-medium text-[#102A43]"
                              >
                                <Sparkles className="w-2.5 h-2.5 text-[#2D9CDB]" />
                                {f.label}: +{f.contribution.toFixed(2)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-[#F8FAFC] border-t border-slate-200 px-4 py-3 text-xs text-[#64748B] flex flex-wrap justify-between gap-2">
              <span>
                Invariant check: Σ Allocated ={' '}
                <strong className="text-[#102A43] tabular-nums">
                  {formatLitres(run.totals.totalAllocated)}
                </strong>{' '}
                ≤ Seasonal water budget (estimated) ({formatLitres(run.totals.availableWater)}){' '}
                <InfoHint text={SEASONAL_BUDGET_TOOLTIP} /> · Demand satisfaction:{' '}
                <strong className="text-[#102A43]">
                  {formatPercent(run.metrics.demandSatisfactionRate)}
                </strong>
              </span>
              <span>Weights are demo defaults, configurable by the community.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
