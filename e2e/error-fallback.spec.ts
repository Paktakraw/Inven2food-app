import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './support/auth'
import { resetData } from './support/seed'
import { th, errorMessage } from '../src/lib/th'

const PATHS = ['/', '/pantry', '/ingredients', '/menus', '/cooking-history', '/shopping']

type Handler = (route: import('@playwright/test').Route) => Promise<void>
const raw = (status: number, body: object): Handler => (route) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const FAILURES: Record<string, { expected: string; handler: Handler }> = {
  'การเชื่อมต่อล้ม': { expected: th.errors.NETWORK, handler: (route) => route.abort('failed') },
  'ข้อผิดพลาดดิบ 23514': {
    expected: th.errors.INVALID_DATA,
    handler: raw(400, { code: '23514', details: null, hint: null, message: 'new row violates check constraint "lots_qty_remaining_check"' }),
  },
  'ข้อผิดพลาดดิบ 22P02': {
    expected: th.errors.INVALID_DATA,
    handler: raw(400, { code: '22P02', message: 'invalid input syntax for type uuid: "abc"' }),
  },
  'ข้อผิดพลาดดิบ 500 ที่ไม่รู้จัก': {
    expected: th.errors.UNKNOWN,
    handler: raw(500, { code: 'XX000', message: 'internal error: something broke' }),
  },
}

async function expectNoLatin(page: Page, where: string) {
  const text = await page.evaluate(() => document.body.innerText)
  const stripped = ['Inven2Food', 'Email', 'Password'].reduce((t, w) => t.split(w).join(''), text)
  const hits = stripped.match(/[A-Za-z][A-Za-z0-9'’-]*/g) ?? []
  expect(hits, `พบข้อความอังกฤษดิบในหน้า "${where}": ${hits.join(', ')}`).toEqual([])
}

test.beforeEach(async () => {
  await resetData()
})

for (const [label, { expected, handler }] of Object.entries(FAILURES)) {
  for (const path of PATHS) {
    test(`${path} เมื่อ${label} แสดงข้อความไทยกลาง ๆ`, async ({ page }) => {
      await loginAs(page)
      await page.route(/\/(rest|rpc)\/v1\//, handler)
      await page.goto(path)
      // supabase-js retries failed GETs with backoff, so a dead network takes several seconds to surface
      await expect(page.locator('main')).toContainText(expected, { timeout: 25_000 })
      await expectNoLatin(page, `${path} (${label})`)
    })
  }
}

test('ล็อกอินเมื่อเครือข่ายล้ม แสดงข้อความไทยกลาง ๆ', async ({ page }) => {
  await page.goto('/login')
  await page.route(/\/auth\/v1\//, (route) => route.abort('failed'))
  await page.getByLabel('Email').fill('a@b.co')
  await page.getByLabel('Password').fill('x')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('form [role="alert"]')).toHaveText(errorMessage('UNKNOWN'))
  await expectNoLatin(page, '/login (เครือข่ายล้ม)')
})

test('ล็อกอินเมื่อเซิร์ฟเวอร์ตอบ 500 ดิบ แสดงข้อความไทยกลาง ๆ', async ({ page }) => {
  await page.goto('/login')
  await page.route(/\/auth\/v1\//, (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 500, msg: 'Internal server error' }) }),
  )
  await page.getByLabel('Email').fill('a@b.co')
  await page.getByLabel('Password').fill('x')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('form [role="alert"]')).toHaveText(errorMessage('UNKNOWN'))
  await expectNoLatin(page, '/login (500 ดิบ)')
})
