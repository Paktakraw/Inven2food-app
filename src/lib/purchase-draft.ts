// Local drafts of the "ซื้อจริง" cards (what was picked and typed), kept in the browser so a refresh
// or a lost signal does not lose them before "นำเข้าคลัง". Pure helpers, one storage key.
import type { Unit } from './format'
import { UNIT_ORDER } from './format'
import type { PurchaseDraft } from './purchase'

const KEY = 'inven2food.purchase-drafts'

function isDraft(v: unknown): v is PurchaseDraft {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return (
    typeof r.itemId === 'string' &&
    typeof r.requestId === 'string' &&
    typeof r.unitName === 'string' &&
    typeof r.qty === 'string' &&
    typeof r.factor === 'string' &&
    typeof r.baseUnit === 'string' &&
    (r.baseUnit === '' || (UNIT_ORDER as string[]).includes(r.baseUnit)) &&
    typeof r.totalPrice === 'string' &&
    typeof r.days === 'string' &&
    typeof r.opening === 'boolean'
  )
}

/** Saved drafts, or [] when nothing is saved, storage is unavailable or the data is malformed. Never throws. */
export function loadDrafts(): PurchaseDraft[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isDraft)
  } catch {
    return []
  }
}

export function saveDrafts(drafts: PurchaseDraft[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(drafts))
  } catch {
    // storage full or blocked: the page still works, only the drafts are not kept
  }
}

/** A fresh card for a buy list item, with its own request id. */
export function newDraft(itemId: string, defaults: Partial<PurchaseDraft> = {}): PurchaseDraft {
  return {
    itemId,
    requestId: crypto.randomUUID(),
    unitName: '',
    qty: '',
    factor: '',
    baseUnit: '' as Unit | '',
    totalPrice: '',
    days: '',
    opening: false,
    ...defaults,
  }
}
