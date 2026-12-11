import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, buyItem, resetData, seedBuyItem, seedIngredient, seedMenu } from './support/seed'

const t = th.buyList
const exact = { exact: true }

test.beforeEach(async ({ page }) => {
  await resetData()
  await loginAs(page)
  await page.goto('/ingredients')
})

const row = (page: Page, name: string) => page.locator('li', { hasText: name })
const add = async (page: Page, name: string, unit?: string) => {
  await page.getByLabel(t.fieldName, exact).fill(name)
  if (unit) await page.getByLabel(th.purchaseUnit.unitName, exact).selectOption(unit)
  await page.getByRole('button', { name: t.addButton, ...exact }).click()
}

test('เมนูมี 6 หน้าเรียงตามลำดับ และไม่มีหน้าประวัติทำอาหาร', async ({ page }) => {
  const names = await page.locator('nav a').allTextContents()
  expect(names).toEqual(['หน้าหลัก', 'วัตถุดิบ', 'ซื้อจริง', 'คลัง', 'รายการอาหาร', 'บันทึกสูตร'])
})

test('เพิ่มรายการวัตถุดิบพร้อมหน่วยซื้อ เห็นแถวและมีข้อความแจ้งสั้น ๆ', async ({ page }) => {
  await add(page, 'ไข่ไก่', 'แผง')
  await expect(page.getByRole('status')).toContainText(t.toastAdded)
  await expect(row(page, 'ไข่ไก่')).toContainText(t.unitLabel('แผง'))
  const saved = await buyItem('ไข่ไก่')
  expect(saved).toMatchObject({ unit_name: 'แผง', ticked: false, ingredient_id: null })
  await expect(page.getByRole('status')).toBeEmpty({ timeout: 6000 })
})

test('ชื่อซ้ำ (ต่างกันแค่ช่องว่างหรือตัวพิมพ์) ขึ้นข้อความไทย', async ({ page }) => {
  await add(page, 'ไข่ไก่')
  await expect(row(page, 'ไข่ไก่')).toBeVisible()
  await add(page, ' ไข่ไก่ ')
  await expect(page.getByRole('alert').filter({ hasText: th.errors.DUPLICATE_NAME })).toBeVisible()
  await expect(page.locator('li')).toHaveCount(1)
})

test('ติ๊กแล้วแถวถูกขีดฆ่าและไม่หาย ปลดติ๊กได้ และยังไม่ติ๊กเรียงก่อน', async ({ page }) => {
  await add(page, 'กระเทียม')
  await expect(row(page, 'กระเทียม')).toBeVisible()
  await add(page, 'พริก')
  await expect(row(page, 'พริก')).toBeVisible()

  const tick = row(page, 'กระเทียม').getByRole('checkbox', { name: t.tickAria('กระเทียม') })
  await tick.click()
  await expect(tick).toBeChecked()
  await expect(row(page, 'กระเทียม').locator('.line-through')).toBeVisible()
  await expect(page.locator('li')).toHaveCount(2)
  // un-ticked first, ticked last
  await expect(page.locator('li').first()).toContainText('พริก')
  expect((await buyItem('กระเทียม'))?.ticked).toBe(true)

  await row(page, 'กระเทียม').getByRole('checkbox', { name: t.tickAria('กระเทียม') }).click()
  await expect(row(page, 'กระเทียม').getByRole('checkbox')).not.toBeChecked()
  await expect(row(page, 'กระเทียม').locator('.line-through')).toHaveCount(0)
  expect((await buyItem('กระเทียม'))?.ticked).toBe(false)
})

