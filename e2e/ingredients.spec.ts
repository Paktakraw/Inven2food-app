import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, resetData, seedIngredient, seedMenu, seedShoppingItem, shoppingRows } from './support/seed'

const t = th.ingredients
const exact = { exact: true }

test.beforeEach(async ({ page }) => {
  await resetData()
  await loginAs(page)
  await page.goto('/ingredients')
})

const row = (page: Page, name: string) => page.locator('tbody tr', { hasText: name })
const openAdd = async (page: Page) => {
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
  await expect(page.getByRole('heading', { name: t.formAddTitle })).toBeVisible()
}

test('เพิ่มวัตถุดิบพร้อมหน่วยซื้อแรก เห็นแถวและป้ายหน่วยซื้อ และมีข้อความแจ้งสั้น ๆ', async ({ page }) => {
  await openAdd(page)
  await page.getByLabel(t.fieldName, exact).fill('ไข่')
  await page.getByLabel(t.fieldBaseUnit, exact).selectOption('piece')
  await page.getByLabel(t.unitName, exact).selectOption('ถาด')
  await page.getByLabel(t.unitFactor, exact).fill('30')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastCreated)
  await expect(row(page, 'ไข่')).toContainText(t.unitLabel('ถาด', 30, th.units.piece))
  await expect(row(page, 'ไข่')).toContainText(th.units.piece)
  await expect(page.getByRole('status')).toBeEmpty({ timeout: 6000 })
})

test('ค่าเริ่มต้นและคำใบ้ของจำนวนต่อหน่วยซื้อ เปลี่ยนตามหน่วยที่เลือก', async ({ page }) => {
  await openAdd(page)
  const factor = page.getByLabel(t.unitFactor, exact)
  await expect(factor).toHaveValue('1')
  await expect(page.getByText(t.factorHint(t.thisUnit, th.units.g), exact)).toBeVisible()

  await page.getByLabel(t.fieldBaseUnit, exact).selectOption('piece')
  await page.getByLabel(t.unitName, exact).selectOption('ถาด')
  await expect(page.getByText(t.factorHint('ถาด', th.units.piece), exact)).toBeVisible()

  await page.getByLabel(t.unitName, exact).selectOption(t.unitOther)
  await page.getByLabel(t.unitCustomName, exact).fill('แผง')
  await expect(page.getByText(t.factorHint('แผง', th.units.piece), exact)).toBeVisible()
})

test('เลือกหน่วยซื้อที่เป็นหน่วยฐานเอง ตั้งจำนวนเป็น 1 แต่ไม่ทับค่าที่พิมพ์เอง', async ({ page }) => {
  await openAdd(page)
  const factor = page.getByLabel(t.unitFactor, exact)
  await page.getByLabel(t.unitName, exact).selectOption('ถาด')
  await factor.fill('30')
  await page.getByLabel(t.unitName, exact).selectOption(th.units.g)
  await expect(factor).toHaveValue('30')

  await page.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await openAdd(page)
  await page.getByLabel(t.unitName, exact).selectOption(th.units.g)
  await expect(page.getByLabel(t.unitFactor, exact)).toHaveValue('1')
})

test('ข้อความผิดพลาดเป็นภาษาไทย: ไม่มีชื่อ และจำนวนต่อหน่วยซื้อเป็น 0', async ({ page }) => {
  await openAdd(page)
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valNameRequired })).toBeVisible()

  await page.getByLabel(t.fieldName, exact).fill('ไข่')
  await page.getByLabel(t.unitName, exact).selectOption('ถาด')
  await page.getByLabel(t.unitFactor, exact).fill('0')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valFactor })).toBeVisible()
  await expect(page.getByRole('heading', { name: t.formAddTitle })).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(0)

  await page.getByLabel(t.unitFactor, exact).fill('abc')
  await page.getByLabel(t.fieldWarnDays, exact).fill('-1')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: t.valWarnDays })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: t.valFactor })).toBeVisible()
})

test('แก้ไขวัตถุดิบ: เปลี่ยนชื่อได้ แต่หน่วยฐานถูกล็อก', async ({ page }) => {
  await seedIngredient({ name: 'นมสด', base_unit: 'ml' })
  await page.reload()
  await page.getByRole('button', { name: `${th.common.edit} นมสด`, ...exact }).click()
  await expect(page.getByRole('heading', { name: t.formEditTitle })).toBeVisible()

  const base = page.getByLabel(t.fieldBaseUnit, exact)
  await expect(base).toBeDisabled()
  await expect(base).toHaveValue('ml')
  await expect(page.getByText(t.baseUnitLocked)).toBeVisible()

  await page.getByLabel(t.fieldName, exact).fill('นมจืด')
  await page.getByLabel(t.fieldReorder, exact).fill('500')
  await page.getByRole('button', { name: th.common.save, ...exact }).click()

  await expect(page.getByRole('status')).toContainText(t.toastSaved)
  await expect(row(page, 'นมจืด')).toContainText('500')
  await expect(row(page, 'นมจืด')).toContainText(th.units.ml)
  await expect(page.getByText('นมสด')).toHaveCount(0)
})

