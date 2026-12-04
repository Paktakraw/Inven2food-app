import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, isoDay, lotQtys, resetData, seedIngredient, seedLot, seedMenu, usableStock } from './support/seed'

const t = th.menus
const exact = { exact: true }

let egg: { id: string; name: string }
let flour: { id: string; name: string }

// ไข่ 10 ชิ้นใน 2 รอบ: 3 ชิ้น หมดอายุเร็วกว่า ทุน 2 และ 7 ชิ้น ทุน 4 (ทุนเฉลี่ยถ่วงน้ำหนัก 3.4)
test.beforeEach(async ({ page }) => {
  await resetData()
  egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  flour = await seedIngredient({ name: 'แป้ง', base_unit: 'g' })
  await seedLot({ ingredient_id: egg.id, qty: 3, unit_cost: 2, expires_on: isoDay(5) })
  await seedLot({ ingredient_id: egg.id, qty: 7, unit_cost: 4, expires_on: isoDay(20) })
  await loginAs(page)
})

const menuCard = (page: Page, name = 'ไข่เจียว') => page.getByTestId(`menu-${name}`)

async function addLine(page: Page, index: number, ingredient: string, qty: string, yieldPct?: string) {
  const form = page.locator('main form')
  await form.getByRole('button', { name: t.addLine, ...exact }).click()
  const line = form.getByTestId('recipe-line').nth(index)
  await line.getByLabel(t.fieldIngredient, exact).selectOption({ label: ingredient })
  await line.getByLabel(/^ปริมาณต่อ 1 จาน/).fill(qty)
  if (yieldPct) await line.getByLabel(t.fieldYield, exact).fill(yieldPct)
}

async function createEggOmelette(page: Page) {
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียว')
  await addLine(page, 0, 'ไข่', '2')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
}

async function signedInClient() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  const { error } = await sb.auth.signInWithPassword({ email: process.env.TEST_USER_EMAIL!, password: process.env.TEST_USER_PASSWORD! })
  if (error) throw error
  return sb
}

test('สร้างรายการอาหารพร้อมสูตร: เห็นทำได้ 5 จาน สูตร และต้นทุนประมาณต่อจาน', async ({ page }) => {
  await createEggOmelette(page)
  const card = menuCard(page)
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(5))
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`6.80 ${th.common.baht}`))
  await expect(card).toContainText(t.recipeLine('ไข่', `2 ${th.units.piece}`, '100'))
})

test('ต้นทุนต่อจาน: ถ้าวัตถุดิบบางอย่างไม่มีของ บอกชื่อที่ยังไม่รวม และหายไปเมื่อมีของ', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }, { ingredient_id: flour.id, qty: 100 }] })
  await page.goto('/menus')
  const card = menuCard(page)
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`6.80 ${th.common.baht}`))
  await expect(card.getByTestId('menu-cost-missing')).toHaveText(t.costMissing('แป้ง'))

  await seedLot({ ingredient_id: flour.id, qty: 500, unit_cost: 0.1 })
  await page.reload()
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`16.80 ${th.common.baht}`))
  await expect(card.getByTestId('menu-cost-missing')).toHaveCount(0)
})

test('ยังไม่มีวัตถุดิบในสูตร: บันทึกไม่ได้ และเห็นข้อความบอกให้เพิ่ม', async ({ page }) => {
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียว')
  await expect(page.getByText(t.noLines)).toBeVisible()
  await expect(page.getByRole('button', { name: th.common.save, ...exact })).toBeDisabled()
  await expect(page.getByText(t.empty)).toHaveCount(0)
  const { data } = await admin.from('menus').select('id')
  expect(data).toEqual([])
})

test('ข้อความตรวจฟอร์มเป็นภาษาไทย: ไม่มีชื่อ ไม่เลือกวัตถุดิบ ปริมาณและอัตราที่ใช้ได้จริงไม่ถูกต้อง', async ({ page }) => {
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.locator('main form').getByRole('button', { name: t.addLine, ...exact }).click()
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  for (const msg of [t.valName, t.valIngredient, t.valQty]) {
    await expect(page.getByRole('alert').filter({ hasText: msg })).toBeVisible()
  }
  await page.getByLabel(t.fieldYield, exact).fill('150')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valYield })).toBeVisible()
})

