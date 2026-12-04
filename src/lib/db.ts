import { createClient } from '@/lib/supabase/client'
import { errorMessage, th } from '@/lib/th'

/** A database failure carrying a stable code that maps to Thai text via errorMessage. */
export class DbError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.name = 'DbError'
    this.code = code
  }
}

// Postgres data/constraint errors with no specific code of ours (check, bad text/date/number, too long, null)
const INVALID_DATA_PG = new Set(['23514', '22P02', '22007', '22008', '22003', '22001', '23502'])
const NETWORK_TEXT = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i

const KNOWN = (code: string) => code !== 'UNKNOWN' && Object.hasOwn(th.errors, code)

/**
 * Turn a Supabase/Postgres error into a DbError.
 * SQL functions raise exceptions whose message equals the code; anything else
 * (raw Postgres or network text) becomes UNKNOWN so English text never reaches the screen.
 * `byPgCode` maps specific Postgres error codes (e.g. '23503') to our codes for one code path.
 */
export function toDbError(
  error: { message?: string; code?: string } | null | undefined,
  byPgCode: Record<string, string> = {},
): DbError {
  const message = error?.message ?? ''
  if (KNOWN(message)) return new DbError(message)
  if (error?.code && Object.hasOwn(byPgCode, error.code)) return new DbError(byPgCode[error.code])
  if (error?.code && INVALID_DATA_PG.has(error.code)) return new DbError('INVALID_DATA')
  if (NETWORK_TEXT.test(message)) return new DbError('NETWORK')
  return new DbError('UNKNOWN')
}

/** Throw a DbError when a Supabase response carries an error. */
export function throwIfError(
  error: { message?: string; code?: string } | null | undefined,
  byPgCode?: Record<string, string>,
): void {
  if (error) throw toDbError(error, byPgCode)
}

/** Call a SQL function; failures become DbError(code). */
export async function rpc<T>(name: string, args: object): Promise<T> {
  let result
  try {
    result = await createClient().rpc(name, args as Record<string, unknown>)
  } catch (e) {
    throw new DbError(NETWORK_TEXT.test(e instanceof Error ? e.message : String(e)) ? 'NETWORK' : 'UNKNOWN')
  }
  throwIfError(result.error)
  return result.data as T
}

/** Any thrown value to Thai text for display. */
export function thaiError(e: unknown): string {
  return errorMessage(e instanceof DbError ? e.code : 'UNKNOWN')
}

export type NewShoppingItem = { ingredient_id: string; planned_qty: number | null; source: 'manual' | 'low_stock' | 'planned_menu' }

/**
 * Add ingredients to the shopping list without ever creating a second planned row for the same
 * ingredient. If a planned row exists it is reused: a given planned_qty (base unit) is added to
 * it, otherwise it is left as is. Returns how many rows were created and how many were reused.
 * The database allows only one planned row per ingredient (unique index). If another tab or device
 * created one between our read and our insert, the insert fails with 23505; the rows to insert are
 * then retried once, which finds the new rows and reuses them (the quantities already added to
 * existing rows are not touched again).
 */
export async function addShoppingItems(items: NewShoppingItem[], retried = false): Promise<{ added: number; reused: number }> {
  if (items.length === 0) return { added: 0, reused: 0 }
  const sb = createClient()
  const { data, error } = await sb
    .from('shopping_items')
    .select('id,ingredient_id,planned_qty')
    .eq('status', 'planned')
    .in('ingredient_id', items.map((i) => i.ingredient_id))
  throwIfError(error)
  const existing = new Map((data ?? []).map((r) => [r.ingredient_id as string, { id: r.id as string, qty: r.planned_qty === null ? null : Number(r.planned_qty) }]))
  const toInsert: NewShoppingItem[] = []
  let reused = 0
  for (const item of items) {
    const row = existing.get(item.ingredient_id)
    if (!row) {
      toInsert.push(item)
      // later items of the same ingredient in this call reuse the row about to be created
      existing.set(item.ingredient_id, { id: '', qty: item.planned_qty })
      continue
    }
    reused++
    if (item.planned_qty !== null && row.id !== '') {
      const { error: upErr } = await sb.from('shopping_items').update({ planned_qty: (row.qty ?? 0) + item.planned_qty }).eq('id', row.id)
      throwIfError(upErr)
    }
  }
  if (toInsert.length > 0) {
    const { error: insErr } = await sb.from('shopping_items').insert(toInsert)
    if (insErr?.code === '23505' && !retried) {
      const again = await addShoppingItems(toInsert, true)
      return { added: again.added, reused: reused + again.reused }
    }
    throwIfError(insErr)
  }
  return { added: toInsert.length, reused }
}
