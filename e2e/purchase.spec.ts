import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, buyItem, checkInAsTestUser, resetData, seedBuyItem } from './support/seed'

const t = th.purchase
const exact = { exact: true }

test.beforeEach(async ({ page }) => {
  await resetData()
  await loginAs(page)
})

const pick = (page: Page, name: string) => page.getByLabel(t.pickIngredient, exact).selectOption({ label: name })
const card = (page: Page, name: string) => page.getByTestId(`purchase-card-${name}`)

async function lotsOf(name: string) {
  const item = await buyItem(name)
  if (!item?.ingredient_id) return []
  const { data, error } = await admin.from('lots').select('id,qty_remaining,unit_cost,expires_on,purchase_unit_name,purchase_factor').eq('ingredient_id', item.ingredient_id)
  if (error) throw error
  return data ?? []
}

async function fillFirstEggPurchase(page: Page) {
  const c = card(page, 'ไข่ไก่')
  await c.getByLabel(t.fieldQty('แผง'), exact).fill('1')
  await c.getByLabel(t.fieldFactor('แผง'), exact).fill('30')
  await c.getByLabel(t.fieldBase, exact).selectOption('egg')
  await c.getByLabel(t.fieldPrice, exact).fill('120')
  await c.getByLabel(t.fieldDays, exact).fill('14')
}

test('เลือกวัตถุดิบแล้วเกิดการ์ด ช่องครบ และต้นทุนต่อหน่วยฐานคำนวณให้', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')

  const c = card(page, 'ไข่ไก่')
  await expect(c.getByLabel(th.purchaseUnit.unitName, exact)).toHaveValue('แผง') // เติมจากรายการ
  await fillFirstEggPurchase(page)
  const cost = c.getByLabel(t.fieldCost(th.units.egg), exact)
  await expect(cost).toHaveValue('4')
  await expect(cost).toHaveAttribute('readonly', '')
})

test('นำเข้าคลังครั้งแรก: สร้างวัตถุดิบและรอบที่ซื้อ ติ๊กรายการ การ์ดหายและมีข้อความแจ้ง', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')
  await fillFirstEggPurchase(page)
  await card(page, 'ไข่ไก่').getByRole('button', { name: t.submit, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastCheckedIn('ไข่ไก่'))
  await expect(card(page, 'ไข่ไก่')).toHaveCount(0)
  const lots = await lotsOf('ไข่ไก่')
  expect(lots).toHaveLength(1)
  expect(Number(lots[0].qty_remaining)).toBe(30)
  expect(Number(lots[0].unit_cost)).toBe(4)
  expect(lots[0].purchase_unit_name).toBe('แผง')
  expect(await buyItem('ไข่ไก่')).toMatchObject({ ticked: true })

  await page.goto('/ingredients')
  await expect(page.locator('li', { hasText: 'ไข่ไก่' }).getByRole('checkbox')).toBeChecked()
})

