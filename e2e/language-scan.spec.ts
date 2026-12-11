import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, resetData, testUserId } from './support/seed'

const ALLOWED = ['Inven2Food', 'Email', 'Password']

async function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [document.title, document.body.innerText]
    document.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((el) => {
      for (const a of ['placeholder', 'title', 'aria-label', 'alt']) {
        const v = el.getAttribute(a)
        if (v) out.push(v)
      }
    })
    return out
  })
}

async function scan(page: Page, where: string) {
  const bad: string[] = []
  for (let text of await visibleTexts(page)) {
    for (const w of ALLOWED) text = text.split(w).join('')
    const hits = text.match(/[A-Za-z][A-Za-z0-9'’-]*/g)
    if (hits) bad.push(...hits)
  }
  expect(bad, `พบตัวอักษรละตินในหน้า "${where}": ${[...new Set(bad)].join(', ')}`).toEqual([])
}

function isoDay(offset: number): string {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
}

async function seedThai() {
  const owner_id = await testUserId()
  const ins = async (table: string, rows: object[]) => {
    const { data, error } = await admin.from(table).insert(rows.map((r) => ({ owner_id, ...r }))).select()
    if (error) throw error
    return data!
  }
  const [flour, egg, milk] = await ins('ingredients', [
    { name: 'แป้งสาลี', base_unit: 'g', default_zone: 'dry', reorder_point: 5000, expiry_warn_days: 7 },
    { name: 'ไข่ไก่', base_unit: 'egg', default_zone: 'fridge', reorder_point: 2, expiry_warn_days: 5 },
    { name: 'นมสด', base_unit: 'ml', default_zone: 'fridge', reorder_point: 100, expiry_warn_days: 3 },
  ])
  await ins('buy_list_items', [
    { name: 'แป้งสาลี', unit_name: 'แพ็ค', ticked: true, ingredient_id: flour.id },
    { name: 'ไข่ไก่', unit_name: 'แผง', ticked: true, ingredient_id: egg.id },
    { name: 'นมสด', unit_name: 'กล่อง', ticked: false, ingredient_id: milk.id },
    { name: 'ผักชี', unit_name: 'ถุง', ticked: false },
  ])
  const lots = await ins('lots', [
    { ingredient_id: flour.id, qty_remaining: 2000, unit_cost: 0.04, purchased_on: isoDay(-3), expires_on: isoDay(2), zone: 'dry', purchase_unit_name: 'แพ็ค', purchase_qty: 2, purchase_factor: 1000, purchase_total_price: 80 },
    { ingredient_id: egg.id, qty_remaining: 20, unit_cost: 4, purchased_on: isoDay(-1), expires_on: isoDay(10), zone: 'fridge', purchase_unit_name: 'แผง', purchase_qty: 1, purchase_factor: 20, purchase_total_price: 80 },
    { ingredient_id: milk.id, qty_remaining: 50, unit_cost: 0.05, purchased_on: isoDay(-5), expires_on: isoDay(-1), zone: 'fridge' },
  ])
  await ins('stock_movements', lots.map((l) => ({ lot_id: l.id, qty_delta: l.qty_remaining, reason: 'opening', unit_cost: l.unit_cost })))
  const [menu] = await ins('menus', [{ name: 'ไข่เจียว' }])
  await ins('recipe_items', [
    { menu_id: menu.id, ingredient_id: egg.id, qty: 2, yield_pct: 100 },
    { menu_id: menu.id, ingredient_id: flour.id, qty: 10, yield_pct: 90 },
  ])
  const [note] = await ins('recipe_notes', [{ name: 'ผัดกะเพรา', note: 'ใส่พริกเยอะ' }])
  await ins('recipe_note_lines', [
    { note_id: note.id, position: 1, ingredient_name: 'กะเพรา', qty: 2, unit: 'กำ' },
    { note_id: note.id, position: 2, ingredient_name: 'พริก' },
  ])
  // a cooking record must go through the SQL function as the signed-in user
  const user = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  const { error: authErr } = await user.auth.signInWithPassword({ email: process.env.TEST_USER_EMAIL!, password: process.env.TEST_USER_PASSWORD! })
  if (authErr) throw authErr
  for (const note of ['ทดลองทำ', null]) {
    const { error } = await user.rpc('record_cooking', { p_menu_id: menu.id, p_qty: 1, p_note: note })
    if (error) throw error
  }
}

test.beforeEach(async () => {
  await resetData()
  await seedThai()
})

test('หน้าเข้าสู่ระบบ (ยังไม่ล็อกอิน)', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('form')).toBeVisible()
  await scan(page, '/login')
  await page.getByLabel('Email').fill('x@y.z')
  await page.getByLabel('Password').fill('wrong-password')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('form [role="alert"]')).toBeVisible()
  await scan(page, '/login (ล็อกอินไม่สำเร็จ)')
})

