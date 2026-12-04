import { expect, test } from '@playwright/test'
import { loginAs } from './support/auth'
import { resetData } from './support/seed'
import { th } from '../src/lib/th'

test.beforeEach(async () => {
  await resetData()
})

test('unauthenticated visit to / redirects to /login', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
})

test('login with test user lands on / and shows six Thai nav names', async ({ page }) => {
  await loginAs(page)
  const nav = page.locator('nav')
  for (const name of Object.values(th.nav)) {
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible()
  }
  await expect(page).toHaveTitle('Inven2Food')
})

test('wrong password shows a Thai error', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill(process.env.TEST_USER_EMAIL!)
  await page.getByLabel('Password').fill('wrong-password')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('form [role="alert"]')).toHaveText(th.errors.INVALID_CREDENTIALS)
  await expect(page).toHaveURL(/\/login$/)
})

test('ส่งฟอร์มเข้าสู่ระบบโดยเว้นช่องว่างแสดงข้อความไทยของระบบ ไม่ใช่ของเบราว์เซอร์', async ({ page }) => {
  await page.goto('/login')
  await page.locator('button[type="submit"]').click()
  await expect(page.locator('form [role="alert"]')).toHaveText(th.login.required)
  await expect(page).toHaveURL(/\/login$/)
})

test('เข้าที่อยู่ที่ไม่มีหลังล็อกอินเห็นหน้าไม่พบหน้าภาษาไทยล้วน', async ({ page }) => {
  await loginAs(page)
  const res = await page.goto('/pantry/ไม่มีหน้านี้')
  expect(res?.status()).toBe(404)
  const main = page.locator('main')
  await expect(main).toContainText(th.pageNotFound.title)
  await expect(main.getByRole('link', { name: th.pageNotFound.backHome, exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/[A-Za-z]{3,}/)
})
