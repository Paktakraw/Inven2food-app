// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDrafts, newDraft, saveDrafts } from './purchase-draft'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('purchase drafts', () => {
  it('is empty at first', () => {
    expect(loadDrafts()).toEqual([])
  })
  it('survives a reload', () => {
    const drafts = [newDraft('a', { unitName: 'แผง', qty: '2' }), newDraft('b', { baseUnit: 'g' })]
    saveDrafts(drafts)
    expect(loadDrafts()).toEqual(drafts)
  })
  it('newDraft gives each draft its own request id and sensible defaults', () => {
    const a = newDraft('a')
    const b = newDraft('a')
    expect(a.itemId).toBe('a')
    expect(a.requestId).not.toBe('')
    expect(a.requestId).not.toBe(b.requestId)
    expect(a.opening).toBe(false)
  })
  it('ignores malformed saved data', () => {
    localStorage.setItem('inven2food.purchase-drafts', '{"nope":1}')
    expect(loadDrafts()).toEqual([])
    localStorage.setItem('inven2food.purchase-drafts', 'not json')
    expect(loadDrafts()).toEqual([])
  })
  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(loadDrafts()).toEqual([])
    expect(() => saveDrafts([newDraft('a')])).not.toThrow()
  })
})
