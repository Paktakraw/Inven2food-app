import { expect, test, type Locator, type Page } from '@playwright/test'
import { formatThaiDate } from '../src/lib/format'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import {
  admin, isoDay, checkInAsTestUser, resetData, seedIngredient, seedLot, seedPurchaseUnit, seedShoppingItem, setReorderPoint, shoppingRows,
} from './support/seed'

const t = th.shopping
const exact = { exact: true }
const DRAFT_KEY = 'inven2food.shopping-draft' // เก็บฉบับร่างในเบราว์เซอร์ (ชื่อคีย์ภายในที่ผู้ใช้ไม่เห็น)

let egg: { id: string; name: string }
let tray: { id: string }

// ไข่ (ชิ้น) จุดสั่งซื้อซ้ำ 10 เหลือ 4 และมีหน่วยซื้อ ถาด = 30 ชิ้น
test.beforeEach(async ({ page }) => {
  await resetData()
  egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece', default_zone: 'fridge' })
  await setReorderPoint(egg.id, 10)
  tray = await seedPurchaseUnit({ ingredient_id: egg.id, name: 'ถาด', factor: 30 })
  await seedLot({ ingredient_id: egg.id, qty: 4, unit_cost: 2, expires_on: isoDay(10) })
  await loginAs(page)
})

const item = (page: Page, name = 'ไข่') => page.getByTestId(`item-${name}`)
const market = (page: Page, name = 'ไข่') => page.getByTestId(`market-${name}`)
const digits = (iso: string) => formatThaiDate(iso).replaceAll('/', '')
const trayLabel = th.ingredients.unitLabel('ถาด', 30, th.units.piece)

async function typeDate(input: Locator, iso: string) {
  await input.pressSequentially(digits(iso))
  await expect(input).toHaveValue(formatThaiDate(iso))
}

async function openMarket(page: Page) {
  await page.goto('/shopping')
  await page.getByRole('button', { name: t.modeMarket, ...exact }).click()
}

const field = {
  qty: (row: Locator) => row.getByLabel(`${t.fieldQty} (ถาด)`, exact),
  price: (row: Locator) => row.getByLabel(t.fieldTotalPrice, exact),
  expiry: (row: Locator) => row.getByLabel(th.pantry.fieldExpiry, exact),
  unit: (row: Locator) => row.getByLabel(t.fieldUnit, exact),
}

// ราคาที่กรอกคือราคารวมที่จ่าย: หน้าจอไม่แสดงตัวเลขราคาเป็นข้อความ (เช่น ราคาต่อถาด) และมีช่องราคาช่องเดียว
async function expectTotalPriceOnly(row: Locator) {
  await expect(row.getByLabel(/ราคา/)).toHaveCount(1)
  const text = await row.innerText()
  expect(text).not.toMatch(/\d[\d.,]*\s*บาท/)
  expect(text).not.toContain('ต่อถาด')
  expect(text).not.toContain('ต่อชิ้น')
}

const alertWith = (scope: Page | Locator, text: string) => scope.getByRole('alert').filter({ hasText: text })
const checkIn = (page: Page) => page.getByRole('button', { name: t.checkInButton, ...exact })

