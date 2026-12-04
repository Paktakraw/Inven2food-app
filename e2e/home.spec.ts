import { expect, test, type Page } from '@playwright/test'
import { formatThaiDate } from '../src/lib/format'
import { th } from '../src/lib/th'
import { loginAs } from './support/auth'
import { admin, isoDay, resetData, testUserId, seedIngredient, seedLot, seedMenu, seedShoppingItem, setReorderPoint, shoppingRows } from './support/seed'

const t = th.home
const exact = { exact: true }

test.beforeEach(async ({ page }) => {
  await resetData()
  await loginAs(page)
})

const section = (page: Page, heading: string) => page.getByRole('region', { name: heading, ...exact })
const expiringRows = (page: Page) => section(page, t.expiringHeading).getByTestId('expiring-row')
const lowRows = (page: Page) => section(page, t.lowStockHeading).getByTestId('low-row')
// ตัวประกาศเส้นทางของ Next.js ก็เป็น role=alert แต่ว่างเปล่า จึงนับเฉพาะที่มีข้อความ
const errorAlerts = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ })
const recentRows = (page: Page) => section(page, t.recentHeading).getByTestId('recent-row')

async function seedExpiringSet() {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  const flour = await seedIngredient({ name: 'แป้ง', base_unit: 'g' })
  const milk = await seedIngredient({ name: 'นม', base_unit: 'ml' })
  const rice = await seedIngredient({ name: 'ข้าวสาร', base_unit: 'g' }) // เกินช่วงเตือน 3 วัน
  const yogurt = await seedIngredient({ name: 'โยเกิร์ต', base_unit: 'g' }) // หมดอายุแล้ว
  const jam = await seedIngredient({ name: 'แยม', base_unit: 'g' }) // เตือนก่อน 7 วัน
  await admin.from('ingredients').update({ expiry_warn_days: 7 }).eq('id', jam.id)
  // เพิ่มตามลำดับสลับกัน เพื่อให้เห็นว่าหน้าจอเรียงตามวันหมดอายุ ไม่ใช่ลำดับที่เพิ่ม
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(2) })
  await seedLot({ ingredient_id: jam.id, qty: 250, expires_on: isoDay(6) })
  await seedLot({ ingredient_id: milk.id, qty: 1000, expires_on: isoDay(0) })
  await seedLot({ ingredient_id: flour.id, qty: 500, expires_on: isoDay(1) })
  await seedLot({ ingredient_id: rice.id, qty: 900, expires_on: isoDay(5) })
  await seedLot({ ingredient_id: yogurt.id, qty: 300, expires_on: isoDay(-1) })
  return { egg }
}

async function expectExpiringList(page: Page) {
  const rows = expiringRows(page)
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('นม')
  await expect(rows.nth(0)).toContainText(`1,000 ${th.units.ml}`)
  await expect(rows.nth(0)).toContainText(t.expiresOn(formatThaiDate(isoDay(0))))
  await expect(rows.nth(0)).toContainText(t.daysLeft(0))
  await expect(rows.nth(1)).toContainText('แป้ง')
  await expect(rows.nth(1)).toContainText(t.daysLeft(1))
  await expect(rows.nth(2)).toContainText('ไข่')
  await expect(rows.nth(2)).toContainText(`4 ${th.units.piece}`)
  await expect(rows.nth(2)).toContainText(t.expiresOn(formatThaiDate(isoDay(2))))
  await expect(rows.nth(2)).toContainText('เหลืออีก 2 วัน')
  await expect(rows.nth(3)).toContainText('แยม')
  await expect(rows.nth(3)).toContainText(t.daysLeft(6))
  const text = await section(page, t.expiringHeading).innerText()
  for (const absent of ['ข้าวสาร', 'โยเกิร์ต']) expect(text).not.toContain(absent)
}

test('ใกล้หมดอายุ: เรียงตามวันหมดอายุ แสดงเหลืออีก N วัน ตามช่วงเตือนของแต่ละวัตถุดิบ ไม่รวมของหมดอายุแล้วหรือเกินช่วงเตือน', async ({ page }) => {
  await seedExpiringSet()
  await page.goto('/')
  await expectExpiringList(page)
})

// หน้าหลักคำนวณ จำนวนวันที่เหลือ ในเบราว์เซอร์ (src/app/(app)/page.tsx ใช้ todayBangkok() ฝั่งเบราว์เซอร์)
// จึงทดสอบนี้มีความหมายเมื่อวันที่ตามเขตเวลาของเครื่องต่างจากวันที่ตามเวลากรุงเทพ ณ ตอนนี้ เลือกเขตเวลาที่วันต่างกันจริง
// ถ้าเขตเวลาของเครื่องกลับไปใช้วันที่ท้องถิ่นแทนเวลากรุงเทพ ตัวเลขวันที่เหลือจะผิดไป 1 วัน
const dateIn = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const otherZone = ['Pacific/Honolulu', 'Pacific/Kiritimati'].find((tz) => dateIn(tz) !== dateIn('Asia/Bangkok'))

