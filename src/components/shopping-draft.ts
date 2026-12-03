// Local draft of the market-mode rows (ticks and typed values), kept in the browser so a
// refresh or a lost signal does not lose them before "นำเข้าคลัง". Pure helpers, one storage key.

export type DraftZone = 'freezer' | 'fridge' | 'dry'

export type DraftRow = {
  shoppingItemId: string | null
  ingredientId: string
  purchaseUnitId: string
  qty: string
  totalPrice: string
  /** The date as typed (dd/mm/yy, Buddhist year), not ISO, so it is parsed again at submit time. */
  expiresOn: string
  zone: DraftZone
  ticked: boolean
}

const KEY = 'inven2food.shopping-draft'
const ZONES: readonly string[] = ['freezer', 'fridge', 'dry']

function isDraftRow(v: unknown): v is DraftRow {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return (
    (r.shoppingItemId === null || typeof r.shoppingItemId === 'string') &&
    typeof r.ingredientId === 'string' &&
    typeof r.purchaseUnitId === 'string' &&
    typeof r.qty === 'string' &&
    typeof r.totalPrice === 'string' &&
    typeof r.expiresOn === 'string' &&
    typeof r.zone === 'string' &&
    ZONES.includes(r.zone) &&
    typeof r.ticked === 'boolean'
  )
}

/** Saved rows, or [] when nothing is saved, storage is unavailable or the data is malformed. Never throws. */
export function loadDraft(): DraftRow[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isDraftRow)
  } catch {
    return []
  }
}

export function saveDraft(rows: DraftRow[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows))
  } catch {
    // storage full or blocked: the page still works, only the draft is not kept
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}
