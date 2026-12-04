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
  'shopping_items',
  'cooking_logs',
  'recipe_items',
  'lots',
  'purchase_units',
  'menus',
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

// Later tasks add typed seed helpers here, e.g.:
//   export async function seedIngredient(input: SeedIngredient): Promise<{ id: string }> { ... }
//   export async function seedLot(input: SeedLot): Promise<{ id: string }> { ... }
