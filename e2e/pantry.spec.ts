import { expect, test, type Locator, type Page } from '@playwright/test'
import { formatThaiDate } from '../src/lib/format'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, isoDay, lotQtys, resetData, seedIngredient, seedLot, usableStock } from './support/seed'

const t = th.pantry
const exact = { exact: true }

let egg: { id: string; name: string }

test.beforeEach(async ({ page }) => {
  await resetData()
  egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece', default_zone: 'fridge' })
  await loginAs(page)
})

const card = (page: Page) => page.getByTestId('ingredient-ไข่')
const total = (page: Page) => card(page).getByTestId('usable-total')
// Independent of src: dd/mm/ + last two digits of (Gregorian year + 543)
const typed = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${String((Number(y) + 543) % 100).padStart(2, '0')}`
}
const digits = (iso: string) => typed(iso).replaceAll('/', '')
const num = (n: number) => new RegExp(`(^|\\D)${n}(\\D|$)`)

async function typeDate(input: Locator, iso: string) {
  await input.pressSequentially(digits(iso))
  await expect(input).toHaveValue(typed(iso))
}

async function openOpening(page: Page) {
  await page.goto('/pantry')
  await page.getByRole('button', { name: `${t.openingButton} ไข่`, ...exact }).click()
}

test('ยอดคงเหลือเริ่มต้น 10 ชิ้น ทุน 2 บาท วันหมดอายุอนาคตแบบ วว/ดด/ปป: เห็นยอดรวม 10 และ 1 รอบ', async ({ page }) => {
  const future = isoDay(30)
  await openOpening(page)
  await page.getByLabel(t.fieldQty(th.units.piece), exact).fill('10')
  await page.getByLabel(t.fieldUnitCost(th.units.piece), exact).fill('2')
  await typeDate(page.getByLabel(t.fieldExpiry, exact), future)
  await page.getByRole('button', { name: t.submitOpening, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastOpening)
  await expect(total(page)).toContainText(num(10))
  await card(page).getByRole('button', { name: t.expandLots(1), ...exact }).click()
  const lots = card(page).getByTestId('lot')
  await expect(lots).toHaveCount(1)
  await expect(lots).toContainText(`${t.lotExpires} ${formatThaiDate(future)}`)
  await expect(lots).toContainText(t.lotUnitCost(`2 ${th.common.baht}`, th.units.piece))
  await expect(lots).not.toContainText(t.expiredBadge)

  const { data } = await admin.from('lots').select('expires_on,unit_cost').eq('ingredient_id', egg.id).single()
  expect(data?.expires_on).toBe(future)
  expect(Number(data?.unit_cost)).toBe(2)
})

test('กด Enter ส่งฟอร์มโดยไม่ต้องออกจากช่องวันที่ ก็ได้วันหมดอายุที่พิมพ์', async ({ page }) => {
  const future = isoDay(45)
  await openOpening(page)
  await page.getByLabel(t.fieldQty(th.units.piece), exact).fill('6')
  await page.getByLabel(t.fieldUnitCost(th.units.piece), exact).fill('3')
  const date = page.getByLabel(t.fieldExpiry, exact)
  await typeDate(date, future)
  await date.press('Enter')

  await expect(page.getByRole('status')).toContainText(t.toastOpening)
  await expect(total(page)).toContainText(num(6))
  const { data } = await admin.from('lots').select('expires_on').eq('ingredient_id', egg.id).single()
  expect(data?.expires_on).toBe(future)
})

test('วันหมดอายุย้อนหลังในฟอร์มยอดเริ่มต้น: เห็นข้อความไทยของ EXPIRY_IN_PAST และไม่เกิดรอบ', async ({ page }) => {
  await openOpening(page)
  await page.getByLabel(t.fieldQty(th.units.piece), exact).fill('10')
  await page.getByLabel(t.fieldUnitCost(th.units.piece), exact).fill('2')
  await typeDate(page.getByLabel(t.fieldExpiry, exact), isoDay(-5))
  await page.getByRole('button', { name: t.submitOpening, ...exact }).click()

  await expect(page.getByRole('alert').filter({ hasText: th.errors.EXPIRY_IN_PAST })).toBeVisible()
  expect(await lotQtys(egg.id)).toEqual([])
})

test('ข้อความผิดพลาดของฟอร์ม: ปริมาณ ต้นทุน และวันที่ที่ไม่ถูกต้อง', async ({ page }) => {
  await openOpening(page)
  await page.getByRole('button', { name: t.submitOpening, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valQty })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: t.valCost })).toBeVisible()

  await page.getByLabel(t.fieldQty(th.units.piece), exact).fill('5')
  await page.getByLabel(t.fieldUnitCost(th.units.piece), exact).fill('2')
  await page.getByLabel(t.fieldExpiry, exact).fill('31/02/70')
  await page.getByRole('button', { name: t.submitOpening, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valDate })).toBeVisible()
  expect(await lotQtys(egg.id)).toEqual([])
})

test('ปรับยอดตามการนับ −3 จาก 10 เหลือ 7', async ({ page }) => {
  await seedLot({ ingredient_id: egg.id, qty: 10, expires_on: isoDay(30) })
  await page.goto('/pantry')
  await expect(total(page)).toContainText(num(10))

  await page.getByRole('button', { name: `${t.adjustButton} ไข่`, ...exact }).click()
  await page.getByLabel(t.fieldDelta(th.units.piece), exact).fill('-3')
  await page.getByRole('button', { name: t.submitAdjust, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastAdjust)
  await expect(total(page)).toContainText(num(7))
  expect(await usableStock(egg.id)).toBe(7)
  expect(await lotQtys(egg.id)).toEqual([7])
})

test('ปรับยอดเกินที่มี: เห็นข้อความไทยว่าวัตถุดิบไม่พอ และยอดไม่เปลี่ยน', async ({ page }) => {
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(30) })
  await page.goto('/pantry')
  await page.getByRole('button', { name: `${t.adjustButton} ไข่`, ...exact }).click()
  await page.getByLabel(t.fieldDelta(th.units.piece), exact).fill('-9')
  await page.getByRole('button', { name: t.submitAdjust, ...exact }).click()

  await expect(page.getByRole('alert').filter({ hasText: th.errors.INSUFFICIENT_STOCK })).toBeVisible()
  expect(await lotQtys(egg.id)).toEqual([4])
})

test('รอบที่หมดอายุแสดงป้ายหมดอายุแล้ว และไม่รวมในยอดที่ใช้ได้', async ({ page }) => {
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(-5) })
  await seedLot({ ingredient_id: egg.id, qty: 6, expires_on: isoDay(20) })
  await page.goto('/pantry')

  await expect(total(page)).toContainText(`${t.usableTotal} 6 `)
  expect(await usableStock(egg.id)).toBe(6)
  await card(page).getByRole('button', { name: t.expandLots(2), ...exact }).click()
  const lots = card(page).getByTestId('lot')
  await expect(lots).toHaveCount(2)
  const expired = lots.filter({ hasText: t.expiredBadge })
  await expect(expired).toHaveCount(1)
  await expect(expired).toContainText(formatThaiDate(isoDay(-5)))
  await expect(lots.filter({ hasNotText: t.expiredBadge })).toContainText(formatThaiDate(isoDay(20)))
})

test('ตัดทิ้งรอบที่หมดอายุ: ถามยืนยัน เห็นหน้าต่างผลลัพธ์ และรอบเหลือ 0', async ({ page }) => {
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(-5) })
  await seedLot({ ingredient_id: egg.id, qty: 6, expires_on: isoDay(20) })
  await page.goto('/pantry')
  await card(page).getByRole('button', { name: t.expandLots(2), ...exact }).click()

  await page.getByRole('button', { name: `${t.discardButton} ไข่`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.discardTitle)
  await confirm.getByRole('button', { name: th.common.cancel, ...exact }).click()
  expect(await lotQtys(egg.id)).toEqual([4, 6])

  await page.getByRole('button', { name: `${t.discardButton} ไข่`, ...exact }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: t.discardButton, ...exact }).click()
  const result = page.getByRole('alertdialog')
  await expect(result).toContainText(t.discardDoneMessage('ไข่'))
  await result.getByRole('button', { name: th.common.ok, ...exact }).click()

  await expect(card(page).getByTestId('lot')).toHaveCount(1)
  await expect(card(page).getByTestId('lot')).not.toContainText(t.expiredBadge)
  expect((await lotQtys(egg.id))).toEqual([0, 6])
  expect(await usableStock(egg.id)).toBe(6)
  const { data } = await admin.from('stock_movements').select('reason,qty_delta').eq('reason', 'waste')
  expect(data?.map((m) => Number(m.qty_delta))).toEqual([-4])
})

test('พิมพ์ 011272 ได้วันหมดอายุ 2029-12-01 (ปี พ.ศ. 2572)', async ({ page }) => {
  await openOpening(page)
  await page.getByLabel(t.fieldQty(th.units.piece), exact).fill('1')
  await page.getByLabel(t.fieldUnitCost(th.units.piece), exact).fill('1')
  const date = page.getByLabel(t.fieldExpiry, exact)
  await date.pressSequentially('011272')
  await expect(date).toHaveValue('01/12/72')
  await date.press('Enter')
  await expect(page.getByRole('status')).toContainText(t.toastOpening)
  const { data } = await admin.from('lots').select('expires_on').eq('ingredient_id', egg.id).single()
  expect(data?.expires_on).toBe('2029-12-01')
})
