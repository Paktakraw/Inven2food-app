import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, isoDay, lotQtys, resetData, seedIngredient, seedLot, seedMenu, usableStock } from './support/seed'

const t = th.cookingHistory
const exact = { exact: true }

let egg: { id: string; name: string }

// ไข่ 10 ชิ้นใน 2 รอบ: 3 ชิ้น ทุน 2 (หมดอายุก่อน) และ 7 ชิ้น ทุน 4
test.beforeEach(async ({ page }) => {
  await resetData()
  egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await seedLot({ ingredient_id: egg.id, qty: 3, unit_cost: 2, expires_on: isoDay(5) })
  await seedLot({ ingredient_id: egg.id, qty: 7, unit_cost: 4, expires_on: isoDay(20) })
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await loginAs(page)
})

const logs = (page: Page) => page.getByTestId('cook-log')

async function cook(page: Page, menu: string, plates: string, note?: string) {
  await page.getByLabel(th.nav.menus, exact).selectOption({ label: menu })
  await page.getByRole('button', { name: t.recordButton, ...exact }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(th.menus.fieldPlates, exact).fill(plates)
  if (note) await dialog.getByLabel(th.menus.fieldNote, exact).fill(note)
  await dialog.getByRole('button', { name: th.menus.submitCook, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(th.menus.toastCooked)
}

test('ยังไม่มีประวัติ: เห็นข้อความว่างภาษาไทย และปุ่มบันทึกกดไม่ได้จนกว่าจะเลือกรายการอาหาร', async ({ page }) => {
  await page.goto('/cooking-history')
  await expect(page.getByText(t.empty, exact)).toBeVisible()
  await expect(logs(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: t.recordButton, ...exact })).toBeDisabled()
  await page.getByLabel(th.nav.menus, exact).selectOption({ label: 'ไข่เจียว' })
  await expect(page.getByRole('button', { name: t.recordButton, ...exact })).toBeEnabled()
})

test('ทำไข่เจียว 2 จาน: บันทึกสถานะทำแล้ว ต้นทุน 10 บาท ตัดไข่จากรอบที่หมดอายุก่อน เหลือ 6', async ({ page }) => {
  await page.goto('/cooking-history')
  await cook(page, 'ไข่เจียว', '2', 'ทดลองทำ')

  await expect(logs(page)).toHaveCount(1)
  const log = logs(page).first()
  await expect(log).toContainText('ไข่เจียว')
  await expect(log).toContainText(t.plates('2'))
  await expect(log.getByTestId('log-status')).toHaveText(t.statusDone)
  // 3 ชิ้นแรกทุน 2 = 6 และอีก 1 ชิ้นทุน 4 = 4 รวม 10 บาท
  await expect(log.getByTestId('log-cost')).toHaveText(t.cost('10.00 บาท'))
  await expect(log).toContainText(t.noteLabel('ทดลองทำ'))
  await expect(log.getByRole('button', { name: `${t.cancelButton} ไข่เจียว`, ...exact })).toBeVisible()

  expect(await lotQtys(egg.id)).toEqual([0, 6])
  expect(await usableStock(egg.id)).toBe(6)
  const { data } = await admin.from('cooking_logs').select('status,total_cost').single()
  expect(data?.status).toBe('done')
  expect(Number(data?.total_cost)).toBe(10)
})

test('ยกเลิกบันทึก: กด ปิด ในหน้ายืนยันแล้วไม่มีอะไรเปลี่ยน', async ({ page }) => {
  await page.goto('/cooking-history')
  await cook(page, 'ไข่เจียว', '2')
  await logs(page).first().getByRole('button', { name: `${t.cancelButton} ไข่เจียว`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.cancelMessage('ไข่เจียว', t.plates('2')))
  await confirm.getByRole('button', { name: th.common.close, ...exact }).click()
  await expect(confirm).toBeHidden()
  await expect(logs(page).first().getByTestId('log-status')).toHaveText(t.statusDone)
  expect(await lotQtys(egg.id)).toEqual([0, 6])
})

test('ยกเลิกบันทึก: ยืนยันแล้วเห็นหน้าผลลัพธ์ สถานะยกเลิก ปุ่มยกเลิกหาย และไข่กลับเข้ารอบเดิม 6 กลับเป็น 10', async ({ page }) => {
  await page.goto('/cooking-history')
  await cook(page, 'ไข่เจียว', '2')
  expect(await usableStock(egg.id)).toBe(6)

  await logs(page).first().getByRole('button', { name: `${t.cancelButton} ไข่เจียว`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.cancelTitle)
  await confirm.getByRole('button', { name: t.cancelButton, ...exact }).click()

  const result = page.getByRole('alertdialog').filter({ hasText: t.cancelDoneTitle })
  await expect(result).toContainText(t.cancelDoneMessage('ไข่เจียว'))
  await result.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(result).toBeHidden()

  const log = logs(page).first()
  await expect(log.getByTestId('log-status')).toHaveText(t.statusCancelled)
  await expect(log.getByRole('button', { name: t.cancelButton })).toHaveCount(0)
  // คืนเข้ารอบเดิม ไม่ใช่รอบใหม่
  expect(await lotQtys(egg.id)).toEqual([3, 7])
  expect(await usableStock(egg.id)).toBe(10)
  const { count } = await admin.from('lots').select('id', { count: 'exact', head: true }).eq('ingredient_id', egg.id)
  expect(count).toBe(2)
  const { data } = await admin.from('cooking_logs').select('status').single()
  expect(data?.status).toBe('cancelled')

  await page.goto('/pantry')
  await expect(page.getByTestId('ingredient-ไข่').getByTestId('usable-total')).toContainText(/(^|\D)10(\D|$)/)
})

test('รายการอาหารหลายรายการ: ประวัติเรียงใหม่สุดก่อน และมีชื่อรายการอาหารกำกับ', async ({ page }) => {
  await seedMenu({ name: 'ไข่ต้ม', items: [{ ingredient_id: egg.id, qty: 1 }] })
  await page.goto('/cooking-history')
  await cook(page, 'ไข่เจียว', '1')
  await expect(logs(page)).toHaveCount(1)
  await cook(page, 'ไข่ต้ม', '3')
  await expect(logs(page)).toHaveCount(2)
  await expect(logs(page).nth(0)).toContainText('ไข่ต้ม')
  await expect(logs(page).nth(0)).toContainText(t.plates('3'))
  await expect(logs(page).nth(1)).toContainText('ไข่เจียว')
  await expect(logs(page).nth(1)).toContainText(t.plates('1'))
  expect(await usableStock(egg.id)).toBe(5)
})

test('ทำเกินที่มี: เห็นข้อความของไม่พอ ไม่เกิดบันทึก และคลังไม่เปลี่ยน', async ({ page }) => {
  await page.goto('/cooking-history')
  await page.getByLabel(th.nav.menus, exact).selectOption({ label: 'ไข่เจียว' })
  await page.getByRole('button', { name: t.recordButton, ...exact }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(th.menus.fieldPlates, exact).fill('6')
  await dialog.getByRole('button', { name: th.menus.submitCook, ...exact }).click()
  await expect(dialog.getByRole('alert').filter({ hasText: th.errors.INSUFFICIENT_STOCK })).toBeVisible()
  expect(await lotQtys(egg.id)).toEqual([3, 7])
  expect((await admin.from('cooking_logs').select('id')).data).toEqual([])
})

test('รายการอาหารที่เก็บถาวรแล้ว: ไม่อยู่ในตัวเลือก แต่ประวัติเดิมยังแสดงชื่อ', async ({ page }) => {
  await page.goto('/cooking-history')
  await cook(page, 'ไข่เจียว', '1')
  const { error } = await admin.from('menus').update({ archived: true }).eq('name', 'ไข่เจียว')
  if (error) throw error
  await page.reload()
  await expect(logs(page).first()).toContainText('ไข่เจียว')
  await expect(page.getByLabel(th.nav.menus, exact).locator('option', { hasText: 'ไข่เจียว' })).toHaveCount(0)
})
