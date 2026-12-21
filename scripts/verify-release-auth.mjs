#!/usr/bin/env node
/** 13.1 / 5.2 auth flow checks: unified modal, keyboard, signup code, reset, returns and expiry. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-auth'
await mkdir(out, { recursive: true })
const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 600) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 400))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const user = { id: 1, email: 'user@example.invalid', balance: 100, emailVerified: true }
const waitHydrated = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(80)
}
const browser = await chromium.launch()
try {
  await check('13.1-card-login-keyboard-return-track-confirm', async () => {
    let logins = 0
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/api/v1/auth/login', async route => {
      logins++
      const body = route.request().postDataJSON()
      assert.equal(body.email, 'user@example.invalid')
      await json(route, { userId: 1, email: body.email, accessToken: 'token-a', refreshToken: 'refresh-a' })
    })
    await page.route('**/api/v1/account/me', route => json(route, user))
    await page.route('**/api/v1/party/monitoring', route => json(route, { success: true, data: [] }))
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    await page.locator('[data-track-toggle]').focus()
    await page.keyboard.press('Enter')
    await page.locator('dialog[open] #login-email').waitFor()
    const dialog = page.locator('dialog[open]')
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'focus must enter dialog')
    await page.keyboard.type('bad')
    await page.locator('#login-password').focus()
    await page.keyboard.type('x')
    await page.locator('dialog[open] button[type=submit]').focus()
    await page.keyboard.press('Enter')
    await page.locator('#login-email-error').waitFor()
    assert.equal(logins, 0)
    await page.locator('#login-email').fill('user@example.invalid')
    await page.locator('#login-password').fill('Password123')
    await page.locator('dialog[open] button[aria-label="Показать пароль"]').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#login-password').getAttribute('type'), 'text')
    await page.locator('dialog[open] button[type=submit]').focus()
    await page.keyboard.press('Enter')
    await page.locator('dialog[open]').filter({ hasText: 'Отслеживать изменения?' }).waitFor()
    assert.equal(logins, 1)
    assert.equal(new URL(page.url()).pathname, '/party/1643003031')
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [])
    await ctx.close()
    return { logins, returnedToCard: true, confirmOpened: true }
  })

  await check('13.1-monitoring-login-returns-to-monitoring', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    await page.route('**/api/v1/auth/login', route => json(route, { userId: 1, email: 'user@example.invalid', accessToken: 'token-m', refreshToken: 'refresh-m' }))
    await page.route('**/api/v1/account/me', route => json(route, user))
    await page.route('**/api/v1/party/monitoring', route => json(route, { success: true, data: [{ id: 's1', inn: '1643003031', name: 'АО Тест', active: true }] }))
    await page.goto(`${base}/monitoring`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Войти' }).first().click()
    await page.locator('dialog[open] #login-email').fill('user@example.invalid')
    await page.locator('#login-password').fill('Password123')
    await page.locator('dialog[open] button[type=submit]').click()
    await page.getByText('АО Тест').waitFor()
    assert.equal(new URL(page.url()).pathname, '/monitoring')
    await ctx.close()
    return { returnedToMonitoring: true }
  })

  await check('13.1-pricing-login-preserves-plan-opens-order', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/api/v1/auth/login', route => json(route, { userId: 1, email: 'user@example.invalid', accessToken: 'token-p', refreshToken: 'refresh-p' }))
    await page.route('**/api/v1/account/me', route => json(route, user))
    await page.route('**/api/v1/plans/quote**', route => {
      const u = new URL(route.request().url())
      json(route, { sku: u.searchParams.get('sku'), period: u.searchParams.get('period'), checks: Number(u.searchParams.get('checks')), total_price: 990 })
    })
    await page.route('**/api/v1/account/billing-profile**', route => json(route, { configured: true, requisites: { orgName: 'ООО Тест', inn: '7707083893', kpp: '773601001', contact: 'Иван', phone: '+7 999 123-45-67', email: 'a@b.ru', address: 'Москва' } }))
    await page.goto(`${base}/pricing?inn=1643003031&company=${encodeURIComponent('АО «Тест»')}`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: 'За месяц' }).click()
    const startTier = page.locator('.tier').filter({ has: page.locator('.tier__name', { hasText: /^PRO Start$/ }) })
    await startTier.getByRole('button', { name: /Оформить на месяц/ }).click()
    await page.locator('dialog[open] #login-email').waitFor()
    await page.locator('#login-email').fill('user@example.invalid')
    await page.locator('#login-password').fill('Password123')
    await page.locator('dialog[open] button[type=submit]').click()
    await page.locator('dialog[open]').filter({ hasText: 'Подтверждение заказа' }).waitFor()
    const text = await page.locator('dialog[open]').innerText()
    assert.match(text, /PRO Start/)
    assert.match(text, /месяц/)
    assert.match(text, /Проверок в месяц/)
    assert.match(text, /АО «Тест»/)
    assert.match(text, /Ожидаемый результат/)
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.match(await page.locator('main').innerText(), /Проверок в месяц: 100/)
    assert.deepEqual(errors, [])
    await ctx.close()
    return { orderDialogOpened: true, selectionKept: true }
  })

  await check('13.1-signup-code-flow-keyboard', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    let resendCalls = 0
    await page.route('**/api/v1/auth/register', route => {
      const body = route.request().postDataJSON()
      assert.equal(body.name, 'Иван')
      assert.equal(body.email, 'new@example.invalid')
      json(route, { email: body.email, status: 'pending_email_verification' }, 201)
    })
    await page.route('**/api/v1/auth/resend-code', route => { resendCalls++; json(route, { status: 'ok' }) })
    await page.route('**/api/v1/auth/verify-email', route => {
      const body = route.request().postDataJSON()
      assert.equal(body.code, '123456')
      json(route, { userId: 2, email: body.email, accessToken: 'token-new', refreshToken: 'refresh-new' })
    })
    await page.route('**/api/v1/account/me', route => json(route, { ...user, id: 2, email: 'new@example.invalid' }))
    await page.goto(`${base}/signup?redirect=${encodeURIComponent('/companies')}`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.locator('dialog[open] #signup-name').waitFor()
    await page.locator('#signup-name').fill('Иван')
    await page.locator('#signup-email').fill('new@example.invalid')
    await page.locator('#signup-password').fill('Password123')
    await page.locator('dialog[open] button[type=submit]').focus()
    await page.keyboard.press('Enter')
    await page.locator('#verify-code').waitFor()
    await page.locator('#verify-code').fill('123')
    await page.locator('dialog[open] button[type=submit]').click()
    await page.getByText('Код — 6 цифр').or(page.locator('.modal-error')).first().waitFor()
    await page.getByRole('button', { name: 'Отправить код ещё раз' }).click()
    await page.waitForTimeout(150)
    assert.equal(resendCalls, 1)
    await page.locator('#verify-code').fill('123456')
    await page.locator('dialog[open] button[type=submit]').click()
    await page.waitForFunction(() => location.pathname === '/companies')
    assert.equal(new URL(page.url()).pathname, '/companies')
    await ctx.close()
    return { registered: true, resendCalls, redirected: '/companies' }
  })

  await check('13.1-reset-password-invalid-error-success', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    let mode = 'expired'
    await page.route('**/api/v1/auth/reset-password', route => {
      if (mode === 'expired') return json(route, { message: 'invalid token' }, 400)
      json(route, { status: 'ok' })
    })
    await page.goto(`${base}/reset-password`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByText('Ссылка недействительна или устарела').waitFor()
    await page.goto(`${base}/reset-password?token=expired-token`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.locator('#new-pw').fill('Password123')
    await page.locator('#repeat-pw').fill('Password123')
    await page.locator('button[type=submit]').click()
    await page.getByText('Ссылка недействительна или устарела').waitFor()
    await page.goto(`${base}/reset-password?token=valid-token`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.locator('#new-pw').fill('short')
    await page.locator('#repeat-pw').fill('short')
    await page.locator('button[type=submit]').click()
    await page.getByText(/минимум 8 символов/i).waitFor()
    await page.locator('#new-pw').fill('Password123')
    await page.locator('#repeat-pw').fill('Password124')
    await page.locator('button[type=submit]').click()
    await page.getByText('Пароли не совпадают').waitFor()
    await page.locator('button[aria-label="Показать пароль"]').first().focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#new-pw').getAttribute('type'), 'text')
    await page.locator('#repeat-pw').fill('Password123')
    mode = 'ok'
    await page.locator('button[type=submit]').click()
    await page.getByText('Пароль изменён!').waitFor()
    await ctx.close()
    return { invalidLink: true, validation: true, success: true }
  })

  await check('5.2-two-accounts-local-history-documents-isolation', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'token-a' }])
    const page = await ctx.newPage()
    const tokenOf = route => (route.request().headers()['authorization'] || '').replace(/^Bearer\s+/i, '')
    const meFor = token => token === 'token-b'
      ? { id: 2, email: 'b@example.invalid', balance: 0, emailVerified: true }
      : { id: 1, email: 'a@example.invalid', balance: 100, emailVerified: true }
    const config = { profileA: true }
    await page.route('**/api/v1/account/me', route => json(route, meFor(tokenOf(route))))
    await page.route('**/api/v1/account/notifications', route => json(route, { emailEnabled: true }))
    await page.route('**/api/v1/operator/me', route => json(route, { permissions: [] }))
    await page.route('**/api/v1/party/corrections**', route => json(route, { success: true, data: { items: [] } }))
    await page.route('**/api/v1/account/suggest-subscription', route => json(route, { plan: 'FREE', checkProPlan: 'NONE' }))
    await page.route('**/api/v1/account/orders', route => json(route, { orders: [], total: 0 }))
    await page.route('**/api/v1/account/operations**', route => {
      const isB = tokenOf(route) === 'token-b'
      json(route, {
        items: isB ? [] : [{ id: 1, mobile: { company: 'Компания А', date: '2026-12-19T10:00:00', amount: 15, status: 'SUCCESS' } }],
        page: 0, totalPages: isB ? 0 : 1, totalElements: isB ? 0 : 1,
        from: '2026-12-01T00:00', to: '2026-12-21T00:00',
        totals: { operations: isB ? 0 : 1, chargedAmount: isB ? 0 : 15, refundedAmount: 0, netAmount: isB ? 0 : 15 },
      })
    })
    await page.route('**/api/v1/account/documents**', route => {
      const isB = tokenOf(route) === 'token-b'
      json(route, { documents: isB ? [] : [{ documentId: 'doc-a', title: 'Счёт А', number: 'INV-A', createdAt: '2026-12-19T10:00:00', amount: 15, filename: 'a.csv' }], total: isB ? 0 : 1 })
    })
    await page.route('**/api/v1/account/billing-profile**', route => {
      const isB = tokenOf(route) === 'token-b'
      json(route, config.profileA && !isB ? { configured: true, requisites: { orgName: 'ООО Первая', inn: '7707083893', kpp: '773601001', contact: 'Иван', phone: '+7 999 123-45-67', email: 'a@b.ru', address: 'Москва' } } : { configured: false })
    })
    await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByText('Компания А').waitFor()
    await page.getByText('Счёт А').waitFor()
    await page.locator('#billing-orgName').waitFor()
    assert.equal(await page.locator('#billing-orgName').inputValue(), 'ООО Первая')
    await page.evaluate(() => localStorage.setItem('apihub:billing', '{"inn":"7707083893"}'))
    await page.goto(`${base}/account?tab=profile`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Выйти из аккаунта' }).click()
    await page.waitForFunction(() => location.pathname === '/')
    const cookies = await ctx.cookies()
    assert.ok(!cookies.some(c => c.name === 'accessToken' && c.value), 'accessToken must be cleared on logout')
    assert.equal(await page.evaluate(() => localStorage.getItem('apihub:billing')), null)
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'token-b' }])
    await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByText('Операций пока нет').or(page.getByText('За выбранный период операций нет')).first().waitFor()
    const bodyB = await page.locator('main').innerText()
    assert.doesNotMatch(bodyB, /Компания А|Счёт А|ООО Первая|7707083893/)
    assert.match(bodyB, /Документов пока нет/)
    assert.equal(await page.locator('#billing-orgName').inputValue(), '')
    await ctx.close()
    return { clearedCookies: true, clearedLegacyKey: true, secondAccountSeesNoFirstData: true }
  })

  await check('5.2-expired-session-login-returns-to-account', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'expired-token' }])
    const page = await ctx.newPage()
    let meCalls = 0
    await page.route('**/api/v1/account/me', route => {
      meCalls++
      const auth = route.request().headers()['authorization'] || ''
      if (auth.includes('expired-token')) return json(route, { message: 'expired' }, 401)
      return json(route, user)
    })
    await page.route('**/api/v1/auth/login', route => json(route, { userId: 1, email: 'user@example.invalid', accessToken: 'fresh-token', refreshToken: 'refresh' }))
    await page.route('**/api/v1/account/suggest-subscription', route => json(route, { plan: 'FREE', checkProPlan: 'NONE' }))
    await page.route('**/api/v1/account/orders', route => json(route, { orders: [] }))
    await page.route('**/api/v1/account/documents', route => json(route, { documents: [] }))
    await page.route('**/api/v1/account/operations**', route => json(route, { items: [], page: 0, totalPages: 0, totalElements: 0, from: '2026-12-01T00:00', to: '2026-12-21T00:00', totals: { operations: 0, chargedAmount: 0, refundedAmount: 0, netAmount: 0 } }))
    await page.route('**/api/v1/account/billing-profile', route => json(route, { configured: false }))
    await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
    await page.locator('dialog[open] #login-email').waitFor({ timeout: 8000 })
    assert.equal(new URL(page.url()).pathname, '/login')
    await page.locator('#login-email').fill('user@example.invalid')
    await page.locator('#login-password').fill('Password123')
    await page.locator('dialog[open] button[type=submit]').click()
    await page.waitForFunction(() => location.pathname === '/account')
    assert.match(await page.locator('main').innerText(), /Тариф и оплата/)
    assert.ok(meCalls >= 2)
    await ctx.close()
    return { returnedToAccount: true, meCalls }
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
