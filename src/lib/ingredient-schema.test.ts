import { describe, expect, it } from 'vitest'
import { ingredientSchema, toPayload, unitSchema, validFactor, zodResolver, type IngredientFormValues } from './ingredient-schema'
import { th } from './th'

const valid: IngredientFormValues = {
  name: 'ไข่ไก่',
  base_unit: 'piece',
  default_zone: 'fridge',
  reorder_point: '10',
  expiry_warn_days: '3',
  default_shelf_life_days: '14',
  unit_name: '',
  unit_factor: '',
}

const messages = (v: Partial<IngredientFormValues>) => {
  const r = ingredientSchema.safeParse({ ...valid, ...v })
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}:${i.message}`)
}
const t = th.ingredients

describe('validFactor', () => {
  it.each(['1', '0.5', '1000'])('accepts %j', (s) => expect(validFactor(s)).toBe(true))
  it.each(['', '0', '-1', 'abc', '1000000000'])('rejects %j', (s) => expect(validFactor(s)).toBe(false))
})

describe('unitSchema', () => {
  it('accepts a name and factor', () => {
    expect(unitSchema.safeParse({ name: ' แพ็ค ', factor: '12' }).success).toBe(true)
  })
  it('rejects a blank name and a bad factor', () => {
    expect(unitSchema.safeParse({ name: '  ', factor: '12' }).error?.issues[0].message).toBe(t.valUnitName)
    expect(unitSchema.safeParse({ name: 'x', factor: '0' }).error?.issues[0].message).toBe(t.valFactor)
  })
})

describe('ingredientSchema', () => {
  it('accepts a valid ingredient and blank optional fields', () => {
    expect(messages({})).toEqual([])
    expect(messages({ default_zone: '', reorder_point: '', default_shelf_life_days: '' })).toEqual([])
  })
  it('requires a name', () => {
    expect(messages({ name: '   ' })).toEqual([`name:${t.valNameRequired}`])
  })
  it('rejects an unknown base unit and zone', () => {
    expect(messages({ base_unit: 'kg' as never })).toHaveLength(1)
    expect(messages({ default_zone: 'attic' as never })).toHaveLength(1)
  })
  it.each(['-1', 'abc', '1000000000'])('rejects reorder_point %j', (s) => expect(messages({ reorder_point: s })).toEqual([`reorder_point:${t.valReorder}`]))
  it('accepts reorder_point 0', () => expect(messages({ reorder_point: '0' })).toEqual([]))
  it.each(['', '-1', '1.5', 'abc', '1000000'])('rejects expiry_warn_days %j', (s) => expect(messages({ expiry_warn_days: s })).toEqual([`expiry_warn_days:${t.valWarnDays}`]))
  it('accepts expiry_warn_days 0', () => expect(messages({ expiry_warn_days: '0' })).toEqual([]))
  it.each(['0', '-3', '1.5', 'abc', '1000000'])('rejects shelf life %j', (s) => expect(messages({ default_shelf_life_days: s })).toEqual([`default_shelf_life_days:${t.valShelfLife}`]))
  it('ignores the unit factor when no unit name is given', () => {
    expect(messages({ unit_name: '', unit_factor: 'junk' })).toEqual([])
  })
  it('validates the factor when a unit name is given', () => {
    expect(messages({ unit_name: 'แพ็ค', unit_factor: '' })).toEqual([`unit_factor:${t.valFactor}`])
    expect(messages({ unit_name: 'แพ็ค', unit_factor: '0' })).toEqual([`unit_factor:${t.valFactor}`])
    expect(messages({ unit_name: 'แพ็ค', unit_factor: '12' })).toEqual([])
  })
})

describe('toPayload', () => {
  it('converts strings to numbers and blanks to null', () => {
    expect(toPayload({ ...valid, name: ' ไข่ ' })).toEqual({
      name: 'ไข่',
      base_unit: 'piece',
      default_zone: 'fridge',
      reorder_point: 10,
      expiry_warn_days: 3,
      default_shelf_life_days: 14,
    })
    expect(toPayload({ ...valid, default_zone: '', reorder_point: ' ', default_shelf_life_days: '' })).toMatchObject({
      default_zone: null,
      reorder_point: null,
      default_shelf_life_days: null,
    })
  })
})

describe('zodResolver', () => {
  it('returns values when valid and the first message per field when not', async () => {
    const resolver = zodResolver<IngredientFormValues>(ingredientSchema)
    const ctx = undefined as never
    const ok = await resolver(valid, ctx, {} as never)
    expect(ok.errors).toEqual({})
    const bad = await resolver({ ...valid, name: '', reorder_point: 'x' }, ctx, {} as never)
    expect(bad.values).toEqual({})
    expect(Object.keys(bad.errors).sort()).toEqual(['name', 'reorder_point'])
  })
})
