import { todayBangkok } from './format'

export type CostItem = { ingredient_id: string; qty: number; yield_pct: number }
export type CostLot = { ingredient_id: string; qty_remaining: number; unit_cost: number; expires_on: string | null }

/**
 * Average unit cost of an ingredient's usable lots, weighted by qty_remaining, or null when it has none.
 * Expired lots (judged in Asia/Bangkok time) and empty lots are left out.
 */
function averageUnitCost(ingredientId: string, lots: CostLot[], today: string): number | null {
  let qty = 0
  let value = 0
  for (const l of lots) {
    if (l.ingredient_id !== ingredientId || l.qty_remaining <= 0) continue
    if (l.expires_on !== null && l.expires_on < today) continue
    qty += l.qty_remaining
    value += l.qty_remaining * l.unit_cost
  }
  return qty === 0 ? null : value / qty
}

/**
 * Estimated cost of one plate: for each recipe row (quantities are per batch), quantity / yield multiplied by the
 * average unit cost of the ingredient's usable lots, summed and divided by the number of plates the batch makes. An ingredient with no usable lot counts as 0, so the
 * result is a lower bound then; use menuCostMissing to tell the user which ingredients are left out.
 */
export function estimateMenuCost(
  items: CostItem[],
  lots: CostLot[],
  today: string = todayBangkok(),
  batchSize: number = 1,
): number {
  const batchCost = items.reduce((sum, item) => {
    const avg = averageUnitCost(item.ingredient_id, lots, today)
    if (avg === null) return sum
    return sum + (item.qty / (item.yield_pct / 100)) * avg
  }, 0)
  return batchCost / batchSize
}

/** Ingredient ids of the recipe that have no usable lot, i.e. the ones estimateMenuCost counts as 0. */
export function menuCostMissing(items: CostItem[], lots: CostLot[], today: string = todayBangkok()): string[] {
  return items.filter((item) => averageUnitCost(item.ingredient_id, lots, today) === null).map((item) => item.ingredient_id)
}
