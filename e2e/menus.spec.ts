import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, isoDay, lotQtys, resetData, seedIngredient, seedLot, seedMenu, testUserId, usableStock } from './support/seed'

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

async function addLine(page: Page, index: number, ingredient: string, qty: string) {
  const form = page.locator('main form')
  await form.getByRole('button', { name: t.addLine, ...exact }).click()
  const line = form.getByTestId('recipe-line').nth(index)
  await line.getByLabel(t.fieldIngredient, exact).selectOption({ label: ingredient })
  await line.getByLabel(/^ใช้เท่าไร/).fill(qty)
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
  await expect(card).toContainText(t.recipeLine('ไข่', `2 ${th.units.piece}`))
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

test('ข้อความตรวจฟอร์มเป็นภาษาไทย: ไม่มีชื่อ ไม่เลือกวัตถุดิบ ปริมาณไม่ถูกต้อง', async ({ page }) => {
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.locator('main form').getByRole('button', { name: t.addLine, ...exact }).click()
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  for (const msg of [t.valName, t.valIngredient, t.valQty]) {
    await expect(page.getByRole('alert').filter({ hasText: msg })).toBeVisible()
  }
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
  const empty = await sb.rpc('save_menu', { p_menu_id: null, p_name: 'ไข่เจียว', p_batch_size: 1, p_items: [] })
  expect(empty.error?.message).toBe('RECIPE_EMPTY')
  const item = { ingredient_id: egg.id, qty_per_batch: 1, yield_percent: 100 }
  const dup = await sb.rpc('save_menu', { p_menu_id: null, p_name: 'ไข่เจียว', p_batch_size: 1, p_items: [item, item] })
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

test('แก้ไขสูตร: เปลี่ยนชื่อและเพิ่มวัตถุดิบ ค่าอัตราที่ใช้ได้จริงเดิมยังอยู่ แล้วทำได้และต้นทุนเปลี่ยนตาม', async ({ page }) => {
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2, yield_pct: 80 }] })
  await page.goto('/menus')
  await expect(menuCard(page).getByTestId('can-make')).toHaveText(t.canMake(4))

  await page.getByRole('button', { name: `${t.editButton} ไข่เจียว`, ...exact }).click()
  await expect(page.getByRole('heading', { name: t.formEditTitle })).toBeVisible()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียวฟู')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  const card = menuCard(page, 'ไข่เจียวฟู')
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(4))
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`8.50 ${th.common.baht}`))
  await expect(card).toContainText(t.recipeLineYield('ไข่', `2 ${th.units.piece}`, '80'))

  await page.getByRole('button', { name: `${t.editButton} ไข่เจียวฟู`, ...exact }).click()
  await addLine(page, 1, 'แป้ง', '50')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  await expect(card).toContainText(t.recipeLine('แป้ง', `50 ${th.units.g}`))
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

  await expect(menuCard(page).getByTestId('cook-log')).toContainText(t.noteLabel('ทดลองทำ'))
  await page.goto('/pantry')
  await expect(page.getByTestId('pantry-card-ไข่').getByTestId('usable-total')).toContainText('6')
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

// ---- recipe batch size, history and cancel (flow revision) ----

test('สูตรทำได้หลายจานต่อชุด: ไข่ 1 ฟองต่อ 3 จาน ทำได้ 90 จาน และทำ 3 จานตัดไข่ 1 ฟองพอดี', async ({ page }) => {
  const eggs = await seedIngredient({ name: 'ไข่ไก่', base_unit: 'egg' })
  await seedLot({ ingredient_id: eggs.id, qty: 30, unit_cost: 4 })
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ไข่ต้ม')
  await page.getByLabel(t.fieldBatch, exact).fill('3')
  await addLine(page, 0, 'ไข่ไก่', '1')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)

  const card = menuCard(page, 'ไข่ต้ม')
  await expect(card).toContainText(t.recipeBatch('3'))
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(90))
  await expect(card.getByTestId('menu-cost')).toHaveText(t.costPerPlate(`1.33 ${th.common.baht}`))

  await page.getByRole('button', { name: `${t.cookButton} ไข่ต้ม`, ...exact }).click()
  await page.getByLabel(t.fieldPlates, exact).fill('3')
  await page.getByRole('button', { name: t.submitCook, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastCooked)
  expect(await usableStock(eggs.id)).toBe(29)
})

