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
  } catch {
    throw new DbError('UNKNOWN')
  }
  throwIfError(result.error)
  return result.data as T
}

/** Any thrown value to Thai text for display. */
export function thaiError(e: unknown): string {
  return errorMessage(e instanceof DbError ? e.code : 'UNKNOWN')
}
