import { expect, test, type Page } from '@playwright/test'
import { formatThaiDate } from '../src/lib/format'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, checkInAsTestUser, isoDay, lotQtys, resetData, seedBuyItem, seedIngredient, seedLot, usableStock } from './support/seed'

const t = th.pantry
const exact = { exact: true }
const egg = 'ไข่ไก่'
const unit = th.units.egg

let eggId: string

test.beforeEach(async ({ page }) => {
  await resetData()
  eggId = (await seedIngredient({ name: egg, base_unit: 'egg' })).id
  await loginAs(page)
})

const card = (page: Page, name = egg) => page.getByTestId(`pantry-card-${name}`)
const total = (page: Page, name = egg) => card(page, name).getByTestId('usable-total')

test('การ์ดแสดงชื่อ ยอดคงเหลือ วันหมดอายุ และจำนวนวันที่เหลือ', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 30, unit_cost: 4, expires_on: isoDay(14) })
  await page.goto('/pantry')
  await expect(card(page)).toContainText(egg)
  await expect(total(page)).toHaveText(`${t.remaining} 30 ${unit}`)
  await expect(card(page).getByTestId('expiry')).toContainText(t.expiresOn(formatThaiDate(isoDay(14))))
  await expect(card(page).getByTestId('expiry')).toContainText(t.daysLeft(14))
})

test('เรียงตามวันหมดอายุที่ใกล้สุดก่อน รายการที่ไม่มีวันหมดอายุไว้ท้าย', async ({ page }) => {
  await admin.from('ingredients').delete().eq('id', eggId) // เอาการ์ดไข่ไก่ของทุกเทสต์ออก เหลือแค่สามรายการนี้
  const a = await seedIngredient({ name: 'ก-สิบวัน', base_unit: 'g' })
  const b = await seedIngredient({ name: 'ข-สามวัน', base_unit: 'g' })
  const c = await seedIngredient({ name: 'ค-ไม่หมดอายุ', base_unit: 'g' })
  await seedLot({ ingredient_id: a.id, qty: 100, expires_on: isoDay(10) })
  await seedLot({ ingredient_id: b.id, qty: 100, expires_on: isoDay(3) })
  await seedLot({ ingredient_id: c.id, qty: 100 })
  await page.goto('/pantry')
  const cards = page.locator('[data-testid^="pantry-card-"]')
  await expect(cards.nth(0)).toContainText('ข-สามวัน')
  await expect(cards.nth(1)).toContainText('ก-สิบวัน')
  await expect(cards.nth(2)).toContainText('ค-ไม่หมดอายุ')
  await expect(cards.nth(2).getByTestId('expiry')).toContainText(t.noExpiry)
})

test('ยอดนับเฉพาะรอบที่ยังไม่หมดอายุ และมีป้ายเตือนจำนวนรอบที่หมดอายุแล้ว', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 5, expires_on: isoDay(-2) })
  await seedLot({ ingredient_id: eggId, qty: 10, expires_on: isoDay(3) })
  await page.goto('/pantry')
  await expect(total(page)).toHaveText(`${t.remaining} 10 ${unit}`)
  await expect(card(page)).toContainText(t.expiredLots(1))
})

test('แท็บรายการ: รอบที่ซื้อ ต้นทุน และข้อมูลการซื้อ (รอบที่ไม่มีข้อมูลการซื้อบอกว่าไม่ระบุ)', async ({ page }) => {
  const item = await seedBuyItem({ name: 'ไข่ไก่ซื้อมา', unit_name: 'แผง' })
  await checkInAsTestUser({ item_id: item.id }) // ซื้อ 1 แผง 30 ฟอง 120 บาท
  await seedLot({ ingredient_id: eggId, qty: 6, unit_cost: 2 })
  await page.goto('/pantry')

  const bought = card(page, 'ไข่ไก่ซื้อมา').getByTestId('lot')
  await expect(bought).toHaveCount(1)
  await expect(bought).toContainText('ซื้อ 1 แผง (30 ฟอง) 120.00 บาท')
  await expect(bought).toContainText(t.lotUnitCost('4 บาท', unit))

  const plain = card(page).getByTestId('lot')
  await expect(plain).toContainText(t.lotNoPurchaseInfo)
  await expect(plain).toContainText(t.lotNoExpiry)
})