test('ซื้อซ้ำ: หน่วยฐานล็อกและอ่านอย่างเดียว เติมหน่วยซื้อและตัวคูณจากการซื้อล่าสุด แก้ตัวคูณได้', async ({ page }) => {
  const item = await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await checkInAsTestUser({ item_id: item.id }) // แผงละ 30 ฟอง 120 บาท
  await admin.from('buy_list_items').update({ ticked: false, ticked_at: null }).eq('id', item.id) // ปลดติ๊กที่หน้าวัตถุดิบก่อนจึงซื้อซ้ำได้
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')

  const c = card(page, 'ไข่ไก่')
  await expect(c.getByLabel(t.fieldBase, exact)).toHaveCount(0) // ไม่มีดรอปดาวหน่วยฐาน
  await expect(c.getByText(th.units.egg, exact)).toBeVisible()
  await expect(c.getByText(t.baseLocked, exact)).toBeVisible()
  await expect(c.getByLabel(th.purchaseUnit.unitName, exact)).toHaveValue('แผง')
  await expect(c.getByLabel(t.fieldFactor('แผง'), exact)).toHaveValue('30')

  await c.getByLabel(t.fieldQty('แผง'), exact).fill('1')
  await c.getByLabel(t.fieldFactor('แผง'), exact).fill('10')
  await c.getByLabel(t.fieldPrice, exact).fill('50')
  await c.getByRole('button', { name: t.submit, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastCheckedIn('ไข่ไก่'))
  const lots = await lotsOf('ไข่ไก่')
  expect(lots.map((l) => Number(l.qty_remaining)).sort((a, b) => a - b)).toEqual([10, 30])
})

test('กรอกไม่ครบแล้วกดนำเข้าคลัง ขึ้นข้อความไทยที่ช่องนั้น และไม่เกิดรอบที่ซื้อ', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')
  const c = card(page, 'ไข่ไก่')
  await c.getByRole('button', { name: t.submit, ...exact }).click()
  for (const message of [t.valQty, t.valFactor, t.valBase, t.valPrice]) {
    await expect(c.getByText(message, exact)).toBeVisible()
  }
  expect(await lotsOf('ไข่ไก่')).toHaveLength(0)
  expect((await buyItem('ไข่ไก่'))?.ingredient_id).toBeNull()
})

test('ฉบับร่างยังอยู่หลังรีเฟรช', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')
  await card(page, 'ไข่ไก่').getByLabel(t.fieldQty('แผง'), exact).fill('2')
  await page.reload()
  await expect(card(page, 'ไข่ไก่').getByLabel(t.fieldQty('แผง'), exact)).toHaveValue('2')
})

test('ติ๊ก "ของที่มีอยู่แล้ว" บันทึกเป็นยอดคงเหลือเริ่มต้น', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')
  await fillFirstEggPurchase(page)
  await card(page, 'ไข่ไก่').getByLabel(t.fieldOpening, exact).check()
  await card(page, 'ไข่ไก่').getByRole('button', { name: t.submit, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastCheckedIn('ไข่ไก่'))
  const lots = await lotsOf('ไข่ไก่')
  const { data } = await admin.from('stock_movements').select('reason').eq('lot_id', lots[0].id)
  expect(data).toEqual([{ reason: 'opening' }])
})

test('กดนำเข้าคลังสองครั้งติดกัน ได้รอบที่ซื้อเดียว', async ({ page }) => {
  await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await page.goto('/purchase')
  await pick(page, 'ไข่ไก่')
  await fillFirstEggPurchase(page)
  await card(page, 'ไข่ไก่').getByRole('button', { name: t.submit, ...exact }).dblclick()
  await expect(page.getByRole('status')).toContainText(t.toastCheckedIn('ไข่ไก่'))
  await expect(card(page, 'ไข่ไก่')).toHaveCount(0)
  expect(await lotsOf('ไข่ไก่')).toHaveLength(1)
})

test('รายการที่นำเข้าคลังแล้ว (ติ๊กแล้ว) เลือกซ้ำในดรอปดาวไม่ได้', async ({ page }) => {
  const item = await seedBuyItem({ name: 'ไข่ไก่', unit_name: 'แผง' })
  await checkInAsTestUser({ item_id: item.id })
  await page.goto('/purchase')
  await expect(page.getByLabel(t.pickIngredient, exact)).toBeVisible()
  await expect(page.getByLabel(t.pickIngredient, exact).locator('option', { hasText: 'ไข่ไก่' })).toBeDisabled()
})

test('ดรอปดาว: รายการที่ยังไม่ติ๊กอยู่ก่อน', async ({ page }) => {
  await seedBuyItem({ name: 'ก-ซื้อแล้ว', ticked: true })
  await seedBuyItem({ name: 'ข-ยังไม่ซื้อ' })
  await page.goto('/purchase')
  await expect(page.getByLabel(t.pickIngredient, exact)).toBeVisible() // the list loads after the page opens
  const options = await page.getByLabel(t.pickIngredient, exact).locator('option').allTextContents()
  expect(options).toEqual([t.pickPlaceholder, 'ข-ยังไม่ซื้อ', 'ก-ซื้อแล้ว'])
})