test('แก้ไขวัตถุดิบ: เพิ่ม แก้ไข และลบหน่วยซื้อ', async ({ page }) => {
  await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await page.reload()
  await page.getByRole('button', { name: `${th.common.edit} ไข่`, ...exact }).click()

  await page.getByRole('button', { name: t.unitAdd, ...exact }).click()
  await page.getByLabel(t.unitName, exact).selectOption('โหล')
  await page.getByLabel(t.unitFactor, exact).fill('12')
  await page.getByRole('button', { name: t.unitSave, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastUnitAdded)
  await expect(page.getByRole('listitem').filter({ hasText: t.unitLabel('โหล', 12, th.units.piece) })).toBeVisible()

  await page.getByRole('button', { name: `${t.unitEditAria} โหล`, ...exact }).click()
  await page.getByLabel(t.unitFactor, exact).fill('10')
  await page.getByRole('button', { name: t.unitSave, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastUnitSaved)
  await expect(page.getByRole('listitem').filter({ hasText: t.unitLabel('โหล', 10, th.units.piece) })).toBeVisible()

  await page.getByRole('button', { name: `${t.unitDeleteAria} โหล`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.unitDeleteMessage('โหล'))
  await confirm.getByRole('button', { name: th.common.delete, ...exact }).click()
  await expect(page.getByRole('alertdialog')).toContainText(t.unitDeleteDoneMessage('โหล'))
  await page.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(page.getByText(t.unitsEmpty)).toBeVisible()
})

test('เก็บถาวร: ถามยืนยันก่อน ยกเลิกแล้วแถวยังอยู่ ยืนยันแล้วเห็นหน้าต่างผลลัพธ์และแถวหาย', async ({ page }) => {
  await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await page.reload()
  await expect(row(page, 'ไข่')).toBeVisible()

  await page.getByRole('button', { name: `${t.archive} ไข่`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.archiveTitle)
  await expect(confirm).toContainText(t.archiveMessage('ไข่'))
  await confirm.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await expect(row(page, 'ไข่')).toBeVisible()

  await page.getByRole('button', { name: `${t.archive} ไข่`, ...exact }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: t.archive, ...exact }).click()
  const result = page.getByRole('alertdialog')
  await expect(result).toContainText(t.archiveDoneTitle)
  await expect(result).toContainText(t.archiveDoneMessage('ไข่'))
  await result.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(page.getByText(t.empty)).toBeVisible()

  const { data } = await admin.from('ingredients').select('archived').eq('name', 'ไข่').single()
  expect(data?.archived).toBe(true)
})

test('เก็บถาวรวัตถุดิบที่ยังอยู่ในสูตรไม่ได้: ขึ้นข้อความไทยในกล่องยืนยัน และวัตถุดิบยังอยู่', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  await page.reload()

  await page.getByRole('button', { name: `${t.archive} ไข่`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await confirm.getByRole('button', { name: t.archive, ...exact }).click()
  await expect(confirm).toContainText(th.errors.INGREDIENT_IN_RECIPE)
  await confirm.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await expect(row(page, 'ไข่')).toBeVisible()

  const { data } = await admin.from('ingredients').select('archived').eq('name', 'ไข่').single()
  expect(data?.archived).toBe(false)
})

test('เก็บถาวรวัตถุดิบ: ลบรายการซื้อของที่วางแผนไว้ของวัตถุดิบนั้นด้วย และไม่แตะของวัตถุดิบอื่น', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  const salt = await seedIngredient({ name: 'เกลือ', base_unit: 'g' })
  await seedShoppingItem({ ingredient_id: egg.id, planned_qty: 5 })
  await seedShoppingItem({ ingredient_id: salt.id, planned_qty: 100 })
  await page.reload()

  await page.getByRole('button', { name: `${t.archive} ไข่`, ...exact }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText(t.archiveMessage('ไข่'))
  await confirm.getByRole('button', { name: t.archive, ...exact }).click()
  await expect(page.getByRole('alertdialog')).toContainText(t.archiveDoneTitle)

  expect(await shoppingRows(egg.id)).toEqual([])
  expect((await shoppingRows(salt.id)).map((r) => r.status)).toEqual(['planned'])
})
