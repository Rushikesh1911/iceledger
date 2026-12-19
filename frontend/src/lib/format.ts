import type { PolicyType } from './types';

export function formatLitres(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} L`;
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

export function formatPercent(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const POLICY_META: Record<
  PolicyType,
  { name: string; short: string; color: string; description: string }
> = {
  fcfs: {
    name: 'First-Come-First-Served',
    short: 'FCFS',
    color: '#64748B',
    description: 'Serves villages strictly by request submission order until supply runs out.',
  },
  equal: {
    name: 'Equal Share',
    short: 'Equal',
    color: '#163A5F',
    description: 'Splits available water evenly using water-filling, ignoring urgency and rights.',
  },
  iceledger: {
    name: 'IceLedger',
    short: 'IceLedger',
    color: '#2D9CDB',
    description: 'Two-stage deterministic policy: hard floors first, then priority-weighted distribution.',
  },
};