test('แท็บเพิ่มจำนวนคงเหลือ: เพิ่ม 10 ฟอง ต้นทุน 5 หมดอายุอีก 7 วัน แล้วยอดรวมเป็น 40', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 30, unit_cost: 4 })
  await page.goto('/pantry')
  await card(page).getByRole('tab', { name: t.tabAdd, ...exact }).click()
  await card(page).getByLabel(t.fieldQty(unit), exact).fill('10')
  await card(page).getByLabel(t.fieldUnitCost(unit), exact).fill('5')
  await card(page).getByLabel(t.fieldDays, exact).fill('7')
  await card(page).getByRole('button', { name: t.submitAdd, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastAdd)
  await expect(total(page)).toHaveText(`${t.remaining} 40 ${unit}`)
  expect((await lotQtys(eggId)).sort((a, b) => a - b)).toEqual([10, 30])
  const { data } = await admin.from('lots').select('expires_on,unit_cost').eq('ingredient_id', eggId).eq('qty_remaining', 10).single()
  expect(data?.expires_on).toBe(isoDay(7))
  expect(Number(data?.unit_cost)).toBe(5)
})

test('เพิ่มจำนวนคงเหลือโดยไม่กรอกต้นทุน ขึ้นข้อความไทยและไม่เพิ่มของ', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 30, unit_cost: 4 })
  await page.goto('/pantry')
  await card(page).getByRole('tab', { name: t.tabAdd, ...exact }).click()
  await card(page).getByLabel(t.fieldQty(unit), exact).fill('10')
  await card(page).getByRole('button', { name: t.submitAdd, ...exact }).click()
  await expect(card(page).getByText(t.valCost, exact)).toBeVisible()
  expect(await usableStock(eggId)).toBe(30)
})

test('ตัดทิ้งรอบที่ซื้อ: ต้องยืนยันก่อนและมีหน้าต่างแจ้งผล ยอดที่ตัดทิ้งหายจากรายการ', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 5, unit_cost: 4, expires_on: isoDay(-2) })
  await seedLot({ ingredient_id: eggId, qty: 10, unit_cost: 4, expires_on: isoDay(5) })
  await page.goto('/pantry')

  const expired = card(page).getByTestId('lot').filter({ hasText: t.expiredBadge })
  await expired.getByRole('button', { name: `${t.discardButton} ${egg}`, ...exact }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText(t.discardMessage(egg, `5 ${unit}`))
  await dialog.getByRole('button', { name: t.discardButton, ...exact }).click()
  await expect(dialog).toContainText(t.discardDoneMessage(egg))
  await dialog.getByRole('button', { name: th.common.ok, ...exact }).click()

  await expect(card(page).getByTestId('lot')).toHaveCount(1)
  await expect(total(page)).toHaveText(`${t.remaining} 10 ${unit}`)
  const { data } = await admin.from('stock_movements').select('reason').eq('reason', 'waste')
  expect(data).toHaveLength(1)
})

test('ตั้งค่าเตือนบันทึกแล้วมีผลกับหน้าหลัก (ของใกล้หมด)', async ({ page }) => {
  await seedLot({ ingredient_id: eggId, qty: 30, unit_cost: 4 })
  await page.goto('/pantry')
  await card(page).getByRole('button', { name: t.alertSettings, ...exact }).click()
  await card(page).getByLabel(t.fieldReorder(unit), exact).fill('50')
  await card(page).getByLabel(t.fieldWarnDays, exact).fill('5')
  await card(page).getByRole('button', { name: t.saveSettings, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSettings)
  const { data } = await admin.from('ingredients').select('reorder_point,expiry_warn_days').eq('id', eggId).single()
  expect({ reorder: Number(data?.reorder_point), days: data?.expiry_warn_days }).toEqual({ reorder: 50, days: 5 })

  await page.goto('/')
  await expect(page.getByTestId('low-row')).toContainText(egg)
})

test('ยังไม่มีของในคลัง ขึ้นข้อความว่างภาษาไทย', async ({ page }) => {
  await admin.from('ingredients').delete().eq('id', eggId)
  await page.goto('/pantry')
  await expect(page.getByText(t.empty, exact)).toBeVisible()
})