test('ตัวเลือกวัตถุดิบที่ใช้ในแถวอื่นแล้วถูกปิด จึงเลือกซ้ำในหน้าจอไม่ได้', async ({ page }) => {
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await addLine(page, 0, 'ไข่', '2')
  await page.locator('main form').getByRole('button', { name: t.addLine, ...exact }).click()
  const second = page.locator('main form').getByTestId('recipe-line').nth(1)
  await expect(second.getByRole('option', { name: 'ไข่', ...exact })).toBeDisabled()
  await expect(second.getByRole('option', { name: 'แป้ง', ...exact })).toBeEnabled()
})

test('ฐานข้อมูลปฏิเสธสูตรว่างและวัตถุดิบซ้ำด้วยรหัสที่แปลงเป็นข้อความไทย', async ({ page }) => {
  const sb = await signedInClient()
  const empty = await sb.rpc('save_menu', { p_menu_id: null, p_name: 'ไข่เจียว', p_items: [] })
  expect(empty.error?.message).toBe('RECIPE_EMPTY')
  const item = { ingredient_id: egg.id, qty_per_plate: 1, yield_percent: 100 }
  const dup = await sb.rpc('save_menu', { p_menu_id: null, p_name: 'ไข่เจียว', p_items: [item, item] })
  expect(dup.error?.message).toBe('DUPLICATE_INGREDIENT')
  expect((await admin.from('menus').select('id')).data).toEqual([])

  for (const code of ['RECIPE_EMPTY', 'DUPLICATE_INGREDIENT'] as const) {
    await page.route('**/rest/v1/rpc/save_menu', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: code }) }),
    )
    await page.goto('/menus')
    await page.getByRole('button', { name: t.addButton, ...exact }).click()
    await page.getByLabel(t.fieldName, exact).fill('ไข่เจียว')
    await addLine(page, 0, 'ไข่', '2')
    await page.getByRole('button', { name: th.common.save, ...exact }).click()
    await expect(page.getByRole('alert').filter({ hasText: th.errors[code] })).toBeVisible()
    await expect(page.getByRole('heading', { name: t.formAddTitle })).toBeVisible()
    expect((await admin.from('menus').select('id')).data).toEqual([])
    await page.unroute('**/rest/v1/rpc/save_menu')
  }
})

test('แก้ไขสูตร: เปลี่ยนชื่อ อัตราที่ใช้ได้จริง และเพิ่มวัตถุดิบ แล้วทำได้และต้นทุนเปลี่ยนตาม', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.goto('/menus')
  await expect(menuCard(page).getByTestId('can-make')).toHaveText(t.canMake(5))

  await page.getByRole('button', { name: `${t.editButton} ไข่เจียว`, ...exact }).click()
  await expect(page.getByRole('heading', { name: t.formEditTitle })).toBeVisible()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียวฟู')
  await page.getByLabel(t.fieldYield, exact).fill('80')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  const card = menuCard(page, 'ไข่เจียวฟู')
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(4))
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`8.50 ${th.common.baht}`))
  await expect(card).toContainText(t.recipeLine('ไข่', `2 ${th.units.piece}`, '80'))

  await page.getByRole('button', { name: `${t.editButton} ไข่เจียวฟู`, ...exact }).click()
  await addLine(page, 1, 'แป้ง', '50')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  await expect(card).toContainText(t.recipeLine('แป้ง', `50 ${th.units.g}`, '100'))
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(0))
  await expect(page.getByTestId('menu-ไข่เจียว')).toHaveCount(0)
})