test('ของใกล้หมด: ไข่เหลือ 4 ต่ำกว่าจุดสั่งซื้อซ้ำ 10 เห็นข้อเสนอ เพิ่มแล้วเห็นแถวพร้อมข้อความ ยังมีอยู่', async ({ page }) => {
  await page.goto('/shopping')
  const offer = page.getByTestId('low-ไข่')
  await expect(offer).toContainText(t.lowStockLine('ไข่', `4 ${th.units.piece}`, `10 ${th.units.piece}`))
  await page.getByRole('button', { name: t.addToListAria('ไข่'), ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastAdded)
  await expect(item(page)).toBeVisible()
  await expect(item(page).getByTestId('still-have')).toHaveText(t.stillHave(`4 ${th.units.piece}`, formatThaiDate(isoDay(10))))
  await expect(offer).toHaveCount(0)
  await expect(page.getByText(t.lowStockEmpty, exact)).toBeVisible()
  expect(await shoppingRows(egg.id)).toEqual([{ status: 'planned', planned_qty: null }])
})

test('ยังมีอยู่ ถ้าของไม่มีวันหมดอายุ: แสดงว่าไม่มีวันหมดอายุ และถ้าไม่มีของเลยจะไม่แสดงข้อความ', async ({ page }) => {
  {
    const { error } = await admin.from('lots').update({ expires_on: null }).eq('ingredient_id', egg.id)
    if (error) throw error
  }
  const salt = await seedIngredient({ name: 'เกลือ', base_unit: 'g' })
  await seedShoppingItem({ ingredient_id: egg.id })
  await seedShoppingItem({ ingredient_id: salt.id })
  await page.goto('/shopping')
  await expect(item(page).getByTestId('still-have')).toHaveText(t.stillHaveNoExpiry(`4 ${th.units.piece}`))
  await expect(item(page, 'เกลือ')).toBeVisible()
  await expect(item(page, 'เกลือ').getByTestId('still-have')).toHaveCount(0)
})

test('เพิ่มเอง: ต้องเลือกวัตถุดิบก่อน แล้วเพิ่มได้ครั้งเดียวต่อวัตถุดิบ ไม่เกิดแถวซ้ำและไม่แก้ปริมาณเดิม', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id, planned_qty: 5 })
  await page.goto('/shopping')
  const form = page.getByRole('region', { name: t.manualHeading })
  await form.getByRole('button', { name: t.addToList, ...exact }).click()
  await expect(alertWith(page, t.valIngredient)).toBeVisible()

  // ไข่อยู่ในรายการแล้ว: ไม่มีข้อเสนอของใกล้หมดซ้ำ และเพิ่มเองซ้ำได้แค่ข้อความว่ามีแล้ว
  await expect(page.getByTestId('low-ไข่')).toHaveCount(0)
  await form.getByLabel(t.fieldIngredient, exact).selectOption({ label: 'ไข่' })
  await form.getByRole('button', { name: t.addToList, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastAlready)
  await expect(page.getByTestId('item-ไข่')).toHaveCount(1)
  await expect(item(page)).toContainText(t.plannedQty(`5 ${th.units.piece}`))
  expect(await shoppingRows(egg.id)).toEqual([{ status: 'planned', planned_qty: 5 }])
})

test('เพิ่มเองวัตถุดิบที่ยังไม่อยู่ในรายการ: เห็นแถวใหม่และข้อความว่ามีของอยู่เท่าไร', async ({ page }) => {
  const rice = await seedIngredient({ name: 'ข้าวสาร', base_unit: 'g' })
  await page.goto('/shopping')
  const form = page.getByRole('region', { name: t.manualHeading })
  await form.getByLabel(t.fieldIngredient, exact).selectOption({ label: 'ข้าวสาร' })
  await form.getByRole('button', { name: t.addToList, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastAdded)
  await expect(item(page, 'ข้าวสาร')).toBeVisible()
  expect(await shoppingRows(rice.id)).toEqual([{ status: 'planned', planned_qty: null }])
})

test('ลบรายการซื้อของ: ยืนยันก่อน ปิดแล้วไม่ลบ ยืนยันแล้วเห็นหน้าผลลัพธ์และแถวหาย', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id })
  await page.goto('/shopping')
  await page.getByRole('button', { name: t.deleteAria('ไข่'), ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.deleteMessage('ไข่'))
  await confirm.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await expect(confirm).toBeHidden()
  await expect(item(page)).toBeVisible()

  await page.getByRole('button', { name: t.deleteAria('ไข่'), ...exact }).click()
  await confirm.getByRole('button', { name: t.deleteButton, ...exact }).click()
  const result = page.getByRole('alertdialog').filter({ hasText: t.deleteDoneTitle })
  await expect(result).toContainText(t.deleteDoneMessage('ไข่'))
  await result.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(result).toBeHidden()
  await expect(item(page)).toHaveCount(0)
  await expect(page.getByText(t.listEmpty, exact)).toBeVisible()
  expect(await shoppingRows(egg.id)).toEqual([])
})

