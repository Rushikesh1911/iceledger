import { describe, expect, it } from 'vitest';
import { normalizePddToTranches } from '../src/handlers/weather.js';

describe('Leh Weather PDD Curve', () => {
  it('normalizes Positive Degree-Days to exact integer budget with zero litres lost', () => {
    const sample = [
      { startDate: '2025-03-15', endDate: '2025-03-21', avgMaxTempC: -2.3, avgMeanTempC: -6.8, daytimePdd: 1.5 },
      { startDate: '2025-03-22', endDate: '2025-03-28', avgMaxTempC: 3.2, avgMeanTempC: -1.6, daytimePdd: 22.4 },
      { startDate: '2025-03-29', endDate: '2025-04-04', avgMaxTempC: 2.4, avgMeanTempC: -2.8, daytimePdd: 16.7 },
      { startDate: '2025-04-05', endDate: '2025-04-11', avgMaxTempC: 6.0, avgMeanTempC: 1.4, daytimePdd: 42.3 },
      { startDate: '2025-04-12', endDate: '2025-04-18', avgMaxTempC: 11.8, avgMeanTempC: 5.6, daytimePdd: 82.6 },
      { startDate: '2025-04-19', endDate: '2025-04-25', avgMaxTempC: 7.3, avgMeanTempC: 2.7, daytimePdd: 50.9 },
      { startDate: '2025-04-26', endDate: '2025-05-02', avgMaxTempC: 13.0, avgMeanTempC: 5.8, daytimePdd: 90.7 },
      { startDate: '2025-05-03', endDate: '2025-05-09', avgMaxTempC: 15.6, avgMeanTempC: 9.3, daytimePdd: 109.0 },
    ];
    const out = normalizePddToTranches(sample, 100_000);
    const sum = out.weeks.reduce((s, w) => s + w.trancheLitres, 0);
    expect(sum).toBe(100_000);
    for (const w of out.weeks) {
      expect(Number.isInteger(w.trancheLitres)).toBe(true);
      expect(w.trancheLitres).toBeGreaterThanOrEqual(0);
    }
    // Warmest week (W8, PDD 109) gets strictly more than coldest week (W1, PDD 1.5)
    expect(out.weeks[7]!.trancheLitres).toBeGreaterThan(out.weeks[0]!.trancheLitres);
  });

  it('handles all-zero PDD safely with equal fallback', () => {
    const frozen = [
      { startDate: '2025-01-01', endDate: '2025-01-07', avgMaxTempC: -5, avgMeanTempC: -10, daytimePdd: 0 },
      { startDate: '2025-01-08', endDate: '2025-01-14', avgMaxTempC: -4, avgMeanTempC: -9, daytimePdd: 0 },
    ];
    const out = normalizePddToTranches(frozen, 10_000);
    expect(out.weeks.reduce((s, w) => s + w.trancheLitres, 0)).toBe(10_000);
    expect(out.weeks[0]!.trancheLitres).toBe(5_000);
    expect(out.weeks[1]!.trancheLitres).toBe(5_000);
  });
});
