import { describe, expect, it } from 'vitest'
import { earliestExpiry, expiredLotCount, sortByExpiry } from './pantry'

const TODAY = '2026-12-07'
const lot = (expires_on: string | null, qty_remaining = 1) => ({ expires_on, qty_remaining })

describe('earliestExpiry', () => {
  it('is the soonest date among usable lots', () => {
    expect(earliestExpiry([lot('2026-12-20'), lot('2026-12-10'), lot(null)], TODAY)).toBe('2026-12-10')
  })
  it('counts a lot that expires today as usable', () => {
    expect(earliestExpiry([lot('2026-12-07'), lot('2026-12-10')], TODAY)).toBe('2026-12-07')
  })
  it('ignores expired and empty lots', () => {
    expect(earliestExpiry([lot('2026-12-06'), lot('2026-12-09', 0), lot('2026-12-15')], TODAY)).toBe('2026-12-15')
  })
  it('is null with no dated usable lot', () => {
    expect(earliestExpiry([lot(null), lot('2026-12-01')], TODAY)).toBeNull()
    expect(earliestExpiry([], TODAY)).toBeNull()
  })
})

describe('expiredLotCount', () => {
  it('counts lots with stock that are past their date', () => {
    expect(expiredLotCount([lot('2026-12-06'), lot('2026-12-01'), lot('2026-12-07'), lot(null), lot('2026-11-01', 0)], TODAY)).toBe(2)
  })
})

describe('sortByExpiry', () => {
  it('puts the soonest date first and no date last, then by name', () => {
    const rows = [
      { name: 'ค', date: null },
      { name: 'ก', date: '2026-12-20' },
      { name: 'ข', date: '2026-12-10' },
      { name: 'ง', date: null },
    ]
    expect(sortByExpiry(rows, (r) => r.date).map((r) => r.name)).toEqual(['ข', 'ก', 'ค', 'ง'])
  })
})
