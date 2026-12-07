import { z } from 'zod'
import { th } from '@/lib/th'

const t = th.pantry
const isNum = (s: string) => s !== '' && Number.isFinite(Number(s))
/** Blank, or a whole number of days (0 means expires today). */
const isDays = (s: string) => s === '' || (/^\d+$/.test(s) && Number(s) < 1e6)

const days = z.string().trim().refine(isDays, t.valDays)
const cost = (required: boolean) =>
  z.string().trim().refine((s) => (s === '' ? !required : isNum(s) && Number(s) >= 0 && Number(s) < 1e10), t.valCost)

/** Tab "เพิ่มจำนวนคงเหลือ": stock added without a purchase; the cost is required. */
export const addStockSchema = z.object({
  qty: z.string().trim().refine((s) => isNum(s) && Number(s) > 0 && Number(s) < 1e10, t.valQty),
  unit_cost: cost(true),
  days,
})

/** Alert settings of an ingredient: reorder point (optional) and warning days before expiry. */
export const settingsSchema = z.object({
  reorder_point: z.string().trim().refine((s) => s === '' || (isNum(s) && Number(s) >= 0 && Number(s) < 1e9), t.valReorder),
  expiry_warn_days: z.string().trim().refine((s) => /^\d+$/.test(s) && Number(s) < 1e6, t.valWarnDays),
})

export type AddStockValues = z.input<typeof addStockSchema>
export type SettingsValues = z.input<typeof settingsSchema>
