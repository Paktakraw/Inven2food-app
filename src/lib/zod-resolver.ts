import type { z } from 'zod'
import type { FieldValues, Resolver } from 'react-hook-form'

/** Small Zod resolver for React Hook Form (no extra package needed): the first message of each field. */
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
