// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, loadDraft, saveDraft, type DraftRow } from './shopping-draft'

const row = (over: Partial<DraftRow> = {}): DraftRow => ({
  shoppingItemId: 's1',
  ingredientId: 'i1',
  purchaseUnitId: 'u1',
  qty: '2',
  totalPrice: '50',
  expiresOn: '01/01/70',
  zone: 'dry',
  ticked: true,
  ...over,
})

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('shopping draft', () => {
  it('is empty at first', () => {
    expect(loadDraft()).toEqual([])
  })
  it('survives a reload', () => {
    const rows = [row(), row({ shoppingItemId: null, zone: 'freezer', ticked: false })]
    saveDraft(rows)
    expect(loadDraft()).toEqual(rows)
  })
  it('is empty after clear', () => {
    saveDraft([row()])
    clearDraft()
    expect(loadDraft()).toEqual([])
  })
  it('drops malformed rows and survives bad JSON', () => {
    localStorage.setItem('inven2food.shopping-draft', JSON.stringify([row(), { ingredientId: 1 }, row({ zone: 'x' as never })]))
    expect(loadDraft()).toEqual([row()])
    localStorage.setItem('inven2food.shopping-draft', '{not json')
    expect(loadDraft()).toEqual([])
    localStorage.setItem('inven2food.shopping-draft', '{"a":1}')
    expect(loadDraft()).toEqual([])
  })
  it('never throws when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadDraft()).toEqual([])
    expect(() => saveDraft([row()])).not.toThrow()
    expect(() => clearDraft()).not.toThrow()
  })
})
