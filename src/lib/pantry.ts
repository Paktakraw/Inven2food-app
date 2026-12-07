type LotLike = { expires_on: string | null; qty_remaining: number }

const isUsable = (l: LotLike, today: string) => l.qty_remaining > 0 && (l.expires_on === null || l.expires_on >= today)

/** Soonest expiry date among lots that still have stock and are not expired (a lot expiring today counts); null if none. */
export function earliestExpiry(lots: LotLike[], today: string): string | null {
  let best: string | null = null
  for (const l of lots) {
    if (l.expires_on === null || !isUsable(l, today)) continue
    if (best === null || l.expires_on < best) best = l.expires_on
  }
  return best
}

/** Lots that still have stock but are past their expiry date. */
export function expiredLotCount(lots: LotLike[], today: string): number {
  return lots.filter((l) => l.qty_remaining > 0 && l.expires_on !== null && l.expires_on < today).length
}

/** Soonest date first, no date last, ties by name. */
export function sortByExpiry<T extends { name: string }>(rows: T[], dateOf: (row: T) => string | null): T[] {
  return [...rows].sort((a, b) => {
    const da = dateOf(a)
    const db = dateOf(b)
    if (da !== db) {
      if (da === null) return 1
      if (db === null) return -1
      return da.localeCompare(db)
    }
    return a.name.localeCompare(b.name, 'th')
  })
}
