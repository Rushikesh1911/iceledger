import type {
  AllocationRunRecord,
  CompareResponse,
  CropStage,
  HealthResponse,
  LehWeatherResponse,
  PolicyType,
  SeasonResponse,
  StateResponse,
  UrgencyLevel,
  WaterRequestRecord,
} from './types';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000'
).replace(/\/+$/, '');

const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly isTimeout: boolean;

  constructor(message: string, status = 0, code = 'NETWORK_ERROR', isTimeout = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.isTimeout = isTimeout;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
      cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg =
        data?.error?.message ||
        `Request failed with HTTP ${res.status}. Please retry.`;
      throw new ApiError(errMsg, res.status, data?.error?.code ?? 'HTTP_ERROR');
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'The backend API timed out after 15s (Lambda cold start or offline server). Please retry.',
        408,
        'TIMEOUT',
        true
      );
    }
    throw new ApiError(
      `Unable to reach the IceLedger API at ${API_BASE_URL}. Confirm the backend server is running.`,
      0,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export const iceLedgerApi = {
  health(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/health');
  },

  getState(): Promise<StateResponse> {
    return apiFetch<StateResponse>('/state');
  },

  resetDemo(): Promise<StateResponse & { message: string }> {
    return apiFetch<StateResponse & { message: string }>('/seed', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  updateRequest(
    villageId: string,
    payload: Partial<{
      crop: string;
      cropStage: CropStage;
      areaHa: number;
      urgency: UrgencyLevel;
      requested: number;
      minimum: number;
      entitlement: number;
      previousFulfilment: number;
    }>
  ): Promise<{ ok: boolean; request: WaterRequestRecord }> {
    return apiFetch(`/requests/${encodeURIComponent(villageId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  runAllocation(payload: {
    policy: PolicyType;
    availableWaterOverride?: number;
    persist?: boolean;
    config?: { entitlementsAreHard?: boolean };
    label?: string;
  }): Promise<{ ok: boolean; run: AllocationRunRecord; persisted: boolean }> {
    return apiFetch('/allocate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  compare(payload: {
    availableWaterOverride?: number;
    persist?: boolean;
    config?: { entitlementsAreHard?: boolean };
    label?: string;
  }): Promise<CompareResponse> {
    return apiFetch<CompareResponse>('/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listRuns(): Promise<{ ok: boolean; runs: AllocationRunRecord[]; count: number }> {
    return apiFetch('/runs');
  },

  getRun(runId: string): Promise<{ ok: boolean; run: AllocationRunRecord }> {
    return apiFetch(`/runs/${encodeURIComponent(runId)}`);
  },

  approveRun(
    runId: string,
    approvedBy?: string
  ): Promise<{ ok: boolean; run: AllocationRunRecord }> {
    return apiFetch(`/runs/${encodeURIComponent(runId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ approvedBy }),
    });
  },

  clearDemoRuns(): Promise<{
    ok: boolean;
    removedCount: number;
    runs: AllocationRunRecord[];
    count: number;
    message: string;
  }> {
    return apiFetch('/runs/clear-demo', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  planSeason(payload: {
    policy: PolicyType;
    tranches?: number[];
    weekOverrides?: Record<string, number>;
    config?: { entitlementsAreHard?: boolean };
  }): Promise<SeasonResponse> {
    return apiFetch<SeasonResponse>('/season', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getWeather(year: 2024 | 2025 | 2026 = 2025): Promise<LehWeatherResponse> {
    return apiFetch<LehWeatherResponse>(`/weather/${year}`);
  },
};
