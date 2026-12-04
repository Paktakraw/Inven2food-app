import { describe, expect, it } from 'vitest'
import type { DraftRow } from '@/components/shopping-draft'
import { th } from './th'
import { defaultRow, isDecimal, isTouched, reconcileRows, suggestTotal, validateRow, type LastPurchase } from './shopping'

const row = (over: Partial<DraftRow> = {}): DraftRow => ({
  shoppingItemId: 's1',
  ingredientId: 'i1',
  purchaseUnitId: 'u1',
  qty: '2',
  totalPrice: '50',
  expiresOn: '',
  zone: 'fridge',
  ticked: true,
  ...over,
})

describe('isDecimal', () => {
  it.each(['1', '0', '1.5', '0.25', ' 3 ', '100'])('accepts %j', (s) => expect(isDecimal(s)).toBe(true))
  it.each(['', ' ', '1e3', '0x10', '-1', '+1', '1.', '.5', '1,5', 'abc', '1.2.3'])('rejects %j', (s) => expect(isDecimal(s)).toBe(false))
})

describe('suggestTotal', () => {
  const last: LastPurchase = { ingredient_id: 'i1', purchase_unit_id: 'u1', purchase_qty: 2, purchase_total_price: 50 }
  it('scales the last total by new qty / last qty', () => {
    expect(suggestTotal(last, '3')).toBe('75')
    expect(suggestTotal(last, '1')).toBe('25')
  })
  it('rounds to two decimals', () => {
    expect(suggestTotal({ ...last, purchase_qty: 3, purchase_total_price: 100 }, '1')).toBe('33.33')
  })
  it('suggests nothing without a last purchase', () => {
    expect(suggestTotal(undefined, '3')).toBe('')
  })
  it.each(['', '0', '-2', '1e3', 'x'])('suggests nothing for qty %j', (q) => expect(suggestTotal(last, q)).toBe(''))
  it('suggests nothing when the last qty is not positive', () => {
    expect(suggestTotal({ ...last, purchase_qty: 0 }, '3')).toBe('')
  })
})

describe('validateRow', () => {
  it('accepts a valid row and builds the item', () => {
    const { errors, item } = validateRow(row())
    expect(errors).toEqual({})
    expect(item).toEqual({
      shopping_item_id: 's1',
      ingredient_id: 'i1',
      purchase_unit_id: 'u1',
      qty: 2,
      total_price: 50,
      expires_on: null,
      zone: 'fridge',
    })
  })
  it('keeps a null shopping item id and parses the expiry date', () => {
    const { item } = validateRow(row({ shoppingItemId: null, expiresOn: '01/01/70' }))
    expect(item?.shopping_item_id).toBeNull()
    expect(item?.expires_on).toBe('2027-01-01')
  })
  it('allows a price of 0', () => {
    expect(validateRow(row({ totalPrice: '0' })).item?.total_price).toBe(0)
  })
  it('requires a purchase unit', () => {
    const r = validateRow(row({ purchaseUnitId: '' }))
    expect(r.errors).toEqual({ unit: th.shopping.valUnit })
    expect(r.item).toBeNull()
  })
  it.each(['', '0', '-1', '1e3', '0x10', 'abc', '1000000000'])('rejects qty %j', (qty) => {
    expect(validateRow(row({ qty })).errors).toEqual({ qty: th.shopping.valQty })
  })
  it.each(['', '-5', '1e3', '0x10', 'abc', '10000000000'])('rejects price %j', (totalPrice) => {
    expect(validateRow(row({ totalPrice })).errors).toEqual({ price: th.shopping.valPrice })
  })
  it.each(['32/13/69', '31/02/70', '1/1', 'abc', '01-01-70'])('rejects date %j', (expiresOn) => {
    const r = validateRow(row({ expiresOn }))
    expect(r.errors).toEqual({ date: th.pantry.valDate })
    expect(r.item).toBeNull()
  })
  it('treats a blank date as no expiry', () => {
    expect(validateRow(row({ expiresOn: '   ' })).item?.expires_on).toBeNull()
  })
  it('reports every error at once', () => {
    const r = validateRow(row({ purchaseUnitId: '', qty: '', totalPrice: '', expiresOn: 'x' }))
    expect(Object.keys(r.errors).sort()).toEqual(['date', 'price', 'qty', 'unit'])
    expect(r.item).toBeNull()
  })
})

describe('defaultRow / isTouched', () => {
  const item = { id: 's1', ingredient_id: 'i1', planned_qty: null, source: 'manual' as const }
  const units = [{ id: 'u1', ingredient_id: 'i1', name: 'x', factor: 1 }, { id: 'u2', ingredient_id: 'i1', name: 'y', factor: 2 }]
  it('defaults to the first unit and the ingredient zone, else dry', () => {
    expect(defaultRow(item, { id: 'i1', name: 'n', base_unit: 'g', default_zone: 'freezer' }, units)).toMatchObject({ purchaseUnitId: 'u1', zone: 'freezer', ticked: false })
    expect(defaultRow(item, undefined, [])).toMatchObject({ purchaseUnitId: '', zone: 'dry' })
  })
  it('detects touched rows', () => {
    const def = defaultRow(item, undefined, units)
    expect(isTouched(def, def)).toBe(false)
    expect(isTouched({ ...def, qty: '1' }, def)).toBe(true)
    expect(isTouched({ ...def, ticked: true }, def)).toBe(true)
    expect(isTouched({ ...def, purchaseUnitId: 'u2' }, def)).toBe(true)
    expect(isTouched({ ...def, zone: 'fridge' }, def)).toBe(true)
    expect(isTouched({ ...def, zone: 'fridge' }, undefined)).toBe(false)
  })
})

describe('reconcileRows', () => {
  const items = [{ id: 's1', ingredient_id: 'i1', planned_qty: null, source: 'manual' as const }]
  const ingredients = new Map([['i1', { id: 'i1', name: 'n', base_unit: 'g' as const, default_zone: null }]])
  const units = new Map([['i1', [{ id: 'u1', ingredient_id: 'i1', name: 'x', factor: 1 }]]])
  it('restores saved values', () => {
    const out = reconcileRows(items, [row({ qty: '9' })], ingredients, units)
    expect(out[0].qty).toBe('9')
    expect(out[0].ticked).toBe(true)
  })
  it('falls back to the default when the saved unit no longer exists', () => {
    expect(reconcileRows(items, [row({ purchaseUnitId: 'gone' })], ingredients, units)[0].purchaseUnitId).toBe('u1')
  })
  it('ignores saved rows of another ingredient', () => {
    expect(reconcileRows(items, [row({ ingredientId: 'other', qty: '9' })], ingredients, units)[0].qty).toBe('')
  })
  it('unticks when the ingredient has no units', () => {
    expect(reconcileRows(items, [row()], ingredients, new Map())[0].ticked).toBe(false)
  })
})
