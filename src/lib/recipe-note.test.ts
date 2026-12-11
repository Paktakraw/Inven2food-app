import { describe, expect, it } from 'vitest'
import { describeNoteLine, toRpcLines, validateNoteLine } from './recipe-note'
import { th } from './th'

describe('validateNoteLine', () => {
  it('needs an ingredient name', () => {
    expect(validateNoteLine({ ingredient_name: '  ', qty: '', unit: '' }).ingredient).toBe(th.recipeNotes.valIngredient)
  })
  it('accepts a name alone, with the quantity and unit left empty', () => {
    expect(validateNoteLine({ ingredient_name: 'พริก', qty: '', unit: '' })).toEqual({})
  })
  it('accepts a decimal quantity', () => {
    expect(validateNoteLine({ ingredient_name: 'พริก', qty: '1.5', unit: 'กำ' })).toEqual({})
  })
  it('rejects zero, negative and non-numeric quantities', () => {
    for (const qty of ['0', '-1', 'abc', '1,5']) {
      expect(validateNoteLine({ ingredient_name: 'พริก', qty, unit: '' }).qty, qty).toBe(th.recipeNotes.valQty)
    }
  })
})

describe('toRpcLines', () => {
  it('trims, turns blanks into null and the quantity into a number', () => {
    expect(toRpcLines([
      { ingredient_name: ' กะเพรา ', qty: '2', unit: ' กำ ' },
      { ingredient_name: 'พริก', qty: '', unit: '' },
    ])).toEqual([
      { ingredient_name: 'กะเพรา', qty: 2, unit: 'กำ' },
      { ingredient_name: 'พริก', qty: null, unit: null },
    ])
  })
})

describe('describeNoteLine', () => {
  it('shows only what is filled in', () => {
    expect(describeNoteLine({ ingredient_name: 'กะเพรา', qty: 2, unit: 'กำ' })).toBe('กะเพรา 2 กำ')
    expect(describeNoteLine({ ingredient_name: 'พริก', qty: null, unit: null })).toBe('พริก')
    expect(describeNoteLine({ ingredient_name: 'หมูสับ', qty: 300.5, unit: null })).toBe('หมูสับ 300.5')
  })
})
