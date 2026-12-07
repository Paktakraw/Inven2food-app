import { todayBangkok, type Unit } from './format'
import type { CheckInArgs } from './db'
import { th } from './th'

/** What the "ซื้อจริง" card holds while it is being filled in (strings, as typed). */
export type PurchaseDraft = {
  itemId: string
  /** One id per card; sent as p_request_id so a repeated submit returns the same lot. */
  requestId: string
  unitName: string
  qty: string
  factor: string
  baseUnit: Unit | ''
  totalPrice: string
  days: string
  opening: boolean
}

/** Unit cost per base unit = total price / (quantity bought x base units per purchase unit). Not rounded. */
export function unitCostPerBase(totalPrice: number, qty: number, factor: number): number {
  return totalPrice / (qty * factor)
}

const DAY_MS = 86_400_000
const utc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Expiry date (ISO) = purchase date + days; null days means no expiry. */
export function expiresOnFromDays(days: number | null, today: string = todayBangkok()): string | null {
  if (days === null) return null
  return new Date(utc(today) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from today to the expiry date: 0 on the day, negative after it, null with no expiry. */
export function daysLeft(expiresOn: string | null, today: string = todayBangkok()): number | null {
  if (expiresOn === null) return null
  return Math.round((utc(expiresOn) - utc(today)) / DAY_MS)
}

const DECIMAL = /^\d+(\.\d+)?$/
const INTEGER = /^\d+$/

export type PurchaseErrors = Partial<Record<'unit' | 'qty' | 'factor' | 'base' | 'price' | 'days', string>>

/**
 * Check a card before sending it. `lockedBase` is the ingredient's base unit when it already has one
 * (then none is sent); null on the first purchase, when the card must name one.
 */
export function validatePurchase(
  d: PurchaseDraft,
  lockedBase: Unit | null,
): { errors: PurchaseErrors; args: CheckInArgs | null } {
  const t = th.purchase
  const errors: PurchaseErrors = {}
  const unitName = d.unitName.trim()
  const qty = d.qty.trim()
  const factor = d.factor.trim()
  const price = d.totalPrice.trim()
  const days = d.days.trim()

  if (unitName === '') errors.unit = t.valUnit
  if (!DECIMAL.test(qty) || Number(qty) <= 0) errors.qty = t.valQty
  if (!DECIMAL.test(factor) || Number(factor) <= 0) errors.factor = t.valFactor
  if (lockedBase === null && d.baseUnit === '') errors.base = t.valBase
  if (!DECIMAL.test(price)) errors.price = t.valPrice
  if (days !== '' && !INTEGER.test(days)) errors.days = t.valDays

  if (Object.keys(errors).length > 0) return { errors, args: null }
  return {
    errors,
    args: {
      p_request_id: d.requestId,
      p_item_id: d.itemId,
      p_unit_name: unitName,
      p_qty: Number(qty),
      p_factor: Number(factor),
      p_total_price: Number(price),
      p_days: days === '' ? null : Number(days),
      p_base_unit: lockedBase === null ? d.baseUnit : null,
      p_zone: null,
      p_opening: d.opening,
    },
  }
}
