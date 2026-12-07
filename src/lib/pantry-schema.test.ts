import { describe, expect, it } from 'vitest'
import { addStockSchema, settingsSchema } from './pantry-schema'
import { th } from './th'

const t = th.pantry
const add = { qty: '10', unit_cost: '5', days: '7' }
const settings = { reorder_point: '50', expiry_warn_days: '3' }

type AnySchema = typeof addStockSchema | typeof settingsSchema
const msgs = (schema: AnySchema, v: object) => {
  const r = schema.safeParse(v)
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}:${i.message}`)
}

describe('addStockSchema', () => {
  it('accepts valid input, with and without days', () => {
    expect(msgs(addStockSchema, add)).toEqual([])
    expect(msgs(addStockSchema, { ...add, days: '' })).toEqual([])
  })
  it('accepts a cost of 0 and days of 0', () => {
    expect(msgs(addStockSchema, { ...add, unit_cost: '0', days: '0' })).toEqual([])
  })
  it.each(['', '0', '-1', 'abc', '10000000000'])('rejects qty %j', (qty) => {
    expect(msgs(addStockSchema, { ...add, qty })).toEqual([`qty:${t.valQty}`])
  })
  it.each(['', '-0.1', 'abc', '10000000000'])('rejects cost %j (the cost is required)', (unit_cost) => {
    expect(msgs(addStockSchema, { ...add, unit_cost })).toEqual([`unit_cost:${t.valCost}`])
  })
  it.each(['-1', '1.5', 'x', ' 3 days'])('rejects days %j', (days) => {
    expect(msgs(addStockSchema, { ...add, days })).toEqual([`days:${t.valDays}`])
  })
})

describe('settingsSchema', () => {
  it('accepts a reorder point or none, and whole warning days', () => {
    expect(msgs(settingsSchema, settings)).toEqual([])
    expect(msgs(settingsSchema, { ...settings, reorder_point: '' })).toEqual([])
    expect(msgs(settingsSchema, { reorder_point: '0', expiry_warn_days: '0' })).toEqual([])
  })
  it.each(['-1', 'abc', '1000000000'])('rejects reorder point %j', (reorder_point) => {
    expect(msgs(settingsSchema, { ...settings, reorder_point })).toEqual([`reorder_point:${t.valReorder}`])
  })
  it.each(['', '-1', '2.5', 'abc'])('rejects warning days %j', (expiry_warn_days) => {
    expect(msgs(settingsSchema, { ...settings, expiry_warn_days })).toEqual([`expiry_warn_days:${t.valWarnDays}`])
  })
})