test('จ่ายตลาด: ไข่ 2 ถาด ราคารวม 150 ได้ 60 ชิ้น ทุน 2.50 ต่อชิ้น ฉบับร่างอยู่หลังรีเฟรช และถูกล้างหลังนำเข้าคลัง', async ({ page }) => {
  const expiry = isoDay(30)
  const planned = await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await expect(field.unit(row)).toContainText(trayLabel)
  await row.getByLabel(t.tickLabel('ไข่'), exact).check()
  await field.qty(row).fill('2')
  await field.price(row).fill('150')
  await typeDate(field.expiry(row), expiry)
  await expect(field.price(row)).toHaveValue('150')
  await expect(field.expiry(row)).toHaveValue(formatThaiDate(expiry))
  await expectTotalPriceOnly(row)

  expect(await page.evaluate((k) => localStorage.getItem(k), DRAFT_KEY)).not.toBeNull()
  await openMarket(page)
  await expect(row.getByLabel(t.tickLabel('ไข่'), exact)).toBeChecked()
  await expect(field.qty(row)).toHaveValue('2')
  await expect(field.price(row)).toHaveValue('150')
  await expect(field.expiry(row)).toHaveValue(formatThaiDate(expiry))

  await checkIn(page).click()
  await expect(page.getByRole('status')).toContainText(t.toastCheckedIn(1))
  await expect(page.getByText(t.marketEmpty, exact)).toBeVisible()
  expect(await page.evaluate((k) => localStorage.getItem(k), DRAFT_KEY)).toBeNull()

  const { data: lots } = await admin.from('lots').select('qty_remaining,unit_cost,expires_on,zone,purchase_qty,purchase_total_price').eq('ingredient_id', egg.id).eq('purchase_qty', 2)
  expect(lots).toHaveLength(1)
  expect(Number(lots![0].qty_remaining)).toBe(60)
  expect(Number(lots![0].unit_cost)).toBe(2.5)
  expect(Number(lots![0].purchase_total_price)).toBe(150)
  expect(lots![0].expires_on).toBe(expiry)
  expect(lots![0].zone).toBe('fridge')
  const { data: shop } = await admin.from('shopping_items').select('status').eq('id', planned.id).single()
  expect(shop?.status).toBe('checked_in')

  await page.goto('/pantry')
  const card = page.getByTestId('ingredient-ไข่')
  await expect(card.getByTestId('usable-total')).toContainText(/(^|\D)64(\D|$)/)
  await card.getByRole('button', { name: th.pantry.expandLots(2), ...exact }).click()
  const lot = card.getByTestId('lot').filter({ hasText: th.pantry.lotBought('2', 'ถาด', `60 ${th.units.piece}`, `150 ${th.common.baht}`) })
  await expect(lot).toContainText(th.pantry.lotUnitCost(`2.5 ${th.common.baht}`, th.units.piece))
})

test('ซื้อล่าสุด: ใช้การซื้อครั้งล่าสุด (ไม่ใช่ครั้งเก่า) เติมราคาตามปริมาณใหม่ แต่ไม่ทับราคาที่พิมพ์เอง', async ({ page }) => {
  // ซื้อ 2 ครั้งคนละราคา: ครั้งเก่า 1 ถาด 100 บาท (เมื่อ 5 วันก่อน) ครั้งล่าสุด 2 ถาด 150 บาท
  await checkInAsTestUser([{ ingredient_id: egg.id, purchase_unit_id: tray.id, qty: 1, total_price: 100, expires_on: isoDay(20) }])
  const { error } = await admin.from('lots').update({ purchased_on: isoDay(-5) }).eq('ingredient_id', egg.id).eq('purchase_qty', 1)
  if (error) throw error
  await checkInAsTestUser([{ ingredient_id: egg.id, purchase_unit_id: tray.id, qty: 2, total_price: 150, expires_on: isoDay(20) }])
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  const hint = row.getByTestId('last-purchase')
  await expect(hint).toHaveText(t.lastPurchase('2', 'ถาด', '150'))
  await expect(hint).not.toContainText('100')
  await expect(hint).not.toContainText('75')

  await field.qty(row).fill('3')
  await expect(field.price(row)).toHaveValue('225')
  await field.qty(row).fill('1')
  await expect(field.price(row)).toHaveValue('75')
  await expect(hint).toHaveText(t.lastPurchase('2', 'ถาด', '150'))

  await field.price(row).fill('99')
  await field.qty(row).fill('4')
  await expect(field.price(row)).toHaveValue('99')
})