test.describe('เขตเวลา', () => {
  test.skip(!otherZone, 'ไม่มีเขตเวลาที่วันที่ต่างจากกรุงเทพ ณ ตอนนี้')
  test.use({ timezoneId: otherZone })
  test('เปิดจากเครื่องที่ตั้งเวลาต่างจากกรุงเทพ: จำนวนวันที่เหลือยังนับตามเวลากรุงเทพ', async ({ page }) => {
    expect(dateIn(otherZone!)).not.toBe(dateIn('Asia/Bangkok'))
    await seedExpiringSet()
    await page.goto('/')
    await expectExpiringList(page)
  })
})

test('ของใกล้หมด: แสดงยอดที่ใช้ได้เทียบกับจุดสั่งซื้อซ้ำ ไม่รวมรอบที่หมดอายุแล้ว และไม่รวมของที่ยังพอ', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  const flour = await seedIngredient({ name: 'แป้ง', base_unit: 'g' })
  const salt = await seedIngredient({ name: 'เกลือ', base_unit: 'g' })
  await seedIngredient({ name: 'น้ำมัน', base_unit: 'ml' })
  await setReorderPoint(egg.id, 10)
  await setReorderPoint(flour.id, 1000)
  await setReorderPoint(salt.id, 100)
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(30) })
  await seedLot({ ingredient_id: flour.id, qty: 800, expires_on: isoDay(60) })
  await seedLot({ ingredient_id: flour.id, qty: 5000, expires_on: isoDay(-2) }) // หมดอายุแล้ว ไม่นับ
  await seedLot({ ingredient_id: salt.id, qty: 500 }) // พอแล้ว
  // น้ำมันไม่มีจุดสั่งซื้อซ้ำ จึงไม่ถูกเตือน
  await page.goto('/')

  await expect(lowRows(page)).toHaveCount(2)
  const eggRow = lowRows(page).filter({ hasText: 'ไข่' })
  await expect(eggRow).toContainText(t.lowStockLine(`4 ${th.units.piece}`, `10 ${th.units.piece}`))
  const flourRow = lowRows(page).filter({ hasText: 'แป้ง' })
  await expect(flourRow).toContainText(t.lowStockLine(`800 ${th.units.g}`, `1,000 ${th.units.g}`))
  await expect(section(page, t.lowStockHeading)).not.toContainText('เกลือ')
})

test('ของที่ไม่มีรอบเหลือเลย: แสดงเหลือ 0 ในรายการของใกล้หมด', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await setReorderPoint(egg.id, 10)
  await page.goto('/')
  await expect(lowRows(page)).toHaveCount(1)
  await expect(lowRows(page).first()).toContainText(t.lowStockLine(`0 ${th.units.piece}`, `10 ${th.units.piece}`))
})

test('เพิ่มเข้ารายการซื้อของ: กดครั้งเดียวได้แถวเดียว ปุ่มเปลี่ยนเป็นข้อความว่าอยู่ในรายการแล้ว และไปปรากฏที่หน้ารายการซื้อของ', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await setReorderPoint(egg.id, 10)
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(30) })
  await page.goto('/')

  const button = page.getByRole('button', { name: t.addToShoppingAria('ไข่'), ...exact })
  await button.dblclick() // คลิกซ้ำเร็ว ๆ ต้องไม่เกิดแถวซ้ำ
  await expect(page.getByRole('status')).toContainText(th.shopping.toastAdded)
  await expect(lowRows(page).first()).toContainText(t.alreadyPlanned)
  await expect(button).toHaveCount(0)
  expect(await shoppingRows(egg.id)).toEqual([{ status: 'planned', planned_qty: null }])

  await page.reload()
  await expect(lowRows(page).first()).toContainText(t.alreadyPlanned)
  await expect(page.getByRole('button', { name: t.addToShoppingAria('ไข่'), ...exact })).toHaveCount(0)

  await page.goto('/shopping')
  await expect(page.getByTestId('item-ไข่')).toHaveCount(1)
  await expect(page.getByTestId('item-ไข่').getByTestId('still-have')).toBeVisible()
})

test('ไข่อยู่ในรายการซื้อของแล้วก่อนเปิดหน้าหลัก: เห็นข้อความว่าอยู่ในรายการแล้ว ไม่มีปุ่มเพิ่ม', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await setReorderPoint(egg.id, 10)
  await seedShoppingItem({ ingredient_id: egg.id, planned_qty: 5 })
  await page.goto('/')
  await expect(lowRows(page).first()).toContainText(t.alreadyPlanned)
  await expect(page.getByRole('button', { name: t.addToShopping })).toHaveCount(0)
  expect(await shoppingRows(egg.id)).toEqual([{ status: 'planned', planned_qty: 5 }])
})

