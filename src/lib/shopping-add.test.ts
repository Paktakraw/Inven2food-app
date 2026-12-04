import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addShoppingItems } from './db'

type Row = { id: string; ingredient_id: string; planned_qty: number | null }

// Scripted fake of the Supabase client: each select / insert call takes the next prepared result.
const fake = vi.hoisted(() => ({
  selects: [] as Row[][],
  inserts: [] as Array<{ error: { code?: string; message?: string } | null }>,
  updates: [] as Array<{ id: string; planned_qty: number }>,
  inserted: [] as unknown[][],
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ in: async () => ({ data: fake.selects.shift() ?? [], error: null }) }) }),
      update: (v: { planned_qty: number }) => ({
        eq: async (_col: string, id: string) => {
          fake.updates.push({ id, planned_qty: v.planned_qty })
          return { error: null }
        },
      }),
      insert: async (rows: unknown[]) => {
        fake.inserted.push(rows)
        return fake.inserts.shift() ?? { error: null }
      },
    }),
  }),
}))

const item = (ingredient_id: string, planned_qty: number | null) => ({ ingredient_id, planned_qty, source: 'manual' as const })

beforeEach(() => {
  fake.selects.length = 0
  fake.inserts.length = 0
  fake.updates.length = 0
  fake.inserted.length = 0
})

describe('addShoppingItems', () => {
  it('does nothing for an empty list', async () => {
    expect(await addShoppingItems([])).toEqual({ added: 0, reused: 0 })
    expect(fake.inserted).toEqual([])
  })

  it('inserts an ingredient that has no planned row', async () => {
    fake.selects.push([])
    expect(await addShoppingItems([item('egg', 5)])).toEqual({ added: 1, reused: 0 })
    expect(fake.inserted).toHaveLength(1)
    expect(fake.updates).toEqual([])
  })

  it('reuses an existing planned row and adds the quantity to it', async () => {
    fake.selects.push([{ id: 'r1', ingredient_id: 'egg', planned_qty: 2 }])
    expect(await addShoppingItems([item('egg', 3)])).toEqual({ added: 0, reused: 1 })
    expect(fake.updates).toEqual([{ id: 'r1', planned_qty: 5 }])
    expect(fake.inserted).toEqual([])
  })

  it('retries once when another tab created the planned row first (23505) and does not add quantities twice', async () => {
    // first read: only egg has a planned row; salt is about to be inserted
    fake.selects.push([{ id: 'old', ingredient_id: 'egg', planned_qty: 1 }])
    fake.inserts.push({ error: { code: '23505', message: 'duplicate key value' } })
    // another tab created the salt row in the meantime: the retry's read finds it
    fake.selects.push([{ id: 'salt-row', ingredient_id: 'salt', planned_qty: 10 }])

    expect(await addShoppingItems([item('egg', 4), item('salt', 2)])).toEqual({ added: 0, reused: 2 })
    expect(fake.updates).toEqual([
      { id: 'old', planned_qty: 5 },
      { id: 'salt-row', planned_qty: 12 },
    ])
  })

  it('gives up after one retry and reports the Thai generic error instead of raw text', async () => {
    fake.selects.push([], [])
    fake.inserts.push({ error: { code: '23505', message: 'duplicate key value' } }, { error: { code: '23505', message: 'duplicate key value' } })
    await expect(addShoppingItems([item('egg', 1)])).rejects.toMatchObject({ code: 'UNKNOWN' })
    expect(fake.inserted).toHaveLength(2)
  })
})