type Step = { name: string; click: RegExp; role?: 'button' | 'tab'; pre?: RegExp; prep?: (page: Page) => Promise<void>; after?: (page: Page) => Promise<void>; confirm?: boolean; submitEmpty?: boolean }
const pages: { path: string; ready: RegExp; steps: Step[] }[] = [
  { path: '/', ready: /ใกล้หมดอายุ/, steps: [{ name: 'ต้องซื้อ', click: /^ใส่กลับเข้ารายการซื้อ/ }] },
  {
    path: '/ingredients',
    ready: /แป้งสาลี/,
    steps: [
      { name: 'ส่งฟอร์มเพิ่มรายการเปล่า', click: /^เพิ่มรายการ$/, submitEmpty: true },
      { name: 'เปลี่ยนชื่อ', click: /^เปลี่ยนชื่อ$/ },
      { name: 'ลบรายการที่ยังไม่เคยซื้อ', click: /^ลบ$/, confirm: true },
      { name: 'เก็บถาวร', click: /^เก็บถาวร$/, confirm: true },
    ],
  },
  {
    path: '/purchase',
    ready: /ซื้อจริง/,
    steps: [
      { name: 'เลือกวัตถุดิบ', click: /^เอาออก$/, prep: async (page) => { await page.getByLabel(th.purchase.pickIngredient, { exact: true }).selectOption({ label: 'นมสด' }) } },
      { name: 'ส่งการ์ดเปล่า', click: /^นำเข้าคลัง$/, submitEmpty: false, prep: async (page) => { await page.getByLabel(th.purchase.pickIngredient, { exact: true }).selectOption({ label: 'ผักชี' }) }, after: async (page) => { await expect(page.getByRole('button', { name: th.purchase.submit })).toBeVisible() } },
    ],
  },
  {
    path: '/pantry',
    ready: /แป้งสาลี/,
    steps: [
      { name: 'ตั้งค่าการเตือน', click: /^ตั้งค่าการเตือน$/ },
      { name: 'แท็บเพิ่มจำนวนคงเหลือ', click: /^เพิ่มจำนวนคงเหลือ$/, role: 'tab' },
      { name: 'ส่งฟอร์มเพิ่มจำนวนเปล่า', click: /^เพิ่มจำนวนคงเหลือ$/, role: 'tab', submitEmpty: true },
      { name: 'ตัดทิ้ง', click: /^ตัดทิ้ง/, confirm: true },
    ],
  },
  {
    path: '/menus',
    ready: /ไข่เจียว/,
    steps: [
      { name: 'เพิ่มรายการอาหาร', click: /^เพิ่มรายการอาหาร$/ },
      { name: 'ส่งฟอร์มเพิ่มรายการอาหารเปล่า', click: /^เพิ่มรายการอาหาร$/, submitEmpty: true, after: async (page) => { await page.locator('main form').getByRole('button', { name: th.menus.addLine }).click() } },
      { name: 'ทำ', click: /^ทำ ไข่เจียว/ },
      { name: 'แก้ไขรายการอาหาร', click: /^แก้ไข/ },
      { name: 'ยกเลิกบันทึก', click: /^ยกเลิกบันทึก$/, confirm: true },
      { name: 'เก็บถาวร', click: /^เก็บถาวร/, confirm: true },
    ],
  },
  {
    path: '/recipes',
    ready: /ผัดกะเพรา/,
    steps: [
      { name: 'เพิ่มสูตร', click: /^เพิ่มสูตร$/ },
      { name: 'ส่งฟอร์มเพิ่มสูตรเปล่า', click: /^เพิ่มสูตร$/, submitEmpty: true },
      { name: 'แก้ไขสูตร', click: /^แก้ไข/ },
      { name: 'ลบสูตร', click: /^ลบ ผัดกะเพรา/, confirm: true },
    ],
  },
]

for (const p of pages) {
  test(`หน้า ${p.path}`, async ({ page }) => {
    test.setTimeout(90_000)
    await loginAs(page)
    await page.goto(p.path)
    await expect(page.locator('body')).toContainText(p.ready)
    await scan(page, p.path)
    for (const step of p.steps) {
      await page.goto(p.path)
      await expect(page.locator('body')).toContainText(p.ready)
      await step.prep?.(page)
      if (step.pre) await page.getByRole('button', { name: step.pre }).first().click()
      const btn = page.getByRole(step.role ?? 'button', { name: step.click }).first()
      await expect(btn, `ไม่พบปุ่ม "${step.name}" ในหน้า ${p.path}`).toBeVisible()
      await btn.click()
      await step.after?.(page)
      if (step.submitEmpty) {
        await page.locator('main form button[type="submit"]').first().click()
        await expect(page.locator('main form [aria-invalid="true"], main form [role="alert"], main form .text-destructive').first()).toBeVisible()
      }
      if (step.confirm) {
        await page.getByRole('alertdialog').getByRole('button').last().click()
        await expect(page.getByRole('alertdialog').getByRole('button', { name: th.common.ok })).toBeVisible()
      }
      await page.waitForTimeout(300)
      await scan(page, `${p.path} (หลังกด ${step.name})`)
    }
  })
}

test('ข้อความแจ้งสั้น ๆ หลังบันทึก', async ({ page }) => {
  await loginAs(page)
  await page.goto('/ingredients')
  await page.getByLabel(th.buyList.fieldName, { exact: true }).fill('พริกไทย')
  await page.getByRole('button', { name: th.buyList.addButton, exact: true }).click()
  await expect(page.getByText(th.buyList.toastAdded)).toBeVisible()
  await scan(page, '/ingredients (ข้อความแจ้งหลังบันทึก)')
})
