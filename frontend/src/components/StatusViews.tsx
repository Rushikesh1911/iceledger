'use client';

import { AlertTriangle, HelpCircle, RefreshCw } from 'lucide-react';
import type { PolicyType } from '@/lib/types';
import { POLICY_META } from '@/lib/format';

export const SEASONAL_BUDGET_TOOLTIP =
  'Total expected melt-water for the season. Real melt arrives week by week; see Season Plan.';

export function InfoHint({ text }: { text: string }) {
  return (
    <span
      title={text}
      aria-label={text}
      className="inline-flex items-center text-[#64748B] hover:text-[#102A43] cursor-help align-middle"
    >
      <HelpCircle className="w-3.5 h-3.5" />
    </span>
  );
}

/**
 * Recharts LabelList content renderer that flags zero-litre allocations in red.
 */
export function renderZeroBarLabel(props: {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  value?: number | string;
}) {
  const numVal = Number(props.value);
  if (!Number.isFinite(numVal) || numVal !== 0) return null;
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  return (
    <text
      x={x + width / 2}
      y={Math.max(12, y - 6)}
      fill="#B91C1C"
      fontSize={10}
      fontWeight={700}
      textAnchor="middle"
    >
      0 L ✕
    </text>
  );
}

export function PageSkeleton({ cards = 4 }: { cards?: number }) {
  const lgCols =
    cards <= 2 ? 'lg:grid-cols-2' : cards === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4';
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-64 bg-slate-200 rounded-lg" />
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${lgCols} gap-4`}>
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-7 w-32 bg-slate-200 rounded" />
            <div className="h-3 w-20 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
      <div className="h-72 bg-white border border-slate-200 rounded-xl p-6" />
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold text-red-900">Unable to load data from backend</h3>
          <p className="text-sm text-red-700 mt-1">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white border border-red-300 text-red-800 text-sm font-medium hover:bg-red-100 transition-colors shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      )}
    </div>
  );
}

export function PolicyBadge({ policy }: { policy: PolicyType }) {
  const styles: Record<PolicyType, string> = {
    fcfs: 'bg-slate-100 text-slate-700 border-slate-300',
    equal: 'bg-[#163A5F]/10 text-[#163A5F] border-[#163A5F]/25',
    iceledger: 'bg-[#BDEBFA]/60 text-[#102A43] border-[#2D9CDB]/50',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[policy]}`}
    >
      {POLICY_META[policy].name}
    </span>
  );
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  const styles: Record<string, string> = {
    Critical: 'bg-red-50 text-red-800 border-red-200',
    High: 'bg-amber-50 text-amber-800 border-amber-200',
    Medium: 'bg-[#BDEBFA]/40 text-[#163A5F] border-[#2D9CDB]/30',
    Low: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
        styles[urgency] ?? styles.Low
      }`}
    >
      {urgency}
    </span>
  );
}
