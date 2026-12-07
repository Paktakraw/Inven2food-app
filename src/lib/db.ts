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

/** Arguments of the SQL function check_in (names match its parameters). */
export type CheckInArgs = {
  p_request_id: string
  p_item_id: string
  p_unit_name: string
  p_qty: number
  p_factor: number
  p_total_price: number
  p_days: number | null
  p_base_unit: string | null
  p_zone: string | null
  p_opening: boolean
}

/** Check one purchase into the pantry. Returns the id of the new lot (the same lot again for a repeated request id). */
export function checkIn(args: CheckInArgs): Promise<string> {
  return rpc<string>('check_in', args)
}

/** Postgres unique-violation on a name index means the name is already used. */
export const DUPLICATE_NAME_PG = { '23505': 'DUPLICATE_NAME' } as const
