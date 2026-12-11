import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

// Test-only helpers using the service-role key from env. Never import from src/.
export const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
)

export async function testUserId(): Promise<string> {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 })
  if (error) throw error
  const user = data.users.find((u) => u.email === process.env.TEST_USER_EMAIL)
  if (!user) throw new Error('test user not found')
  return user.id
}

// Child tables first (FK-safe order). Later tasks append their tables here.
// stock_movements is cleared first through docker psql (see clearLedger); the service role
// cannot delete ledger rows. The other tables are cleared through the service role.
const TABLES_CHILD_FIRST: string[] = [
  'stock_movements',
  'cooking_logs',
  'recipe_note_lines',
  'recipe_notes',
  'recipe_items',
  'lots',
  'menus',
  'buy_list_items',
  'ingredients',
]

// The ledger rejects deletes even for the service role, so clear it with a superuser session
// that skips triggers (local Supabase database container only).
function clearLedger(ownerId: string): void {
  const container = process.env.E2E_DB_CONTAINER ?? 'supabase_db_inven2food'
  execFileSync('docker', [
    'exec', container, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
    `set session_replication_role = replica; delete from stock_movements where owner_id = '${ownerId}';`,
  ], { stdio: 'pipe' })
}

export async function resetData(): Promise<void> {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`resetData refuses to run against ${host}: only a local Supabase is allowed`)
  }
  const ownerId = await testUserId()
  clearLedger(ownerId)
  for (const table of TABLES_CHILD_FIRST) {
    const { error } = await admin.from(table).delete().eq('owner_id', ownerId)
    // 42P01 = undefined_table; PGRST205 = table not in schema cache
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') throw error
  }
}

type BaseUnit = 'g' | 'ml' | 'piece' | 'egg' | 'leaf' | 'fruit' | 'pod' | 'bulb' | 'clove' | 'stalk'

async function insertRow<T>(table: string, row: object): Promise<T> {
  const owner_id = await testUserId()
  const { data, error } = await admin.from(table).insert({ owner_id, ...row }).select().single()
  if (error) throw error
  return data as T
}

export async function seedIngredient(input: { name: string; base_unit?: BaseUnit; default_zone?: 'freezer' | 'fridge' | 'dry' | null }): Promise<{ id: string; name: string }> {
  return insertRow('ingredients', { base_unit: 'piece', default_zone: null, expiry_warn_days: 3, ...input })
}

// A lot needs a matching opening movement so lots.qty_remaining equals the sum of its ledger rows.
// Inserted with the service role (not add_opening_stock) so expired lots can be seeded.
export async function seedLot(input: { ingredient_id: string; qty: number; unit_cost?: number; expires_on?: string | null; purchased_on?: string; zone?: 'freezer' | 'fridge' | 'dry' | null }): Promise<{ id: string }> {
  const unit_cost = input.unit_cost ?? 2
  const lot = await insertRow<{ id: string }>('lots', {
    ingredient_id: input.ingredient_id,
    qty_remaining: input.qty,
    unit_cost,
    purchased_on: input.purchased_on ?? isoDay(-1),
    expires_on: input.expires_on ?? null,
    zone: input.zone ?? null,
  })
  await insertRow('stock_movements', { lot_id: lot.id, qty_delta: input.qty, reason: 'opening', unit_cost })
  return lot
}

export async function seedMenu(input: { name: string; batch_size?: number; items: { ingredient_id: string; qty: number; yield_pct?: number }[] }): Promise<{ id: string }> {
  const menu = await insertRow<{ id: string }>('menus', { name: input.name, batch_size: input.batch_size ?? 1 })
  for (const it of input.items) {
    await insertRow('recipe_items', { menu_id: menu.id, ingredient_id: it.ingredient_id, qty: it.qty, yield_pct: it.yield_pct ?? 100 })
  }
  return menu
}

export function isoDay(offset: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now() + offset * 86400000)
}

export async function usableStock(ingredientId: string): Promise<number> {
  const { data, error } = await admin.from('ingredient_stock').select('qty_available').eq('ingredient_id', ingredientId).maybeSingle()
  if (error) throw error
  return Number(data?.qty_available ?? 0)
}

export async function lotQtys(ingredientId: string): Promise<number[]> {
  const { data, error } = await admin.from('lots').select('qty_remaining,expires_on').eq('ingredient_id', ingredientId).order('expires_on', { nullsFirst: false })
  if (error) throw error
  return (data ?? []).map((l) => Number(l.qty_remaining))
}

// ---- batch B helpers (appended) ----

export async function setReorderPoint(ingredientId: string, reorderPoint: number | null, expiryWarnDays?: number): Promise<void> {
  const patch: Record<string, number | null> = { reorder_point: reorderPoint }
  if (expiryWarnDays !== undefined) patch.expiry_warn_days = expiryWarnDays
  const { error } = await admin.from('ingredients').update(patch).eq('id', ingredientId)
  if (error) throw error
}

export async function seedBuyItem(input: { name: string; unit_name?: string | null; ticked?: boolean; ingredient_id?: string | null }): Promise<{ id: string }> {
  return insertRow('buy_list_items', { unit_name: null, ticked: false, ingredient_id: null, ...input })
}

export async function buyItem(name: string): Promise<{ id: string; name: string; unit_name: string | null; ticked: boolean; ingredient_id: string | null; archived: boolean } | null> {
  const { data, error } = await admin.from('buy_list_items').select('id,name,unit_name,ticked,ingredient_id,archived').eq('name', name).maybeSingle()
  if (error) throw error
  return data
}

type CheckInInput = {
  item_id: string
  unit_name?: string
  qty?: number
  factor?: number
  total_price?: number
  days?: number | null
  base_unit?: string | null
  zone?: 'freezer' | 'fridge' | 'dry' | null
  opening?: boolean
}

// Runs the real check_in function as the test user (so lots carry purchase info and the ingredient is created).
export async function checkInAsTestUser(i: CheckInInput): Promise<string> {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  const login = await sb.auth.signInWithPassword({ email: process.env.TEST_USER_EMAIL!, password: process.env.TEST_USER_PASSWORD! })
  if (login.error) throw login.error
  const { data, error } = await sb.rpc('check_in', {
    p_request_id: crypto.randomUUID(),
    p_item_id: i.item_id,
    p_unit_name: i.unit_name ?? 'แผง',
    p_qty: i.qty ?? 1,
    p_factor: i.factor ?? 30,
    p_total_price: i.total_price ?? 120,
    p_days: i.days === undefined ? 14 : i.days,
    p_base_unit: i.base_unit === undefined ? 'egg' : i.base_unit,
    p_zone: i.zone ?? null,
    p_opening: i.opening ?? false,
  })
  if (error) throw error
  return data as string
}
