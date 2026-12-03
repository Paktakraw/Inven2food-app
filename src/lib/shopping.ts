import type { DraftRow, DraftZone } from '@/components/shopping-draft'
import { parseThaiDate, type Unit } from '@/lib/format'
import { th } from '@/lib/th'

export type ShoppingIngredient = { id: string; name: string; base_unit: Unit; default_zone: DraftZone | null }
export type PurchaseUnit = { id: string; ingredient_id: string; name: string; factor: number }
export type ShoppingItem = { id: string; ingredient_id: string; planned_qty: number | null; source: 'manual' | 'low_stock' | 'planned_menu' }
export type LastPurchase = { ingredient_id: string; purchase_unit_id: string; purchase_qty: number; purchase_total_price: number }

const DECIMAL = /^\d+(\.\d+)?$/
/** Plain decimal only: rejects "1e3", "0x10", "-1", " ". */
export const isDecimal = (s: string) => DECIMAL.test(s.trim())

/** A fresh row for a planned item: first purchase unit of the ingredient (or the item's own), default zone. */
export function defaultRow(item: ShoppingItem, ingredient: ShoppingIngredient | undefined, units: PurchaseUnit[]): DraftRow {
  return {
    shoppingItemId: item.id,
    ingredientId: item.ingredient_id,
    purchaseUnitId: units[0]?.id ?? '',
    qty: '',
    totalPrice: '',
    expiresOn: '',
    zone: ingredient?.default_zone ?? 'dry',
    ticked: false,
  }
}

/** Rows worth keeping in the draft: anything the user changed from the defaults. */
export function isTouched(row: DraftRow, def: DraftRow | undefined): boolean {
  return (
    row.ticked ||
    row.qty !== '' ||
    row.totalPrice !== '' ||
    row.expiresOn !== '' ||
    (def !== undefined && (row.purchaseUnitId !== def.purchaseUnitId || row.zone !== def.zone))
  )
}

/** One row per planned item, taking saved values from `saved` when they still make sense. */
export function reconcileRows(
  items: ShoppingItem[],
  saved: DraftRow[],
  ingredients: Map<string, ShoppingIngredient>,
  unitsByIngredient: Map<string, PurchaseUnit[]>,
): DraftRow[] {
  const byItem = new Map(saved.filter((r) => r.shoppingItemId !== null).map((r) => [r.shoppingItemId as string, r]))
  return items.map((item) => {
    const units = unitsByIngredient.get(item.ingredient_id) ?? []
    const def = defaultRow(item, ingredients.get(item.ingredient_id), units)
    const s = byItem.get(item.id)
    if (!s || s.ingredientId !== item.ingredient_id) return def
    const unitOk = units.some((u) => u.id === s.purchaseUnitId)
    return { ...s, purchaseUnitId: unitOk ? s.purchaseUnitId : def.purchaseUnitId, ticked: s.ticked && units.length > 0 }
  })
}

const round2 = (n: number) => String(Math.round(n * 100) / 100)

/**
 * Suggested total price: last purchase total x new qty / last qty, same ingredient and same purchase unit.
 * A suggestion only; the user can overwrite it. Returns '' when there is nothing to suggest.
 */
export function suggestTotal(last: LastPurchase | undefined, qty: string): string {
  if (!last || !isDecimal(qty) || Number(qty) <= 0 || !(last.purchase_qty > 0)) return ''
  return round2((last.purchase_total_price * Number(qty)) / last.purchase_qty)
}

export type RowErrors = { unit?: string; qty?: string; price?: string; date?: string }

export type CheckInItem = {
  shopping_item_id: string | null
  ingredient_id: string
  purchase_unit_id: string
  qty: number
  total_price: number
  expires_on: string | null
  zone: DraftZone
}

/** Validate one ticked row. The date is read from the typed text, so an invalid date is an error, never "no expiry". */
export function validateRow(row: DraftRow): { errors: RowErrors; item: CheckInItem | null } {
  const errors: RowErrors = {}
  const t = th.shopping
  if (row.purchaseUnitId === '') errors.unit = t.valUnit
  if (!isDecimal(row.qty) || Number(row.qty) <= 0 || Number(row.qty) >= 1e9) errors.qty = t.valQty
  if (!isDecimal(row.totalPrice) || Number(row.totalPrice) >= 1e10) errors.price = t.valPrice
  const text = row.expiresOn.trim()
  const iso = text === '' ? null : parseThaiDate(text)
  if (text !== '' && iso === null) errors.date = th.pantry.valDate
  if (Object.keys(errors).length > 0) return { errors, item: null }
  return {
    errors,
    item: {
      shopping_item_id: row.shoppingItemId,
      ingredient_id: row.ingredientId,
      purchase_unit_id: row.purchaseUnitId,
      qty: Number(row.qty),
      total_price: Number(row.totalPrice),
      expires_on: iso,
      zone: row.zone,
    },
  }
}