test('ลบรายการที่ยังไม่เคยซื้อ ต้องยืนยันก่อนและมีหน้าต่างแจ้งผล', async ({ page }) => {
  await seedBuyItem({ name: 'ผักชี' })
  await page.reload()
  await row(page, 'ผักชี').getByRole('button', { name: t.deleteButton, ...exact }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText(t.deleteMessage('ผักชี'))
  await dialog.getByRole('button', { name: t.deleteButton, ...exact }).click()
  await expect(dialog).toContainText(t.deleteDoneMessage('ผักชี'))
  await dialog.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(row(page, 'ผักชี')).toHaveCount(0)
  expect(await buyItem('ผักชี')).toBeNull()
})

test('รายการที่เคยซื้อแล้วใช้เก็บถาวร และถูกบล็อกถ้าอยู่ในสูตร', async ({ page }) => {
  const free = await seedIngredient({ name: 'หอม', base_unit: 'g' })
  await seedBuyItem({ name: 'หอม', ticked: true, ingredient_id: free.id })
  const used = await seedIngredient({ name: 'หมู', base_unit: 'g' })
  await seedBuyItem({ name: 'หมู', ticked: true, ingredient_id: used.id })
  await seedMenu({ name: 'ข้าวหมู', items: [{ ingredient_id: used.id, qty: 100 }] })
  await page.reload()

  // in a recipe: blocked, with the Thai message inside the dialog
  await row(page, 'หมู').getByRole('button', { name: t.archiveButton, ...exact }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: t.archiveButton, ...exact }).click()
  await expect(dialog).toContainText(th.errors.INGREDIENT_IN_RECIPE)
  await dialog.getByRole('button', { name: th.common.cancel, ...exact }).click()
  await expect(row(page, 'หมู')).toBeVisible()

  // not in a recipe: archived, item and ingredient
  await row(page, 'หอม').getByRole('button', { name: t.archiveButton, ...exact }).click()
  await dialog.getByRole('button', { name: t.archiveButton, ...exact }).click()
  await expect(dialog).toContainText(t.archiveDoneMessage('หอม'))
  await dialog.getByRole('button', { name: th.common.ok, ...exact }).click()
  await expect(row(page, 'หอม')).toHaveCount(0)
  const { data } = await admin.from('ingredients').select('archived').eq('id', free.id).single()
  expect(data?.archived).toBe(true)
})

test('เปลี่ยนชื่อรายการ ชื่อวัตถุดิบเปลี่ยนตาม และชื่อซ้ำถูกปฏิเสธ', async ({ page }) => {
  const ing = await seedIngredient({ name: 'นม', base_unit: 'ml' })
  await seedBuyItem({ name: 'นม', ticked: true, ingredient_id: ing.id })
  await seedBuyItem({ name: 'ชีส' })
  await page.reload()

  await row(page, 'นม').getByRole('button', { name: t.renameButton, ...exact }).click()
  await page.getByLabel(t.renameTitle('นม'), exact).fill('นมสด')
  await page.getByRole('button', { name: t.renameSubmit, ...exact }).click()
  await expect(page.getByRole('status')).toContainText(t.toastRenamed)
  await expect(row(page, 'นมสด')).toBeVisible()
  const { data } = await admin.from('ingredients').select('name').eq('id', ing.id).single()
  expect(data?.name).toBe('นมสด')

  await row(page, 'ชีส').getByRole('button', { name: t.renameButton, ...exact }).click()
  await page.getByLabel(t.renameTitle('ชีส'), exact).fill('นมสด')
  await page.getByRole('button', { name: t.renameSubmit, ...exact }).click()
  await expect(page.getByRole('alert').filter({ hasText: th.errors.DUPLICATE_NAME })).toBeVisible()
})

test('ที่อยู่เดิม /shopping ส่งต่อไปหน้าซื้อจริง', async ({ page }) => {
  await page.goto('/shopping')
  await expect(page).toHaveURL(/\/purchase$/)
})

test('แท็บเก่ากดลบรายการที่ถูกนำเข้าคลังไปแล้วจากอีกแท็บ: ลบไม่สำเร็จ ขึ้นข้อความไทย และวัตถุดิบกับรายการยังอยู่', async ({ page }) => {
  await seedBuyItem({ name: 'ผักกาด' })
  await page.reload()
  await expect(row(page, 'ผักกาด')).toBeVisible() // หน้านี้ยังเห็นว่ายังไม่เคยซื้อ จึงมีปุ่มลบ

  // อีกแท็บนำเข้าคลังไปแล้ว: สร้างวัตถุดิบและผูกกับรายการ
  const item = await buyItem('ผักกาด')
  const ing = await seedIngredient({ name: 'ผักกาด', base_unit: 'g' })
  await admin.from('buy_list_items').update({ ingredient_id: ing.id, ticked: true }).eq('id', item!.id)

  await row(page, 'ผักกาด').getByRole('button', { name: t.deleteButton, ...exact }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: t.deleteButton, ...exact }).click()
  await expect(dialog).toContainText(th.errors.NOT_FOUND)
  await dialog.getByRole('button', { name: th.common.cancel, ...exact }).click()

  expect(await buyItem('ผักกาด')).toMatchObject({ ingredient_id: ing.id })
  // รายการโหลดใหม่แล้ว ตอนนี้เป็นปุ่มเก็บถาวรแทนปุ่มลบ
  await expect(row(page, 'ผักกาด').getByRole('button', { name: t.archiveButton, ...exact })).toBeVisible()
})
