import { describe, expect, it } from 'vitest'
import { buyListSchema } from './buy-list-schema'
import { th } from './th'

describe('buyListSchema', () => {
  it('accepts a name with and without a unit name', () => {
    expect(buyListSchema.safeParse({ name: 'ไข่ไก่', unit_name: 'แผง' }).success).toBe(true)
    expect(buyListSchema.safeParse({ name: 'ไข่ไก่', unit_name: '' }).success).toBe(true)
  })
  it('trims the name', () => {
    const r = buyListSchema.parse({ name: '  ไข่ไก่ ', unit_name: '' })
    expect(r.name).toBe('ไข่ไก่')
  })
  it('rejects a blank name with a Thai message', () => {
    const r = buyListSchema.safeParse({ name: '   ', unit_name: '' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toBe(th.buyList.valName)
  })
})