test('หน่วยซื้ออื่นที่ไม่เคยซื้อ: เลือกแพ็คแล้วกรอกปริมาณ ช่องราคายังว่าง ไม่เอาราคาของถาดมาใช้', async ({ page }) => {
  await seedPurchaseUnit({ ingredient_id: egg.id, name: 'แพ็ค', factor: 6 })
  await checkInAsTestUser([{ ingredient_id: egg.id, purchase_unit_id: tray.id, qty: 2, total_price: 150, expires_on: isoDay(20) }])
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await field.unit(row).selectOption({ label: th.ingredients.unitLabel('แพ็ค', 6, th.units.piece) })
  await expect(row.getByTestId('last-purchase')).toHaveCount(0)
  await row.getByLabel(`${t.fieldQty} (แพ็ค)`, exact).fill('3')
  await expect(row.getByLabel(t.fieldTotalPrice, exact)).toHaveValue('')
  // กลับมาที่ถาด ช่องราคายังว่างอยู่ จึงเติมราคาแนะนำให้
  await field.unit(row).selectOption({ label: trayLabel })
  await expect(row.getByLabel(t.fieldTotalPrice, exact)).toHaveValue('225')
})

test('กดนำเข้าคลังเร็ว ๆ สองครั้ง: ได้รอบเดียว นำเข้าครั้งเดียว', async ({ page }) => {
  const planned = await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await row.getByLabel(t.tickLabel('ไข่'), exact).check()
  await field.qty(row).fill('2')
  await field.price(row).fill('150')
  await checkIn(page).dblclick()
  await expect(page.getByText(t.marketEmpty, exact)).toBeVisible()

  const { data: lots } = await admin.from('lots').select('qty_remaining,purchase_qty').eq('ingredient_id', egg.id).eq('purchase_qty', 2)
  expect(lots).toHaveLength(1)
  expect(Number(lots![0].qty_remaining)).toBe(60)
  const { count } = await admin.from('lots').select('id', { count: 'exact', head: true }).eq('ingredient_id', egg.id)
  expect(count).toBe(2) // รอบเดิม 1 รอบ + รอบใหม่ 1 รอบ
  const { data: shop } = await admin.from('shopping_items').select('status').eq('id', planned.id).single()
  expect(shop?.status).toBe('checked_in')
})

test('ยังไม่เคยซื้อ: ไม่มีข้อความซื้อล่าสุด และช่องราคาว่าง', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await expect(row.getByTestId('last-purchase')).toHaveCount(0)
  await field.qty(row).fill('3')
  await expect(field.price(row)).toHaveValue('')
})

test('วันหมดอายุย้อนหลัง: เห็นข้อความไทยของ EXPIRY_IN_PAST ไม่เกิดรอบใหม่ และฉบับร่างยังอยู่', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await row.getByLabel(t.tickLabel('ไข่'), exact).check()
  await field.qty(row).fill('1')
  await field.price(row).fill('70')
  await typeDate(field.expiry(row), isoDay(-3))
  await checkIn(page).click()

  await expect(alertWith(page, th.errors.EXPIRY_IN_PAST)).toBeVisible()
  const { count } = await admin.from('lots').select('id', { count: 'exact', head: true }).eq('ingredient_id', egg.id)
  expect(count).toBe(1)
  expect((await shoppingRows(egg.id))[0].status).toBe('planned')
  await expect(row.getByLabel(t.tickLabel('ไข่'), exact)).toBeChecked()
  expect(await page.evaluate((k) => localStorage.getItem(k), DRAFT_KEY)).not.toBeNull()
})

