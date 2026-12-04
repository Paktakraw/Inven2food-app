import { describe, expect, it } from 'vitest'
import { DbError, thaiError, toDbError } from './db'
import { errorMessage, th } from './th'

describe('toDbError', () => {
  it('keeps a known code carried in the message', () => {
    const e = toDbError({ message: 'INSUFFICIENT_STOCK' })
    expect(e).toBeInstanceOf(DbError)
    expect(e.code).toBe('INSUFFICIENT_STOCK')
  })
  it.each(Object.keys(th.errors).filter((k) => k !== 'UNKNOWN'))('maps %s', (code) => {
    expect(toDbError({ message: code }).code).toBe(code)
  })
  it.each(['23514', '22P02', '22007', '22003', '22001', '23502'])('maps Postgres %s to INVALID_DATA', (code) => {
    expect(toDbError({ message: 'raw english text', code }).code).toBe('INVALID_DATA')
  })
  it.each(['Failed to fetch', 'NetworkError when attempting', 'Load failed', 'fetch failed'])('maps network text %j', (message) => {
    expect(toDbError({ message }).code).toBe('NETWORK')
  })
  it.each([undefined, null, {}, { message: 'boom' }, { message: 'x', code: '99999' }, { message: 'UNKNOWN' }, { message: 'toString' }])(
    'falls back to UNKNOWN for %j',
    (err) => {
      expect(toDbError(err as never).code).toBe('UNKNOWN')
    },
  )
  it('lets a known message code win over a Postgres code', () => {
    expect(toDbError({ message: 'NOT_FOUND', code: '23514' }).code).toBe('NOT_FOUND')
  })
  it('uses the per-call Postgres map before INVALID_DATA, and only when the message is not known', () => {
    expect(toDbError({ message: 'x', code: '23514' }, { '23514': 'UNIT_IN_USE' }).code).toBe('UNIT_IN_USE')
    expect(toDbError({ message: 'NOT_FOUND', code: '23503' }, { '23503': 'UNIT_IN_USE' }).code).toBe('NOT_FOUND')
  })
})

describe('thaiError', () => {
  it('shows the Thai text of a DbError code', () => {
    expect(thaiError(new DbError('INSUFFICIENT_STOCK'))).toBe(th.errors.INSUFFICIENT_STOCK)
  })
  it('shows the generic text for anything else', () => {
    expect(thaiError(new Error('Failed to fetch'))).toBe(th.errors.UNKNOWN)
    expect(thaiError('x')).toBe(th.errors.UNKNOWN)
    expect(thaiError(undefined)).toBe(errorMessage('UNKNOWN'))
    expect(thaiError(new DbError('NOPE'))).toBe(th.errors.UNKNOWN)
  })
})
