import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { estimateMenuCost, menuCostMissing, type CostItem, type CostLot } from './cost'

const TODAY = '2026-12-04'
const item = (ingredient_id: string, qty: number, yield_pct = 100): CostItem => ({ ingredient_id, qty, yield_pct })
const lot = (ingredient_id: string, qty_remaining: number, unit_cost: number, expires_on: string | null = null): CostLot => ({
  ingredient_id,
  qty_remaining,
  unit_cost,
  expires_on,
})

describe('estimateMenuCost', () => {
  it('returns 0 for no items', () => {
    expect(estimateMenuCost([], [lot('a', 1, 1)], TODAY)).toBe(0)
  })

  it('returns 0 when there are no usable lots', () => {
    expect(estimateMenuCost([item('egg', 2)], [], TODAY)).toBe(0)
    expect(estimateMenuCost([item('egg', 2)], [lot('pork', 10, 5)], TODAY)).toBe(0)
  })

  it('uses the weighted average cost across lots', () => {
    const lots = [lot('egg', 10, 2), lot('egg', 10, 3)]
    expect(estimateMenuCost([item('egg', 2)], lots, TODAY)).toBeCloseTo(5, 10)
  })

  it('weights by remaining quantity', () => {
    const lots = [lot('egg', 30, 2), lot('egg', 10, 6)]
    expect(estimateMenuCost([item('egg', 1)], lots, TODAY)).toBeCloseTo(3, 10)
  })

  it('divides by yield so waste is included', () => {
    expect(estimateMenuCost([item('pork', 100, 85)], [lot('pork', 1000, 0.2)], TODAY)).toBeCloseTo(23.5294117647, 8)
  })

  it('excludes expired lots but keeps lots expiring today', () => {
    const lots = [lot('egg', 10, 100, '2026-12-03'), lot('egg', 10, 2, '2026-12-04')]
    expect(estimateMenuCost([item('egg', 1)], lots, TODAY)).toBeCloseTo(2, 10)
  })

  it('counts only expired lots as no usable lots', () => {
    expect(estimateMenuCost([item('egg', 1)], [lot('egg', 10, 2, '2026-01-01')], TODAY)).toBe(0)
  })

  it('includes lots with no expiry', () => {
    const lots = [lot('egg', 10, 2, null), lot('egg', 10, 4, '2027-01-01')]
    expect(estimateMenuCost([item('egg', 1)], lots, TODAY)).toBeCloseTo(3, 10)
  })

  it('ignores empty lots', () => {
    const lots = [lot('egg', 0, 100), lot('egg', 5, 2)]
    expect(estimateMenuCost([item('egg', 1)], lots, TODAY)).toBeCloseTo(2, 10)
  })

  it('sums several ingredients and treats a missing one as 0', () => {
    const lots = [lot('egg', 10, 2), lot('pork', 100, 0.5)]
    const items = [item('egg', 2), item('pork', 100), item('salt', 5)]
    expect(estimateMenuCost(items, lots, TODAY)).toBeCloseTo(4 + 50, 10)
  })
})

describe('menuCostMissing', () => {
  it('is empty when every ingredient has a usable lot', () => {
    const lots = [lot('egg', 10, 2), lot('pork', 100, 0.5)]
    expect(menuCostMissing([item('egg', 2), item('pork', 100)], lots, TODAY)).toEqual([])
  })
  it('lists ingredients with no lot at all', () => {
    const lots = [lot('egg', 10, 2)]
    expect(menuCostMissing([item('egg', 2), item('salt', 5)], lots, TODAY)).toEqual(['salt'])
  })
  it('lists ingredients whose lots are all expired or empty', () => {
    const lots = [lot('egg', 10, 2, '2026-12-03'), lot('pork', 0, 0.5), lot('milk', 5, 1, TODAY)]
    expect(menuCostMissing([item('egg', 2), item('pork', 100), item('milk', 50)], lots, TODAY)).toEqual(['egg', 'pork'])
  })
  it('agrees with estimateMenuCost: exactly the missing ones add nothing', () => {
    const lots = [lot('egg', 10, 2)]
    const items = [item('egg', 2), item('salt', 5)]
    expect(menuCostMissing(items, lots, TODAY)).toEqual(['salt'])
    expect(estimateMenuCost(items, lots, TODAY)).toBeCloseTo(4, 10)
  })
})

describe('estimateMenuCost default today', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('uses the Bangkok date: 18:00 UTC is already the next day in Bangkok', () => {
    vi.setSystemTime(new Date('2026-12-04T18:00:00Z'))
    const lots = [{ ingredient_id: 'a', qty_remaining: 1, unit_cost: 7, expires_on: '2026-12-04' }]
    expect(estimateMenuCost([{ ingredient_id: 'a', qty: 1, yield_pct: 100 }], lots)).toBe(0)
  })

  it('keeps the lot while it is still the same day in Bangkok', () => {
    vi.setSystemTime(new Date('2026-12-04T16:00:00Z'))
    const lots = [{ ingredient_id: 'a', qty_remaining: 1, unit_cost: 7, expires_on: '2026-12-04' }]
    expect(estimateMenuCost([{ ingredient_id: 'a', qty: 1, yield_pct: 100 }], lots)).toBe(7)
  })
})

describe('estimateMenuCost with a batch size', () => {
  it('divides the batch cost by the number of plates the batch makes', () => {
    // 3 eggs per batch of 3 plates at 4 baht each: 12 baht per batch, 4 baht per plate
    expect(estimateMenuCost([item('egg', 3)], [lot('egg', 30, 4)], TODAY, 3)).toBeCloseTo(4, 10)
  })
  it('a batch size of 1 is the default', () => {
    expect(estimateMenuCost([item('egg', 2)], [lot('egg', 30, 4)], TODAY)).toBeCloseTo(8, 10)
    expect(estimateMenuCost([item('egg', 2)], [lot('egg', 30, 4)], TODAY, 1)).toBeCloseTo(8, 10)
  })
  it('combines with yield', () => {
    // 1 egg per batch of 2 at 50 percent yield: 2 eggs per batch, 8 baht, 4 baht per plate
    expect(estimateMenuCost([item('egg', 1, 50)], [lot('egg', 30, 4)], TODAY, 2)).toBeCloseTo(4, 10)
  })
})
