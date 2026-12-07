import { z } from 'zod'
import { th } from '@/lib/th'

/** The "add to the list" form on the วัตถุดิบ page: a name and, optionally, the purchase unit name. */
export const buyListSchema = z.object({
  name: z.string().trim().min(1, th.buyList.valName),
  unit_name: z.string().trim(),
})

export type BuyListValues = z.infer<typeof buyListSchema>
