import { todayBangkok } from './format'

export type CostItem = { ingredient_id: string; qty: number; yield_pct: number }
export type CostLot = { ingredient_id: string; qty_remaining: number; unit_cost: number; expires_on: string | null }

/**
 * Estimated cost of one plate (spec section 6): for each recipe row, quantity / yield multiplied by the
 * average unit cost of the ingredient's usable lots, weighted by qty_remaining. Expired lots (judged in
 * Asia/Bangkok time) and empty lots are left out; an ingredient with no usable lot counts as 0.
 */
export function estimateMenuCost(items: CostItem[], lots: CostLot[], today: string = todayBangkok()): number {
  return items.reduce((sum, item) => {
    let qty = 0
    let value = 0
    for (const l of lots) {
      if (l.ingredient_id !== item.ingredient_id || l.qty_remaining <= 0) continue
      if (l.expires_on !== null && l.expires_on < today) continue
      qty += l.qty_remaining
      value += l.qty_remaining * l.unit_cost
    }
    if (qty === 0) return sum
    return sum + (item.qty / (item.yield_pct / 100)) * (value / qty)
  }, 0)
}