test('บันทึกการทำ 2 จาน: ตัดของจากรอบที่หมดอายุก่อน เหลือ 6 และเห็นในหน้าคลัง', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.goto('/menus')
  await page.getByRole('button', { name: `${t.cookButton} ไข่เจียว`, ...exact }).click()
  await page.getByLabel(t.fieldPlates, exact).fill('2')
  await page.getByLabel(t.fieldNote, exact).fill('ทดลองทำ')
  await page.getByRole('button', { name: t.submitCook, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastCooked)
  await expect(menuCard(page).getByTestId('can-make')).toHaveText(t.canMake(3))
  expect(await lotQtys(egg.id)).toEqual([0, 6])
  expect(await usableStock(egg.id)).toBe(6)

  await page.goto('/pantry')
  await expect(page.getByTestId('ingredient-ไข่').getByTestId('usable-total')).toContainText('6')
  await page.goto('/cooking-history')
  await expect(page.getByText('ทดลองทำ')).toBeVisible()
})

test('บันทึกการทำเกินที่มี: เห็นข้อความของไม่พอพร้อมรายการที่ขาด และคลังไม่เปลี่ยน', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }, { ingredient_id: flour.id, qty: 100 }] })
  await page.goto('/menus')
  await page.getByRole('button', { name: `${t.cookButton} ไข่เจียว`, ...exact }).click()
  await page.getByLabel(t.fieldPlates, exact).fill('10')
  await page.getByRole('button', { name: t.submitCook, ...exact }).click()

  await expect(page.getByRole('alert').filter({ hasText: th.errors.INSUFFICIENT_STOCK })).toBeVisible()
  const list = page.getByTestId('shortage-list')
  await expect(list).toContainText(t.shortageLine('ไข่', `10 ${th.units.piece}`))
  await expect(list).toContainText(t.shortageLine('แป้ง', `1,000 ${th.units.g}`))
  expect(await lotQtys(egg.id)).toEqual([3, 7])
  expect((await admin.from('cooking_logs').select('id')).data).toEqual([])
})

test('เพิ่มของที่ขาดสำหรับ 10 จาน: ไข่อยู่ในรายการวางแผนที่หน้ารายการซื้อของ', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.goto('/menus')
  await page.getByRole('button', { name: `${t.shortageButton} ไข่เจียว`, ...exact }).click()
  await page.getByLabel(t.fieldPlatesWanted, exact).fill('10')
  await page.getByRole('button', { name: t.submitShortage, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastShortage(1))
  const { data } = await admin.from('shopping_items').select('ingredient_id,planned_qty,source')
  expect(data).toEqual([{ ingredient_id: egg.id, planned_qty: 10, source: 'planned_menu' }])

  await page.goto('/shopping')
  const item = page.getByRole('listitem').filter({ hasText: 'ไข่' }).filter({ hasText: th.shopping.plannedQty(`10 ${th.units.piece}`) })
  await expect(item).toBeVisible()
})

test('เพิ่มของที่ขาดเมื่อของพอแล้ว: เห็นข้อความว่าไม่มีของที่ขาด และไม่เพิ่มรายการ', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.goto('/menus')
  await page.getByRole('button', { name: `${t.shortageButton} ไข่เจียว`, ...exact }).click()
  await page.getByLabel(t.fieldPlatesWanted, exact).fill('2')
  await page.getByRole('button', { name: t.submitShortage, ...exact }).click()
  await expect(page.getByText(t.shortageNone)).toBeVisible()
  expect((await admin.from('shopping_items').select('id')).data).toEqual([])
})

test('เก็บรายการอาหารถาวร: ถามยืนยัน เห็นหน้าต่างผลลัพธ์ และรายการหายจากหน้าหลัก', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.goto('/menus')
  await page.getByRole('button', { name: `${t.archiveButton} ไข่เจียว`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.archiveMessage('ไข่เจียว'))
  await confirm.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await expect(menuCard(page)).toBeVisible()

  await page.getByRole('button', { name: `${t.archiveButton} ไข่เจียว`, ...exact }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: t.archiveButton, ...exact }).click()
  const result = page.getByRole('alertdialog')
  await expect(result).toContainText(t.archiveDoneMessage('ไข่เจียว'))
  await result.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(menuCard(page)).toHaveCount(0)
  await expect(page.getByText(t.empty)).toBeVisible()
  expect((await admin.from('menus').select('archived')).data).toEqual([{ archived: true }])
})
