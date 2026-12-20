'use client';

import { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Save, CheckCircle2, AlertTriangle } from 'lucide-react';
import { iceLedgerApi } from '@/lib/api';
import { formatLitres } from '@/lib/format';
import type { CropStage, UrgencyLevel, WaterRequestRecord } from '@/lib/types';
import {
  ErrorBanner,
  InfoHint,
  PageSkeleton,
  SEASONAL_BUDGET_TOOLTIP,
} from '@/components/StatusViews';

const CROP_STAGES: CropStage[] = ['Maturity', 'Establishment', 'Vegetative', 'Flowering'];
const URGENCY_LEVELS: UrgencyLevel[] = ['Low', 'Medium', 'High', 'Critical'];

type RowDraft = {
  crop: string;
  cropStage: CropStage;
  areaHa: number;
  urgency: UrgencyLevel;
  requested: number;
  minimum: number;
  entitlement: number;
  previousFulfilment: number;
};

export default function RequestsPage() {
  const [requests, setRequests] = useState<WaterRequestRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [availableWater, setAvailableWater] = useState(100000);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hydrate = useCallback((reqs: WaterRequestRecord[], available: number) => {
    setRequests(reqs);
    setAvailableWater(available);
    const next: Record<string, RowDraft> = {};
    for (const r of reqs) {
      next[r.villageId] = {
        crop: r.crop,
        cropStage: r.cropStage,
        areaHa: r.areaHa,
        urgency: r.urgency,
        requested: r.requested,
        minimum: r.minimum,
        entitlement: r.entitlement,
        previousFulfilment: r.previousFulfilment,
      };
    }
    setDrafts(next);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const state = await iceLedgerApi.getState();
      hydrate(state.requests, state.reservoir.availableWater);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load requests.');
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    load();
  }, [load]);

  const updateField = <K extends keyof RowDraft>(
    villageId: string,
    field: K,
    value: RowDraft[K]
  ) => {
    setFeedback(null);
    setDrafts((prev) => ({
      ...prev,
      [villageId]: {
        ...prev[villageId]!,
        [field]: value,
      },
    }));
  };

  const handleSave = async (villageId: string) => {
    const draft = drafts[villageId];
    if (!draft) return;
    setFeedback(null);

    if (
      !Number.isInteger(draft.requested) ||
      !Number.isInteger(draft.minimum) ||
      !Number.isInteger(draft.entitlement) ||
      draft.requested < 0 ||
      draft.minimum < 0 ||
      draft.entitlement < 0
    ) {
      setFeedback({
        type: 'err',
        text: `Village ${villageId}: request, minimum, and entitlement must be non-negative integer litres.`,
      });
      return;
    }

    if (draft.minimum > draft.requested) {
      setFeedback({
        type: 'err',
        text: `Village ${villageId}: minimum (${formatLitres(draft.minimum)}) cannot exceed request (${formatLitres(draft.requested)}).`,
      });
      return;
    }

    setSavingId(villageId);
    try {
      const res = await iceLedgerApi.updateRequest(villageId, draft);
      setRequests((prev) =>
        prev.map((r) => (r.villageId === villageId ? res.request : r))
      );
      setFeedback({
        type: 'ok',
        text: `Saved Village ${villageId}. Re-run Allocate or Compare to see updated results.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save request.',
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setFeedback(null);
    try {
      const res = await iceLedgerApi.resetDemo();
      hydrate(res.requests, res.reservoir.availableWater);
      setFeedback({
        type: 'ok',
        text: 'Demo data restored to exact seed state (100,000 L supply, 160,000 L requested).',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reset demo data.',
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading) return <PageSkeleton cards={2} />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const totalRequested = Object.values(drafts).reduce(
    (s, d) => s + (Number.isFinite(d.requested) ? d.requested : 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2D9CDB]">
            Synthetic Inputs
          </p>
          <h1 className="text-2xl font-bold text-[#102A43] tracking-tight mt-0.5">
            Village Water Requests
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Edit any village&apos;s demand, minimum floor, historical entitlement, crop stage, urgency,
            or cultivated area. Submission order for FCFS is A → B → C → D → E.
          </p>
        </div>

        <button
          onClick={handleReset}
          disabled={resetting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-[#102A43] text-sm font-medium hover:bg-slate-50 disabled:opacity-50 transition-colors shrink-0"
        >
          <RotateCcw className={`w-4 h-4 ${resetting ? 'animate-spin' : ''}`} />
          {resetting ? 'Resetting…' : 'Reset demo data'}
        </button>
      </div>

      {/* Supply vs Demand Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs text-[#64748B] uppercase tracking-wider font-medium inline-flex items-center gap-1.5">
            Seasonal water budget (estimated)
            <InfoHint text={SEASONAL_BUDGET_TOOLTIP} />
          </div>
          <div className="text-xl font-bold text-[#102A43] tabular-nums mt-1">
            {formatLitres(availableWater)}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4">
          <div className="text-xs text-[#64748B] uppercase tracking-wider font-medium">
            Sum of Requests
          </div>
          <div className="text-xl font-bold text-[#102A43] tabular-nums mt-1">
            {formatLitres(totalRequested)}
          </div>
        </div>
        <div
          className={`rounded-xl border px-5 py-4 ${
            totalRequested > availableWater
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-slate-200'
          }`}
        >
          <div
            className={`text-xs uppercase tracking-wider font-medium ${
              totalRequested > availableWater ? 'text-amber-800' : 'text-[#64748B]'
            }`}
          >
            Shortage / Surplus
          </div>
          <div
            className={`text-xl font-bold tabular-nums mt-1 ${
              totalRequested > availableWater ? 'text-amber-900' : 'text-[#102A43]'
            }`}
          >
            {totalRequested > availableWater
              ? `Short by ${formatLitres(totalRequested - availableWater)}`
              : `Surplus ${formatLitres(availableWater - totalRequested)}`}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5 ${
            feedback.type === 'ok'
              ? 'bg-[#BDEBFA]/30 border-[#2D9CDB]/40 text-[#102A43]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#2D9CDB] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Editable Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Village</th>
                <th className="px-3 py-3 font-semibold">Crop &amp; Stage</th>
                <th className="px-3 py-3 font-semibold">Area (ha)</th>
                <th className="px-3 py-3 font-semibold">Urgency</th>
                <th className="px-3 py-3 font-semibold">Request (L)</th>
                <th className="px-3 py-3 font-semibold">Minimum (L)</th>
                <th className="px-3 py-3 font-semibold">Entitlement (L)</th>
                <th className="px-3 py-3 font-semibold">Prior %</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => {
                const d = drafts[r.villageId];
                if (!d) return null;
                const entWarning = d.entitlement > d.requested;
                const minError = d.minimum > d.requested;

                return (
                  <tr key={r.villageId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-[#102A43]">{r.villageName}</div>
                      <div className="text-[11px] text-[#64748B]">ID: {r.villageId}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-1.5 min-w-[140px]">
                        <input
                          type="text"
                          value={d.crop}
                          onChange={(e) => updateField(r.villageId, 'crop', e.target.value)}
                          className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white focus:outline-none focus:border-[#2D9CDB]"
                          aria-label={`${r.villageName} crop`}
                        />
                        <select
                          value={d.cropStage}
                          onChange={(e) =>
                            updateField(r.villageId, 'cropStage', e.target.value as CropStage)
                          }
                          className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white focus:outline-none focus:border-[#2D9CDB]"
                          aria-label={`${r.villageName} crop stage`}
                        >
                          {CROP_STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={d.areaHa}
                        onChange={(e) =>
                          updateField(r.villageId, 'areaHa', Number(e.target.value))
                        }
                        className="w-18 px-2 py-1.5 rounded border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#2D9CDB]"
                        aria-label={`${r.villageName} area`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={d.urgency}
                        onChange={(e) =>
                          updateField(r.villageId, 'urgency', e.target.value as UrgencyLevel)
                        }
                        className="px-2 py-1.5 rounded border border-slate-300 text-xs bg-white focus:outline-none focus:border-[#2D9CDB]"
                        aria-label={`${r.villageName} urgency`}
                      >
                        {URGENCY_LEVELS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={d.requested}
                        onChange={(e) =>
                          updateField(r.villageId, 'requested', Math.round(Number(e.target.value)))
                        }
                        className="w-24 px-2 py-1.5 rounded border border-slate-300 text-xs tabular-nums font-medium focus:outline-none focus:border-[#2D9CDB]"
                        aria-label={`${r.villageName} requested litres`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={d.minimum}
                        onChange={(e) =>
                          updateField(r.villageId, 'minimum', Math.round(Number(e.target.value)))
                        }
                        className={`w-24 px-2 py-1.5 rounded border text-xs tabular-nums focus:outline-none ${
                          minError
                            ? 'border-red-400 bg-red-50 text-red-900'
                            : 'border-slate-300 focus:border-[#2D9CDB]'
                        }`}
                        aria-label={`${r.villageName} minimum litres`}
                      />
                      {minError && (
                        <div className="text-[10px] text-red-700 mt-0.5">Exceeds request</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={d.entitlement}
                        onChange={(e) =>
                          updateField(r.villageId, 'entitlement', Math.round(Number(e.target.value)))
                        }
                        className={`w-24 px-2 py-1.5 rounded border text-xs tabular-nums focus:outline-none ${
                          entWarning
                            ? 'border-amber-400 bg-amber-50'
                            : 'border-slate-300 focus:border-[#2D9CDB]'
                        }`}
                        aria-label={`${r.villageName} entitlement litres`}
                      />
                      {entWarning && (
                        <div className="text-[10px] text-amber-800 mt-0.5">Capped at request</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs tabular-nums text-[#64748B]">
                      {Math.round(d.previousFulfilment * 100)}%
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => handleSave(r.villageId)}
                        disabled={savingId === r.villageId || minError}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A43] text-white text-xs font-medium hover:bg-[#163A5F] disabled:opacity-40 transition-colors"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingId === r.villageId ? 'Saving…' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-[#64748B]">
        Note: Entitlements larger than a village&apos;s request are permitted and automatically
        capped at the requested amount with an explicit warning in allocation results.
      </p>
    </div>
  );
}
