export interface WeightedCapItem {
  id: string;
  cap: number;
  weight: number;
}

/**
 * Deterministic water-filling + largest-remainder integer distribution.
 *
 * Guarantees:
 * - Integer outputs only.
 * - Sum of allocations === min(total, sum(caps)).
 * - For every item: 0 <= alloc[id] <= cap.
 * - Terminates in at most (items.length + 1) iterations.
 * - Ties in largest-remainder go to village id ascending.
 */
export function distributeWithCaps(
  total: number,
  items: WeightedCapItem[]
): Record<string, number> {
  const allocations: Record<string, number> = {};
  for (const item of items) {
    allocations[item.id] = 0;
  }

  const targetTotal = Math.max(0, Math.floor(total));
  if (targetTotal === 0 || items.length === 0) {
    return allocations;
  }

  const totalCap = items.reduce((sum, item) => sum + Math.max(0, Math.floor(item.cap)), 0);
  if (totalCap === 0) {
    return allocations;
  }

  if (targetTotal >= totalCap) {
    for (const item of items) {
      allocations[item.id] = Math.max(0, Math.floor(item.cap));
    }
    return allocations;
  }

  // Sort deterministically by id ascending so every pass has stable ordering
  let active = items
    .map((item) => ({
      id: item.id,
      cap: Math.max(0, Math.floor(item.cap)),
      weight: item.weight > 0 && Number.isFinite(item.weight) ? item.weight : 0,
    }))
    .filter((item) => item.cap > 0)
    .sort((a, b) => a.id.localeCompare(b.id));

  let remaining = targetTotal;
  const maxIterations = items.length + 1;

  for (let iter = 0; iter < maxIterations; iter++) {
    if (remaining <= 0 || active.length === 0) {
      break;
    }

    const activeTotalCap = active.reduce((s, item) => s + (item.cap - (allocations[item.id] ?? 0)), 0);
    if (remaining >= activeTotalCap) {
      for (const item of active) {
        allocations[item.id] = item.cap;
      }
      remaining = 0;
      break;
    }

    const rawWeightSum = active.reduce((s, item) => s + item.weight, 0);
    const useEqualFallback = rawWeightSum <= 0;
    const effectiveWeightSum = useEqualFallback ? active.length : rawWeightSum;

    const shares = active.map((item) => {
      const room = item.cap - (allocations[item.id] ?? 0);
      const effWeight = useEqualFallback ? 1 : item.weight;
      const exact = (remaining * effWeight) / effectiveWeightSum;
      return { item, room, exact };
    });

    const capped = shares.filter((s) => s.exact >= s.room);
    if (capped.length > 0) {
      const cappedIds = new Set<string>();
      for (const entry of capped) {
        allocations[entry.item.id] = entry.item.cap;
        remaining -= entry.room;
        cappedIds.add(entry.item.id);
      }
      active = active.filter((item) => !cappedIds.has(item.id));
      continue;
    }

    // No active item exceeded its cap; apply largest-remainder rounding
    const floored = shares.map((s) => {
      const base = Math.min(s.room, Math.floor(s.exact));
      return {
        id: s.item.id,
        room: s.room,
        base,
        remainder: s.exact - base,
      };
    });

    let distributed = 0;
    for (const entry of floored) {
      allocations[entry.id] = (allocations[entry.id] ?? 0) + entry.base;
      distributed += entry.base;
    }

    let leftover = remaining - distributed;
    if (leftover > 0) {
      const eligible = floored
        .filter((e) => e.base < e.room)
        .sort((a, b) => {
          const diff = b.remainder - a.remainder;
          if (Math.abs(diff) > 1e-12) return diff;
          return a.id.localeCompare(b.id);
        });

      for (const entry of eligible) {
        if (leftover <= 0) break;
        const current = allocations[entry.id] ?? 0;
        const target = items.find((i) => i.id === entry.id);
        const cap = target ? Math.max(0, Math.floor(target.cap)) : current;
        if (current < cap) {
          allocations[entry.id] = current + 1;
          leftover -= 1;
        }
      }
    }

    remaining = leftover;
    break;
  }

  return allocations;
}
