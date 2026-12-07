import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { zodResolver } from './zod-resolver'

const schema = z.object({ a: z.string().min(1, 'need a'), b: z.string().refine((s) => s === 'ok', 'need b') })
const options = { criteriaMode: 'firstError', fields: {}, shouldUseNativeValidation: false } as never

describe('zodResolver', () => {
  it('returns the values when valid', async () => {
    const r = await zodResolver<{ a: string; b: string }>(schema)({ a: 'x', b: 'ok' }, undefined, options)
    expect(r).toEqual({ values: { a: 'x', b: 'ok' }, errors: {} })
  })
  it('returns the first message per field when invalid', async () => {
    const r = await zodResolver<{ a: string; b: string }>(schema)({ a: '', b: 'no' }, undefined, options)
    expect(r.values).toEqual({})
    expect(Object.fromEntries(Object.entries(r.errors).map(([k, v]) => [k, (v as { message: string }).message]))).toEqual({ a: 'need a', b: 'need b' })
  })
})