test('ค่าที่กรอกไม่ถูกต้อง: วันที่ที่ไม่มีจริง ปริมาณและราคาแบบ 1e1 ถูกปฏิเสธด้วยข้อความไทย', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await row.getByLabel(t.tickLabel('ไข่'), exact).check()

  await checkIn(page).click()
  await expect(alertWith(page, t.valQty)).toBeVisible()
  await expect(alertWith(page, t.valPrice)).toBeVisible()

  await field.qty(row).fill('1e1')
  await field.price(row).fill('1e1')
  await field.expiry(row).fill('31/02/70')
  await checkIn(page).click()
  await expect(alertWith(row, t.valQty)).toBeVisible()
  await expect(alertWith(row, t.valPrice)).toBeVisible()
  await expect(alertWith(row, th.pantry.valDate)).toBeVisible()

  // วันที่ผิดอย่างเดียว: ต้องไม่ถูกตีความว่าไม่มีวันหมดอายุ
  await field.qty(row).fill('1')
  await field.price(row).fill('70')
  await checkIn(page).click()
  await expect(alertWith(row, th.pantry.valDate)).toBeVisible()
  await expect(alertWith(row, t.valQty)).toHaveCount(0)
  const { count } = await admin.from('lots').select('id', { count: 'exact', head: true }).eq('ingredient_id', egg.id)
  expect(count).toBe(1)
})

test('ไม่ติ๊กอะไรเลยแล้วกดนำเข้าคลัง: เห็นข้อความให้ติ๊กก่อน', async ({ page }) => {
  await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  await checkIn(page).click()
  await expect(alertWith(page, t.nothingTicked)).toBeVisible()
})

test('วัตถุดิบที่ไม่มีหน่วยซื้อ: ติ๊กไม่ได้ และเห็นข้อความบอกให้เพิ่มหน่วยซื้อ', async ({ page }) => {
  const salt = await seedIngredient({ name: 'เกลือ', base_unit: 'g' })
  await seedShoppingItem({ ingredient_id: salt.id })
  await openMarket(page)
  const row = market(page, 'เกลือ')
  await expect(row).toContainText(t.noUnits)
  await expect(row.getByLabel(t.tickLabel('เกลือ'), exact)).toBeDisabled()
})

test('นำเข้าคลังซ้ำ: รายการที่ถูกนำเข้าไปแล้วจากที่อื่น เห็นข้อความไทยของ ALREADY_CHECKED_IN และไม่เกิดรอบซ้ำ', async ({ page }) => {
  const planned = await seedShoppingItem({ ingredient_id: egg.id })
  await openMarket(page)
  const row = market(page)
  await row.getByLabel(t.tickLabel('ไข่'), exact).check()
  await field.qty(row).fill('1')
  await field.price(row).fill('70')

  // หน้านี้ยังเห็นรายการเดิม แต่มีการนำเข้าคลังรายการเดียวกันไปแล้วจากอีกที่หนึ่ง
  await checkInAsTestUser([{ shopping_item_id: planned.id, ingredient_id: egg.id, purchase_unit_id: tray.id, qty: 1, total_price: 70 }])
  await checkIn(page).click()

  await expect(alertWith(page, th.errors.ALREADY_CHECKED_IN)).toBeVisible()
  const { count } = await admin.from('lots').select('id', { count: 'exact', head: true }).eq('ingredient_id', egg.id)
  expect(count).toBe(2) // รอบเดิม 1 รอบ + รอบจากการนำเข้าครั้งแรก
  await expect(page.getByText(t.marketEmpty, exact)).toBeVisible()
})

test('ไม่มีรายการและไม่มีของใกล้หมด: เห็นข้อความว่างภาษาไทยทั้งโหมดวางแผนและจ่ายตลาด', async ({ page }) => {
  await setReorderPoint(egg.id, 1)
  await page.goto('/shopping')
  await expect(page.getByText(t.lowStockEmpty, exact)).toBeVisible()
  await expect(page.getByText(t.listEmpty, exact)).toBeVisible()
  await page.getByRole('button', { name: t.modeMarket, ...exact }).click()
  await expect(page.getByText(t.marketEmpty, exact)).toBeVisible()
})
