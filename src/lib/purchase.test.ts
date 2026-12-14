import { describe, expect, it } from 'vitest'
import { th } from './th'
import { daysLeft, expiresOnFromDays, unitCostPerBase, validatePurchase, type PurchaseDraft } from './purchase'

const draft = (over: Partial<PurchaseDraft> = {}): PurchaseDraft => ({
  itemId: 'item-1',
  requestId: 'req-1',
  unitName: 'แผง',
  qty: '1',
  factor: '30',
  baseUnit: 'egg',
  totalPrice: '120',
  days: '14',
  opening: false,
  ...over,
})

describe('unitCostPerBase', () => {
  it('divides the total price by quantity x factor', () => {
    expect(unitCostPerBase(120, 1, 30)).toBe(4)
  })
  it('does not round', () => {
    expect(unitCostPerBase(100, 1, 3)).toBeCloseTo(33.3333333333, 9)
  })
  it('allows a free item and a fractional quantity', () => {
    expect(unitCostPerBase(0, 2, 30)).toBe(0)
    expect(unitCostPerBase(60, 0.5, 30)).toBe(4)
  })
})

describe('expiresOnFromDays', () => {
  it('adds the days to today', () => {
    expect(expiresOnFromDays(14, '2026-12-07')).toBe('2026-12-21')
  })
  it('0 days is today', () => {
    expect(expiresOnFromDays(0, '2026-12-07')).toBe('2026-12-07')
  })
  it('crosses a month and a year end', () => {
    expect(expiresOnFromDays(30, '2026-12-07')).toBe('2027-01-06')
  })
  it('null means no expiry', () => {
    expect(expiresOnFromDays(null, '2026-12-07')).toBeNull()
  })
})

describe('daysLeft', () => {
  it('is 0 on the expiry day, negative after it', () => {
    expect(daysLeft('2026-12-07', '2026-12-07')).toBe(0)
    expect(daysLeft('2026-12-06', '2026-12-07')).toBe(-1)
    expect(daysLeft('2026-12-21', '2026-12-07')).toBe(14)
  })
  it('null when there is no expiry', () => {
    expect(daysLeft(null, '2026-12-07')).toBeNull()
  })
})

describe('validatePurchase', () => {
  it('builds the check_in arguments from a complete first purchase', () => {
    const { errors, args } = validatePurchase(draft(), null)
    expect(errors).toEqual({})
    expect(args).toEqual({
      p_request_id: 'req-1',
      p_item_id: 'item-1',
      p_unit_name: 'แผง',
      p_qty: 1,
      p_factor: 30,
      p_total_price: 120,
      p_days: 14,
      p_base_unit: 'egg',
      p_zone: null,
      p_opening: false,
    })
  })
  it('sends no base unit when it is already locked', () => {
    const { args } = validatePurchase(draft(), 'egg')
    expect(args?.p_base_unit).toBeNull()
  })
  it('blank days mean no expiry; the opening flag passes through', () => {
    const { args } = validatePurchase(draft({ days: '', opening: true }), null)
    expect(args?.p_days).toBeNull()
    expect(args?.p_zone).toBeNull()
    expect(args?.p_opening).toBe(true)
  })
  it('accepts price 0, fractional quantity and days 0', () => {
    const { errors, args } = validatePurchase(draft({ totalPrice: '0', qty: '0.5', days: '0' }), null)
    expect(errors).toEqual({})
    expect(args?.p_total_price).toBe(0)
    expect(args?.p_qty).toBe(0.5)
    expect(args?.p_days).toBe(0)
  })
  it('rejects an empty or non-positive quantity', () => {
    for (const qty of ['', '0', '-1', 'abc']) {
      const r = validatePurchase(draft({ qty }), null)
      expect(r.args, qty).toBeNull()
      expect(r.errors.qty).toBe(th.purchase.valQty)
    }
  })
  it('rejects a non-positive factor', () => {
    const r = validatePurchase(draft({ factor: '0' }), null)
    expect(r.args).toBeNull()
    expect(r.errors.factor).toBe(th.purchase.valFactor)
  })
  it('rejects a missing or negative price', () => {
    for (const totalPrice of ['', '-5']) {
      const r = validatePurchase(draft({ totalPrice }), null)
      expect(r.args, totalPrice).toBeNull()
      expect(r.errors.price).toBe(th.purchase.valPrice)
    }
  })
  it('rejects numbers the database cannot hold exactly', () => {
    const tooPrecise = th.purchase.valTooPrecise
    expect(validatePurchase(draft({ qty: '1.00001' }), null).errors.qty).toBe(tooPrecise)
    expect(validatePurchase(draft({ qty: '12345678901' }), null).errors.qty).toBe(tooPrecise)
    expect(validatePurchase(draft({ factor: '0.00001' }), null).errors.factor).toBe(tooPrecise)
    expect(validatePurchase(draft({ factor: '12345678901' }), null).errors.factor).toBe(tooPrecise)
    expect(validatePurchase(draft({ totalPrice: '1.00001' }), null).errors.price).toBe(tooPrecise)
    expect(validatePurchase(draft({ qty: '100000', factor: '100000' }), null).errors.factor).toBe(tooPrecise)
  })
  it('accepts four decimals and the largest whole numbers that fit', () => {
    const r = validatePurchase(draft({ qty: '0.0001', factor: '9999999999', totalPrice: '99999999999999.9999' }), null)
    expect(r.errors).toEqual({})
    expect(r.args).not.toBeNull()
  })
  it('rejects negative or fractional days', () => {
    for (const days of ['-1', '1.5', 'x']) {
      const r = validatePurchase(draft({ days }), null)
      expect(r.args, days).toBeNull()
      expect(r.errors.days).toBe(th.purchase.valDays)
    }
  })
  it('requires a purchase unit name', () => {
    const r = validatePurchase(draft({ unitName: '  ' }), null)
    expect(r.args).toBeNull()
    expect(r.errors.unit).toBe(th.purchase.valUnit)
  })
  it('requires a base unit on the first purchase only', () => {
    const first = validatePurchase(draft({ baseUnit: '' }), null)
    expect(first.args).toBeNull()
    expect(first.errors.base).toBe(th.purchase.valBase)
    expect(validatePurchase(draft({ baseUnit: '' }), 'egg').errors).toEqual({})
  })
})
