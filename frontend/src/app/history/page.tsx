'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  GitCompare,
  ShieldCheck,
  Clock,
  FileJson,
} from 'lucide-react';
import { iceLedgerApi } from '@/lib/api';
import { formatLitres, formatPercent, formatTimestamp } from '@/lib/format';
import type { AllocationRunRecord } from '@/lib/types';
import { ErrorBanner, PageSkeleton, PolicyBadge } from '@/components/StatusViews';

export default function HistoryPage() {
  const [runs, setRuns] = useState<AllocationRunRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await iceLedgerApi.listRuns();
      setRuns(res.runs);
      if (res.runs.length > 0 && !selectedId) {
        setSelectedId(res.runs[0]!.id);
        if (res.runs.length > 1) {
          setCompareId(res.runs[1]!.id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load run history.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleApprove = async (runId: string) => {
    setApprovingId(runId);
    try {
      const res = await iceLedgerApi.approveRun(runId, 'Water Committee (Demo)');
      setRuns((prev) => prev.map((r) => (r.id === runId ? res.run : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve run.');
    } finally {
      setApprovingId(null);
    }
  };

  if (loading) return <PageSkeleton cards={2} />;
  if (error && runs.length === 0) return <ErrorBanner message={error} onRetry={load} />;

  const selectedRun = runs.find((r) => r.id === selectedId) ?? runs[0] ?? null;
  const secondRun = compareId ? runs.find((r) => r.id === compareId) ?? null : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB]">
          Audit Trail
        </p>
        <h1 className="text-2xl font-bold text-[#102A43] tracking-tight mt-0.5">
          Allocation Run History
        </h1>
        <p className="text-sm text-[#64748B] mt-1">
          Every saved run stores its exact inputs snapshot, policy weights, results, and approval
          status for full reproducibility.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {runs.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-[#64748B]">
          No saved runs yet. Run an allocation or click Reset demo data on the Requests page.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Runs List */}
          <div className="lg:col-span-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B] px-1">
              {runs.length} Saved Runs
            </div>
            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
              {runs.map((run) => {
                const isSelected = selectedRun?.id === run.id;
                const isCompared = secondRun?.id === run.id;
                return (
                  <div
                    key={run.id}
                    onClick={() => setSelectedId(run.id)}
                    className={`cursor-pointer rounded-xl border p-4 transition-all ${
                      isSelected
                        ? 'border-[#2D9CDB] bg-[#BDEBFA]/20 ring-1 ring-[#2D9CDB]/30'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PolicyBadge policy={run.policy} />
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          run.approvalStatus === 'approved'
                            ? 'bg-[#BDEBFA]/50 text-[#102A43] border-[#2D9CDB]/40'
                            : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {run.approvalStatus}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#102A43] mt-2 leading-snug">
                      {run.label}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-1">
                      <Clock className="w-3 h-3" />
                      <span>{formatTimestamp(run.timestamp)}</span>
                    </div>
                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 text-xs">
                      <span className="tabular-nums text-[#172B4D]">
                        {formatLitres(run.totals.totalAllocated)} /{' '}
                        {formatLitres(run.totals.availableWater)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompareId(isCompared ? null : run.id);
                        }}
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border ${
                          isCompared
                            ? 'bg-[#102A43] text-white border-[#102A43]'
                            : 'bg-white text-[#64748B] border-slate-300 hover:text-[#102A43]'
                        }`}
                      >
                        <GitCompare className="w-3 h-3" />
                        {isCompared ? 'Comparing' : 'Compare'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detail Inspector + Optional 2-Run Comparison */}
          <div className="lg:col-span-8 space-y-6">
            {selectedRun && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <PolicyBadge policy={selectedRun.policy} />
                      <span className="text-xs font-mono text-[#64748B]">{selectedRun.id}</span>
                    </div>
                    <h2 className="text-lg font-bold text-[#102A43] mt-1">{selectedRun.label}</h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {formatTimestamp(selectedRun.timestamp)} · Hard entitlements:{' '}
                      {selectedRun.policySnapshot.entitlementsAreHard ? 'Yes' : 'No'}
                    </p>
                  </div>
                  <button
                    onClick={() => handleApprove(selectedRun.id)}
                    disabled={
                      approvingId === selectedRun.id ||
                      selectedRun.approvalStatus === 'approved'
                    }
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium shrink-0 ${
                      selectedRun.approvalStatus === 'approved'
                        ? 'bg-[#BDEBFA]/40 text-[#102A43] border border-[#2D9CDB]/40'
                        : 'bg-[#2D9CDB] text-white hover:bg-[#163A5F]'
                    }`}
                  >
                    {selectedRun.approvalStatus === 'approved' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Approved
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        {approvingId === selectedRun.id ? 'Approving…' : 'Approve'}
                      </>
                    )}
                  </button>
                </div>

                {/* Policy Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {Object.entries(selectedRun.policySnapshot.weights).map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                      <div className="text-[#64748B] capitalize">{k}</div>
                      <div className="font-semibold text-[#102A43] tabular-nums mt-0.5">
                        {Math.round(v * 100)}%
                      </div>
                    </div>
                  ))}
                </div>

                {/* Results Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 uppercase text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Village</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Requested</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Allocated</th>
                        <th className="px-3 py-2.5 font-semibold text-right">%</th>
                        <th className="px-3 py-2.5 font-semibold">Explanation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedRun.results.map((r) => (
                        <tr
                          key={r.villageId}
                          className={r.belowMinimum || !r.entitlementMet ? 'bg-red-50/40' : ''}
                        >
                          <td className="px-3 py-2.5 font-semibold text-[#102A43] whitespace-nowrap">
                            {r.villageName}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatLitres(r.requested)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#102A43]">
                            {formatLitres(r.allocated)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {Math.round(r.percentFulfilled)}%
                          </td>
                          <td className="px-3 py-2.5 text-[#172B4D] leading-relaxed">
                            {r.explanation}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Raw Inputs Snapshot (collapsible for auditability) */}
                <details className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[#102A43] inline-flex items-center gap-2">
                    <FileJson className="w-4 h-4 text-[#2D9CDB]" />
                    Inspect Exact Inputs Snapshot (JSON)
                  </summary>
                  <pre className="mt-3 text-[11px] leading-relaxed overflow-x-auto max-h-60 bg-[#102A43] text-[#BDEBFA] p-3 rounded-lg">
                    {JSON.stringify(selectedRun.inputsSnapshot, null, 2)}
                  </pre>
                </details>
              </div>
            )}

            {/* Side-by-Side Compare Two Runs */}
            {selectedRun && secondRun && selectedRun.id !== secondRun.id && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#102A43]">
                    <GitCompare className="w-4 h-4 text-[#2D9CDB]" />
                    <span>Comparing Two Saved Runs</span>
                  </div>
                  <div className="text-xs text-[#64748B]">
                    Run A: <code>{selectedRun.id}</code> vs Run B: <code>{secondRun.id}</code>
                  </div>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left tabular-nums">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 uppercase text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Village</th>
                        <th className="px-3 py-2.5 font-semibold text-right">
                          Run A ({selectedRun.policy.toUpperCase()})
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-right">
                          Run B ({secondRun.policy.toUpperCase()})
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-right">Δ (A − B)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedRun.results.map((rA) => {
                        const rB = secondRun.results.find((x) => x.villageId === rA.villageId);
                        const diff = rA.allocated - (rB?.allocated ?? 0);
                        return (
                          <tr key={rA.villageId}>
                            <td className="px-3 py-2.5 font-semibold text-[#102A43]">
                              {rA.villageName}
                            </td>
                            <td className="px-3 py-2.5 text-right">{formatLitres(rA.allocated)}</td>
                            <td className="px-3 py-2.5 text-right">
                              {formatLitres(rB?.allocated ?? 0)}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-semibold ${
                                diff > 0
                                  ? 'text-[#2D9CDB]'
                                  : diff < 0
                                    ? 'text-red-700'
                                    : 'text-[#64748B]'
                              }`}
                            >
                              {diff > 0 ? '+' : ''}
                              {formatLitres(diff)}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-[#F8FAFC] font-semibold">
                        <td className="px-3 py-2.5 text-[#102A43]">Satisfaction Rate</td>
                        <td className="px-3 py-2.5 text-right">
                          {formatPercent(selectedRun.metrics.demandSatisfactionRate, 1)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatPercent(secondRun.metrics.demandSatisfactionRate, 1)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[#64748B]">
                          Viol: {selectedRun.violations.length} vs {secondRun.violations.length}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