test('ตัวอย่างของเจ้าของร้าน: ไข่ 30 ฟอง ใช้ 2 ฟอง ทำ 1 จานเหลือ 28 ต้นทุน 8 บาท ยกเลิกแล้วกลับเป็น 30', async ({ page }) => {
  const eggs = await seedIngredient({ name: 'ไข่ไก่', base_unit: 'egg' })
  await seedLot({ ingredient_id: eggs.id, qty: 30, unit_cost: 4 })
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียวใหม่')
  await addLine(page, 0, 'ไข่ไก่', '2')
  await expect(page.locator('main form').getByLabel(t.fieldUnit, exact)).toHaveValue(th.units.egg) // หน่วยในคลังขึ้นเองตามวัตถุดิบที่เลือก
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)

  const card = menuCard(page, 'ไข่เจียวใหม่')
  await expect(card.getByTestId('can-make')).toHaveText(t.canMake(15))
  await page.getByRole('button', { name: `${t.cookButton} ไข่เจียวใหม่`, ...exact }).click()
  await page.getByLabel(t.fieldPlates, exact).fill('1')
  await page.getByRole('button', { name: t.submitCook, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastCooked)
  expect(await usableStock(eggs.id)).toBe(28)

  const log = card.getByTestId('cook-log')
  await expect(log).toHaveCount(1)
  await expect(log).toContainText(t.plates('1'))
  await expect(log).toContainText(t.cost(`8.00 ${th.common.baht}`))
  await expect(log).toContainText(t.statusDone)

  await log.getByRole('button', { name: t.cancelButton, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.cancelMessage('ไข่เจียวใหม่', t.plates('1')))
  await confirm.getByRole('button', { name: t.cancelButton, ...exact }).click()
  await expect(confirm).toContainText(t.cancelDoneMessage('ไข่เจียวใหม่'))
  await confirm.getByRole('button', { name: th.common.ok, ...exact }).click()

  expect(await usableStock(eggs.id)).toBe(30)
  await expect(log).toContainText(t.statusCancelled)
  await expect(log.getByRole('button', { name: t.cancelButton, ...exact })).toHaveCount(0)
})

test('ประวัติใต้การ์ด: แสดง 5 รายการล่าสุด กดดูทั้งหมดได้ และแก้สูตรไม่เปลี่ยนประวัติเดิม', async ({ page }) => {
  const menu = await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  const owner = await testUserId()
  for (let k = 1; k <= 6; k++) {
    const { error } = await admin.from('cooking_logs').insert({
      owner_id: owner, menu_id: menu.id, qty: k, status: 'done', total_cost: k * 10,
      made_at: `${isoDay(-(10 - k))}T05:00:00Z`,
    })
    if (error) throw error
  }
  await page.goto('/menus')
  const logs = menuCard(page).getByTestId('cook-log')
  await expect(logs).toHaveCount(5)
  await expect(logs.first()).toContainText(t.plates('6'))
  await expect(menuCard(page)).not.toContainText(`${t.plates('1')} `)
  await menuCard(page).getByRole('button', { name: t.historyShowAll, ...exact }).click()
  await expect(logs).toHaveCount(6)

  await page.getByRole('button', { name: `${t.editButton} ไข่เจียว`, ...exact }).click()
  await page.getByLabel(/^ใช้เท่าไร/).fill('3')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  await expect(menuCard(page).getByTestId('cook-log').first()).toContainText(t.cost(`60.00 ${th.common.baht}`))
})

test('ไม่มีวัตถุดิบในคลังเลย: ฟอร์มสูตรบอกให้ไปนำเข้าคลังที่หน้าซื้อจริงก่อน', async ({ page }) => {
  await resetData() // ล้างวัตถุดิบและรอบที่ซื้อทั้งหมดของผู้ใช้ทดสอบ
  await page.goto('/menus')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await expect(page.getByText(t.noIngredients, exact)).toBeVisible()
})
