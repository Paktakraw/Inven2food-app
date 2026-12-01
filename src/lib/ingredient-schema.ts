import { z } from 'zod'
import type { FieldValues, Resolver } from 'react-hook-form'
import { th } from '@/lib/th'

const t = th.ingredients

const isNum = (s: string) => s !== '' && Number.isFinite(Number(s))
export const validFactor = (s: string) => isNum(s) && Number(s) > 0 && Number(s) < 1e9
const optional = (s: string, ok: (n: number) => boolean) => s === '' || (isNum(s) && ok(Number(s)))

export const unitSchema = z.object({
  name: z.string().trim().min(1, t.valUnitName),
  factor: z.string().trim().refine(validFactor, t.valFactor),
})

/** All form fields are strings; numbers are converted in toPayload after validation. */
export const ingredientSchema = z
  .object({
    name: z.string().trim().min(1, t.valNameRequired),
    base_unit: z.enum(['g', 'ml', 'piece'], t.valBaseUnit),
    default_zone: z.enum(['', 'freezer', 'fridge', 'dry']),
    reorder_point: z.string().trim().refine((s) => optional(s, (n) => n >= 0 && n < 1e9), t.valReorder),
    expiry_warn_days: z.string().trim().refine((s) => isNum(s) && Number.isInteger(Number(s)) && Number(s) >= 0 && Number(s) < 1e6, t.valWarnDays),
    default_shelf_life_days: z.string().trim().refine((s) => optional(s, (n) => Number.isInteger(n) && n > 0 && n < 1e6), t.valShelfLife),
    unit_name: z.string().trim(),
    unit_factor: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    // The optional first purchase unit: ignored when no name was chosen.
    if (v.unit_name === '') return
    if (!validFactor(v.unit_factor)) ctx.addIssue({ code: 'custom', path: ['unit_factor'], message: t.valFactor })
  })

export type IngredientFormValues = z.input<typeof ingredientSchema>

export function toPayload(v: IngredientFormValues) {
  return {
    name: v.name.trim(),
    base_unit: v.base_unit,
    default_zone: v.default_zone === '' ? null : v.default_zone,
    reorder_point: v.reorder_point.trim() === '' ? null : Number(v.reorder_point),
    expiry_warn_days: Number(v.expiry_warn_days),
    default_shelf_life_days: v.default_shelf_life_days.trim() === '' ? null : Number(v.default_shelf_life_days),
  }
}

/** Small Zod resolver for React Hook Form (no extra package needed). */
export function zodResolver<T extends FieldValues>(schema: z.ZodType): Resolver<T> {
  return async (values) => {
    const r = schema.safeParse(values)
    if (r.success) return { values: values as T, errors: {} }
    const errors: Record<string, { type: string; message: string }> = {}
    for (const issue of r.error.issues) {
      const key = String(issue.path[0] ?? 'root')
      if (!errors[key]) errors[key] = { type: issue.code, message: issue.message }
    }
    return { values: {}, errors } as never
  }
}