test('ประวัติทำอาหารล่าสุด: แสดง 5 รายการใหม่สุดก่อน พร้อมสถานะและต้นทุน และมีลิงก์ไปดูทั้งหมด', async ({ page }) => {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  const menu = await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  const owner = await testUserId()
  // qty 1..6 จานทำเมื่อ 9..4 วันก่อน (6 จานใหม่สุด) รายการ 3 จานถูกยกเลิก
  for (let k = 1; k <= 6; k++) {
    const { error } = await admin.from('cooking_logs').insert({
      owner_id: owner,
      menu_id: menu.id,
      qty: k,
      status: k === 3 ? 'cancelled' : 'done',
      total_cost: k * 10,
      made_at: `${isoDay(-(10 - k))}T05:00:00Z`, // เที่ยงวันตามเวลากรุงเทพ จึงไม่ขึ้นกับเขตเวลาของเครื่อง
    })
    if (error) throw error
  }
  await page.goto('/')

  const rows = recentRows(page)
  await expect(rows).toHaveCount(5)
  const plates = [6, 5, 4, 3, 2]
  for (const [i, k] of plates.entries()) {
    await expect(rows.nth(i)).toContainText('ไข่เจียว')
    await expect(rows.nth(i)).toContainText(th.cookingHistory.plates(String(k)))
    await expect(rows.nth(i)).toContainText(th.cookingHistory.cost(`${k * 10}.00 ${th.common.baht}`))
    await expect(rows.nth(i)).toContainText(k === 3 ? th.cookingHistory.statusCancelled : th.cookingHistory.statusDone)
  }
  await expect(rows.nth(0)).toContainText(formatThaiDate(isoDay(-4)))
  await expect(section(page, t.recentHeading)).not.toContainText(th.cookingHistory.plates('1'))

  await section(page, t.recentHeading).getByRole('link', { name: t.viewAll, ...exact }).click()
  await expect(page).toHaveURL(/\/cooking-history$/)
  await expect(page.getByTestId('cook-log')).toHaveCount(6)
})

test('ไม่มีข้อมูลเลย: ทั้งสามกลุ่มแสดงข้อความว่างภาษาไทย ไม่มีข้อความผิดพลาด', async ({ page }) => {
  await page.goto('/')
  await expect(section(page, t.expiringHeading).getByText(t.expiringEmpty, exact)).toBeVisible()
  await expect(section(page, t.lowStockHeading).getByText(t.lowStockEmpty, exact)).toBeVisible()
  await expect(section(page, t.recentHeading).getByText(t.recentEmpty, exact)).toBeVisible()
  await expect(errorAlerts(page)).toHaveCount(0)
})

const SECTIONS = [
  { name: 'ใกล้หมดอายุ', table: 'alert_expiring', failed: t.expiringLoadFailed, heading: t.expiringHeading },
  { name: 'ของใกล้หมด', table: 'alert_low_stock', failed: t.lowStockLoadFailed, heading: t.lowStockHeading },
  { name: 'ประวัติทำอาหารล่าสุด', table: 'cooking_logs', failed: t.recentLoadFailed, heading: t.recentHeading },
]

async function seedAllSections() {
  const egg = await seedIngredient({ name: 'ไข่', base_unit: 'piece' })
  await setReorderPoint(egg.id, 10)
  await seedLot({ ingredient_id: egg.id, qty: 4, expires_on: isoDay(2) })
  const menu = await seedMenu({ name: 'ไข่เจียว', items: [{ ingredient_id: egg.id, qty: 2 }] })
  const { error } = await admin.from('cooking_logs').insert({ owner_id: await testUserId(), menu_id: menu.id, qty: 1, status: 'done', total_cost: 10, made_at: `${isoDay(-1)}T05:00:00Z` })
  if (error) throw error
}

const ROWS = { [t.expiringHeading]: expiringRows, [t.lowStockHeading]: lowRows, [t.recentHeading]: recentRows }

for (const s of SECTIONS) {
  test(`กลุ่ม${s.name}โหลดไม่สำเร็จ: เห็นข้อความผิดพลาดภาษาไทยเฉพาะกลุ่มนั้น กลุ่มอื่นยังแสดงข้อมูลปกติ`, async ({ page }) => {
    await seedAllSections()
    await page.route(new RegExp(`/rest/v1/${s.table}\\?`), (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '22P02', message: 'invalid input syntax for type uuid: "abc"' }) }),
    )
    await page.goto('/')
    const failing = section(page, s.heading)
    await expect(failing.getByRole('alert')).toContainText(`${s.failed}: ${th.errors.INVALID_DATA}`)
    await expect(ROWS[s.heading](page)).toHaveCount(0)
    await expect(errorAlerts(page)).toHaveCount(1)
    for (const other of SECTIONS.filter((o) => o !== s)) {
      await expect(section(page, other.heading).getByRole('alert')).toHaveCount(0)
      await expect(ROWS[other.heading](page)).toHaveCount(1)
      await expect(ROWS[other.heading](page).first()).toContainText(other.heading === t.recentHeading ? 'ไข่เจียว' : 'ไข่')
    }
    expect(await page.locator('main').innerText()).not.toMatch(/invalid input|22P02/)
  })
}
