#!/usr/bin/env node
/** Capture 390/1440 mockup-aligned screens for RC1 routes and dialogs (16.2). */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-screens'
await mkdir(out, { recursive: true })
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const wait = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(120)
}
const browser = await chromium.launch()
const manifest = []
async function shot(page, name, fullPage = false) {
  const file = `${out}/${name}.png`
  await page.screenshot({ path: file, fullPage, animations: 'disabled' })
  const info = await page.evaluate(() => ({ title: document.title, width: document.documentElement.scrollWidth }))
  manifest.push({ name, file, ...info })
}
try {
  for (const vp of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const suffix = `-${vp.width}`
    const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    const publicRoutes = [
      ['home', '/'], ['companies', '/companies'], ['card', '/party/1643003031'],
      ['card-ogrn-only', '/party/1001601570080'], ['card-documents', '/party/1643003031?tab=documents'],
      ['pricing', '/pricing'], ['faq', '/faq'], ['legal', '/legal'], ['status', '/status'],
      ['monitoring-guest', '/monitoring'], ['login', '/login'], ['signup', '/signup'],
      ['reset-password', '/reset-password?token=expired-token'],
    ]
    for (const [name, path] of publicRoutes) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await wait(page)
      if (name.startsWith('card')) await page.locator('.rp-report').waitFor()
      if (name === 'companies') await page.locator('.cs-list__item').first().waitFor()
      await shot(page, `${name}${suffix}`)
      if (name === 'login' || name === 'signup') {
        await page.keyboard.press('Escape')
      }
    }
    // Account tabs with API fixture
    const account = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
    await account.addCookies([{ url: base, name: 'accessToken', value: 'screen-token' }])
    const ap = await account.newPage()
    await ap.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'user@example.invalid', balance: 123, emailVerified: true }))
    await ap.route('**/api/v1/account/suggest-subscription', route => json(route, { plan: 'FREE', checkProPlan: 'NONE' }))
    await ap.route('**/api/v1/account/orders', route => json(route, { orders: [] }))
    await ap.route('**/api/v1/account/documents', route => json(route, { documents: [] }))
    await ap.route('**/api/v1/account/operations**', route => json(route, { items: [], page: 0, totalPages: 0, totalElements: 0, from: '2026-12-01T00:00', to: '2026-12-21T00:00', totals: { operations: 0, chargedAmount: 0, refundedAmount: 0, netAmount: 0 } }))
    await ap.route('**/api/v1/account/billing-profile**', route => json(route, { configured: false }))
    await ap.route('**/api/v1/party/monitoring', route => json(route, { success: true, data: [] }))
    await ap.route('**/api/v1/party/corrections', route => json(route, { success: true, data: { items: [], journal: [] } }))
    for (const [name, path] of [
      ['account-companies', '/account'], ['account-reports', '/account?tab=reports'],
      ['account-billing', '/account?tab=billing'], ['account-profile', '/account?tab=profile'],
    ]) {
      await ap.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await wait(ap)
      await ap.waitForTimeout(150)
      await shot(ap, `${name}${suffix}`)
    }
    // Dialog screenshots
    await ap.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await ap.locator('.rp-report').waitFor()
    await wait(ap)
    await ap.getByRole('button', { name: 'Исправить данные' }).click()
    await ap.locator('dialog[open]').waitFor()
    await shot(ap, `dialog-correction${suffix}`)
    await ap.keyboard.press('Escape')
    await account.close()

    // Paywall + auth + order dialogs on guest/anonymous contexts
    const guest = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
    const gp = await guest.newPage()
    await gp.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await gp.locator('.rp-report').waitFor()
    await wait(gp)
    const mask = gp.locator('button.pr-mask').first()
    await mask.scrollIntoViewIfNeeded()
    await mask.click()
    await gp.locator('.paywall-dialog').waitFor()
    await shot(gp, `dialog-paywall${suffix}`)
    await gp.keyboard.press('Escape')
    await gp.goto(`${base}/pricing?inn=1643003031&company=${encodeURIComponent('АО «Тест»')}`, { waitUntil: 'domcontentloaded' })
    await wait(gp)
    await gp.getByRole('button', { name: 'За месяц' }).click()
    const tier = gp.locator('.tier').filter({ has: gp.locator('.tier__name', { hasText: /^PRO Start$/ }) })
    await tier.getByRole('button', { name: /Оформить на месяц/ }).click()
    await gp.locator('dialog[open]').waitFor()
    await shot(gp, `dialog-login${suffix}`)
    await gp.keyboard.press('Escape')
    await guest.close()

    const auth = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
    await auth.addCookies([{ url: base, name: 'accessToken', value: 'order-token' }])
    const op = await auth.newPage()
    await op.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'user@example.invalid', balance: 123, emailVerified: true }))
    await op.route('**/api/v1/plans/quote**', route => json(route, { sku: 'start', period: 'MONTHLY', checks: 100, total_price: 990 }))
    await op.route('**/api/v1/account/billing-profile**', route => json(route, { configured: true }))
    await op.goto(`${base}/pricing?inn=1643003031&company=${encodeURIComponent('АО «Тест»')}`, { waitUntil: 'domcontentloaded' })
    await wait(op)
    await op.getByRole('button', { name: 'За месяц' }).click()
    const tier2 = op.locator('.tier').filter({ has: op.locator('.tier__name', { hasText: /^PRO Start$/ }) })
    await tier2.getByRole('button', { name: /Оформить на месяц/ }).click()
    await op.locator('dialog[open]').waitFor()
    await op.locator('dialog[open]').getByRole('button', { name: 'Оформить заказ и выставить счёт' }).waitFor()
    await shot(op, `dialog-order${suffix}`)
    await auth.close()
  }
  await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2))
  console.log(`captured ${manifest.length} screens`)
} finally {
  await browser.close()
}
