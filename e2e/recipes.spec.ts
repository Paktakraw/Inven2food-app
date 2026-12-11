import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, lotQtys, resetData, seedIngredient, seedLot } from './support/seed'

const t = th.recipeNotes
const exact = { exact: true }

test.beforeEach(async ({ page }) => {
  await resetData()
  await loginAs(page)
})

const card = (page: Page, name = 'ผัดกะเพรา') => page.getByTestId(`recipe-note-${name}`)

async function fillLine(page: Page, index: number, ingredient: string, qty = '', unit = '') {
  const line = page.locator('main form').getByTestId('note-line').nth(index)
  await line.getByLabel(t.fieldIngredient, exact).fill(ingredient)
  if (qty) await line.getByLabel(t.fieldQty, exact).fill(qty)
  if (unit) await line.getByLabel(t.fieldUnit, exact).selectOption(unit)
}

async function createNote(page: Page) {
  await page.goto('/recipes')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ผัดกะเพรา')
  await page.getByLabel(t.fieldNote, exact).fill('ใส่พริกเยอะ')
  await fillLine(page, 0, 'กะเพรา', '2', 'กำ')
  await page.locator('main form').getByRole('button', { name: t.addLine, ...exact }).click()
  await fillLine(page, 1, 'หมูสับ')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
}

test('จดสูตรด้วยวัตถุดิบที่ไม่มีในคลัง แล้วเห็นส่วนผสมและหมายเหตุ', async ({ page }) => {
  await createNote(page)
  const c = card(page)
  await expect(c).toContainText('กะเพรา 2 กำ')
  await expect(c).toContainText('หมูสับ')
  await expect(c).toContainText(t.noteLabel('ใส่พริกเยอะ'))
})

test('ส่งฟอร์มเปล่า: ขึ้นข้อความภาษาไทยและยังไม่บันทึก', async ({ page }) => {
  await page.goto('/recipes')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByText(t.valName)).toBeVisible()
  await expect(page.getByText(t.valIngredient)).toBeVisible()
  await expect(page.getByText(t.empty)).toHaveCount(0)
})

test('ปริมาณที่ไม่ใช่ตัวเลขถูกปฏิเสธ', async ({ page }) => {
  await page.goto('/recipes')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ต้มยำ')
  await fillLine(page, 0, 'ข่า', 'abc')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByText(t.valQty)).toBeVisible()
})

test('แก้ไขสูตร: เปลี่ยนส่วนผสมแล้วบันทึก', async ({ page }) => {
  await createNote(page)
  await card(page).getByRole('button', { name: new RegExp(`^${t.editButton}`) }).click()
  await page.getByLabel(t.fieldName, exact).fill('ผัดกะเพราไข่ดาว')
  await page.locator('main form').getByRole('button', { name: new RegExp(`^${t.removeLine}`) }).last().click()
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  const c = card(page, 'ผัดกะเพราไข่ดาว')
  await expect(c).toContainText('กะเพรา 2 กำ')
  await expect(c).not.toContainText('หมูสับ')
})

test('ลบสูตร: ถามก่อน แล้วแจ้งผลหลังลบ', async ({ page }) => {
  await createNote(page)
  await card(page).getByRole('button', { name: new RegExp(`^${t.deleteButton}`) }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText(t.deleteMessage('ผัดกะเพรา'))
  await dialog.getByRole('button', { name: t.deleteButton, ...exact }).click()
  await expect(dialog).toContainText(t.deleteDoneMessage('ผัดกะเพรา'))
  await dialog.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByText(t.empty)).toBeVisible()
})

test('บันทึกสูตรไม่แตะสต็อกในคลัง', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  const lot = await seedLot({ ingredient_id: egg.id, qty: 10, unit_cost: 4 })
  const before = await lotQtys(egg.id)
  await page.goto('/recipes')
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await page.getByLabel(t.fieldName, exact).fill('ไข่เจียว')
  await fillLine(page, 0, 'ไข่', '2', 'ฟอง')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  expect(await lotQtys(egg.id)).toEqual(before)
  const { count } = await admin.from('stock_movements').select('id', { count: 'exact', head: true }).eq('lot_id', lot.id)
  expect(count).toBe(1)
})
