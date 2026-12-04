import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adjustSchema, dateFromText, openingSchema } from './pantry-schema'
import { th } from './th'

const t = th.pantry
const opening = { qty: '5', unit_cost: '2.5', zone: 'dry', expires_on: null, expires_text: '' }
const adjust = { delta: '-1', unit_cost: '', expires_on: null, expires_text: '' }

const msgs = (schema: typeof openingSchema | typeof adjustSchema, v: object) => {
  const r = schema.safeParse(v)
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}:${i.message}`)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-04T03:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('dateFromText', () => {
  it('reads a two-digit Buddhist year', () => {
    expect(dateFromText('01/01/70')).toBe('2027-01-01')
    expect(dateFromText('27/11/69')).toBe('2026-11-27')
    expect(dateFromText('1/1/70')).toBe('2027-01-01')
  })
  it('reads a four-digit Buddhist year', () => {
    expect(dateFromText('01/01/2570')).toBe('2027-01-01')
  })
  it.each(['', 'abc', '32/01/70', '31/02/70', '01/13/70', '01/01', '01/01/7', '01/01/70/1', '1e3'])('rejects %j', (s) => {
    expect(dateFromText(s)).toBeNull()
  })
})

describe('openingSchema', () => {
  it('accepts valid input, with and without a date', () => {
    expect(msgs(openingSchema, opening)).toEqual([])
    expect(msgs(openingSchema, { ...opening, expires_text: '01/01/70', expires_on: '2027-01-01' })).toEqual([])
    expect(msgs(openingSchema, { ...opening, zone: '' })).toEqual([])
  })
  it('accepts a cost of 0', () => expect(msgs(openingSchema, { ...opening, unit_cost: '0' })).toEqual([]))
  it.each(['', '0', '-1', 'abc', '10000000000'])('rejects qty %j', (qty) => {
    expect(msgs(openingSchema, { ...opening, qty })).toEqual([`qty:${t.valQty}`])
  })
  it.each(['', '-0.1', 'abc', '10000000000'])('rejects cost %j', (unit_cost) => {
    expect(msgs(openingSchema, { ...opening, unit_cost })).toEqual([`unit_cost:${t.valCost}`])
  })
  it('rejects an unknown zone', () => {
    expect(msgs(openingSchema, { ...opening, zone: 'attic' })).toHaveLength(1)
  })
  it.each(['32/01/70', '31/02/70', 'abc', '01/01/7'])('rejects malformed date text %j', (expires_text) => {
    expect(msgs(openingSchema, { ...opening, expires_text })).toEqual([`expires_on:${t.valDate}`])
  })
  it('treats the typed text as the source of truth, not expires_on', () => {
    expect(msgs(openingSchema, { ...opening, expires_text: 'zz', expires_on: '2027-01-01' })).toEqual([`expires_on:${t.valDate}`])
    expect(msgs(openingSchema, { ...opening, expires_text: '', expires_on: 'stale' })).toEqual([])
  })
  it('does not itself reject past dates (the database does)', () => {
    expect(msgs(openingSchema, { ...opening, expires_text: '01/01/60' })).toEqual([])
  })
})

describe('adjustSchema', () => {
  it('accepts valid input', () => {
    expect(msgs(adjustSchema, adjust)).toEqual([])
    expect(msgs(adjustSchema, { ...adjust, delta: '3.5', unit_cost: '2' })).toEqual([])
  })
  it.each(['', '0', 'abc', '10000000000', '-10000000000'])('rejects delta %j', (delta) => {
    expect(msgs(adjustSchema, { ...adjust, delta })).toEqual([`delta:${t.valDelta}`])
  })
  it.each(['-1', 'abc', '10000000000'])('rejects cost %j', (unit_cost) => {
    expect(msgs(adjustSchema, { ...adjust, unit_cost })).toEqual([`unit_cost:${t.valCost}`])
  })
  it('rejects bad date text', () => {
    expect(msgs(adjustSchema, { ...adjust, expires_text: '99/99/99' })).toEqual([`expires_on:${t.valDate}`])
  })
})
