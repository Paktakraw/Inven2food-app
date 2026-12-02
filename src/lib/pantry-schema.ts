import { z } from 'zod'
import { parseThaiDate } from '@/lib/format'
import { th } from '@/lib/th'

const t = th.pantry
const isNum = (s: string) => s !== '' && Number.isFinite(Number(s))

const zone = z.enum(['', 'freezer', 'fridge', 'dry'])
// expires_text is what was typed and is the source of truth for the date (the date input only
// reports a two-digit year on blur, so Enter without blur leaves expires_on stale). Use dateFromText.
const dateFields = {
  expires_on: z.string().nullable(),
  expires_text: z.string(),
}
export const dateFromText = (text: string): string | null => parseThaiDate(text)

const checkDate = (v: { expires_text: string }, ctx: z.RefinementCtx) => {
  if (v.expires_text.trim() !== '' && dateFromText(v.expires_text) === null) {
    ctx.addIssue({ code: 'custom', path: ['expires_on'], message: t.valDate })
  }
}

export const openingSchema = z
  .object({
    qty: z.string().trim().refine((s) => isNum(s) && Number(s) > 0 && Number(s) < 1e10, t.valQty),
    unit_cost: z.string().trim().refine((s) => isNum(s) && Number(s) >= 0 && Number(s) < 1e10, t.valCost),
    zone,
    ...dateFields,
  })
  .superRefine(checkDate)

export const adjustSchema = z
  .object({
    delta: z.string().trim().refine((s) => isNum(s) && Number(s) !== 0 && Math.abs(Number(s)) < 1e10, t.valDelta),
    unit_cost: z.string().trim().refine((s) => s === '' || (isNum(s) && Number(s) >= 0 && Number(s) < 1e10), t.valCost),
    ...dateFields,
  })
  .superRefine(checkDate)

export type OpeningValues = z.input<typeof openingSchema>
export type AdjustValues = z.input<typeof adjustSchema>
