#!/usr/bin/env node
/**
 * RC1 web acceptance checks for account, billing profile, operations/documents,
 * pricing order confirmation, auth return flow and data correction UI.
 * Uses Playwright route fixtures; no real money or emails are sent.
 */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-account'
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out, { recursive: true })

const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 600) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 300))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}

async function runAxe(page, label) {
  await page.addScriptTag({ path: axePath })
  const issues = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
    return { violations: r.violations, incomplete: r.incomplete.map(i => i.id) }
  })
  await writeFile(`${out}/${label}-axe.json`, JSON.stringify(issues, null, 2))
  const serious = issues.violations.filter(v => ['serious', 'critical'].includes(v.impact))
  assert.deepEqual(serious.map(v => ({ id: v.id, nodes: v.nodes.length })), [], `${label}: axe serious/critical`)
  return { violations: issues.violations.length, incomplete: issues.incomplete }
}

const userA = { id: 1, email: 'a@example.invalid', balance: 123, emailVerified: true, createdAt: '2026-12-01T10:00:00' }
const userB = { id: 2, email: 'b@example.invalid', balance: 456, emailVerified: true, createdAt: '2026-12-02T10:00:00' }
const admin = { id: 9, email: 'rc-admin@local.test', balance: 0, emailVerified: true, admin: true }

const requisitesA = {
  orgName: 'ООО «Первая»', inn: '7707083893', kpp: '773601001', contact: 'Иван Иванов',
  phone: '+7 999 123-45-67', email: 'a@example.invalid', address: 'Москва, ул. Тестовая, 1',
}
const operationsBody = (page = 0, size = 50) => {
  const items = [
    { id: 1, mobile: { company: 'ООО «Первая»', date: '2026-12-19T10:15:00', amount: 15, status: 'SUCCESS' } },
    { id: 2, mobile: { company: 'ООО «Вторая»', date: '2026-12-18T09:00:00', amount: 15, status: 'FAILED' } },
  ]
  return {
    items, page, totalPages: 7, totalElements: 310, from: '2026-12-01T00:00', to: '2026-12-21T00:00',
    totals: { operations: 310, chargedAmount: 1500, refundedAmount: 30, netAmount: 1470 },
  }
}

async function withPage(browser, opts, handler, fn) {
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, hasTouch: !!opts.touch })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  if (opts.cookie) await context.addCookies([{ url: base, name: 'accessToken', value: opts.cookie }])
  await page.route('**/api/**', async route => {
    try {
      const handled = await handler(route, page)
      if (!handled) await route.continue()
    } catch (e) {
      await route.fulfill({ status: 500, json: { success: false, error: { message: String(e) } } }).catch(() => {})
    }
  })
  try {
    return await fn({ context, page, errors })
  } finally {
    await context.close()
  }
}

const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

async function accountHandler(route, state) {
  const url = new URL(route.request().url())
  const path = url.pathname
  if (path === '/api/v1/account/notifications') { await json(route, { emailEnabled: true }); return true }
  if (path === '/api/v1/account/reports') { await json(route, { items: [], totalPages: 0 }); return true }
  if (path === '/api/v1/party/lists') { await json(route, { success: true, data: [] }); return true }
  if (path === '/api/v1/account/me') { await json(route, state.user); return true }
  if (path === '/api/v1/account/suggest-subscription') {
    if (state.planStatus) { await json(route, { message: 'denied' }, state.planStatus); return true }
    await json(route, { plan: 'FREE', checkProPlan: 'PRO_START', checkProLimit: 100, checkProUsed: 3, checkProRemaining: 97, validUntil: '2026-12-31T00:00:00' })
    return true
  }
  if (path === '/api/v1/account/orders') { await json(route, { orders: state.orders || [], total: (state.orders || []).length }); return true }
  if (path === '/api/v1/account/documents') { await json(route, { documents: state.documents || [], total: (state.documents || []).length }); return true }
  if (path.startsWith('/api/v1/account/documents/') && path.endsWith('/download')) {
    await route.fulfill({ status: 200, contentType: 'text/csv; charset=UTF-8', body: 'doc,csv\n1,ok\n' })
    return true
  }
  if (path === '/api/v1/account/operations') {
    if (state.opsStatus) { await json(route, { message: 'error' }, state.opsStatus); return true }
    state.opRequests.push(url.search)
    const p = Number(url.searchParams.get('page') || 0)
    await json(route, operationsBody(p, Number(url.searchParams.get('size') || 50)))
    return true
  }
  if (path === '/api/v1/account/operations/export') {
    state.exportRequests.push(url.search)
    await route.fulfill({ status: 200, contentType: 'text/csv; charset=UTF-8', body: '№;Дата;Компания\r\n1;19.12.2026;ООО Первая\r\n' })
    return true
  }
  if (path === '/api/v1/account/billing-profile') {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      state.putCalls.push(body)
      await json(route, { success: true, requisites: body })
      return true
    }
    if (state.profileStatus) { await json(route, { message: 'error' }, state.profileStatus); return true }
    if (state.profileConfigured) await json(route, { configured: true, requisites: state.requisites || requisitesA })
    else await json(route, { configured: false })
    return true
  }
  if (path === '/api/v1/party/monitoring') {
    if (state.monStatus) { await json(route, { message: 'error' }, state.monStatus); return true }
    await json(route, { success: true, data: state.subs || [] })
    return true
  }
  if (path === '/api/v1/party/corrections' && route.request().method() === 'GET') {
    await json(route, { success: true, data: { items: state.corrections || [], journal: [] } })
    return true
  }
  if (path === '/api/v1/party/corrections' && route.request().method() === 'POST') {
    state.correctionPosts.push({ body: route.request().postDataJSON(), idem: route.request().headers()['x-idempotency-key'] })
    const body = route.request().postDataJSON()
    await json(route, { success: true, data: { id: 'corr-1', status: 'RECEIVED', ...body } }, 201)
    return true
  }
  if (path === '/api/v1/admin/partycheck/corrections' && route.request().method() === 'GET') {
    await json(route, { success: true, data: { items: state.adminItems || [], journal: [] } })
    return true
  }
  if (path.startsWith('/api/v1/admin/partycheck/corrections/')) {
    const method = route.request().method()
    state.adminRequests.push({ path, method, body: route.request().postDataJSON?.() || null })
    if (method === 'GET') {
      const id = decodeURIComponent(path.split('/').pop())
      const item = (state.adminItems || []).find(x => x.id === id)
      await json(route, { success: true, data: { correction: item, journal: [{ id: 1, correctionId: id, action: 'SUBMITTED', createdAt: '2026-12-20T10:00:00Z' }] } })
      return true
    }
    await json(route, { success: true, data: state.adminItems?.[0] || { id: 'corr-1', status: 'ACCEPTED' } })
    return true
  }
  return false
}

const browser = await chromium.launch()
try {
  await check('account-13.5-profile-validation-isolation', async () => {
    const state = {
      user: userA, profileConfigured: true, requisites: requisitesA, putCalls: [], opRequests: [],
      exportRequests: [], orders: [], documents: [], corrections: [], correctionPosts: [],
    }
    return withPage(browser, { cookie: 'token-a' }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page, errors }) => {
      await page.addInitScript(() => localStorage.setItem('apihub:billing', JSON.stringify({ inn: '9999999999' })))
      await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
      await page.locator('#billing-orgName').waitFor()
      assert.equal(await page.evaluate(() => localStorage.getItem('apihub:billing')), null, 'legacy apihub:billing must be removed')
      assert.equal(await page.locator('#billing-orgName').inputValue(), requisitesA.orgName)
      assert.equal(await page.locator('#billing-inn').inputValue(), requisitesA.inn)

      await page.locator('#billing-inn').fill('abc')
      await page.getByRole('button', { name: 'Сохранить реквизиты' }).click()
      await page.getByText('Проверьте ИНН').waitFor()
      assert.equal(state.putCalls.length, 0, 'invalid INN must not be sent')
      assert.equal(await page.locator('#billing-inn').getAttribute('aria-invalid'), 'true')

      await page.locator('#billing-inn').fill(requisitesA.inn)
      await page.getByRole('button', { name: 'Сохранить реквизиты' }).click()
      await page.getByText('Реквизиты сохранены').waitFor()
      assert.equal(state.putCalls.length, 1)
      assert.equal(state.putCalls[0].inn, requisitesA.inn)
      assert.equal(state.putCalls[0].legacyStorageKey, undefined)

      state.user = userB
      state.profileConfigured = false
      state.requisites = null
      await page.context().addCookies([{ url: base, name: 'accessToken', value: 'token-b' }])
      await page.evaluate(() => localStorage.setItem('apihub:billing', JSON.stringify({ inn: '1111111111' })))
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.locator('#billing-orgName').waitFor()
      await page.waitForFunction(() => document.querySelector('#billing-orgName')?.value === '')
      assert.equal(await page.locator('#billing-orgName').inputValue(), '', 'second account must not receive first account requisites')
      assert.equal(await page.evaluate(() => localStorage.getItem('apihub:billing')), null)
      assert.deepEqual(errors.filter(e => !/403|Failed to load resource/.test(e)), [])
      return { putCalls: state.putCalls.length, legacyRemoved: true }
    })
  })

  await check('account-13.7-operations-mobile-csv', async () => {
    const state = { user: userA, profileConfigured: true, opRequests: [], exportRequests: [], documents: [{ documentId: 'doc-1', title: 'Счёт', number: 'INV-1', createdAt: '2026-12-20T10:00:00', amount: 990, filename: 'invoice-1.csv' }], orders: [], corrections: [], correctionPosts: [] }
    return withPage(browser, { cookie: 'token-a', viewport: { width: 390, height: 844 }, touch: true }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page }) => {
      await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
      await page.locator('.operation').first().waitFor()
      const metrics = await page.evaluate(() => {
        const op = document.querySelector('.operation')
        const rects = [...op.children].map(el => {
          const r = el.getBoundingClientRect()
          return { text: el.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }
        })
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          rects,
          text: op.textContent.replace(/\s+/g, ' ').trim(),
        }
      })
      assert.ok(metrics.scrollWidth <= 391, `mobile overflow ${metrics.scrollWidth}`)
      assert.equal(metrics.rects.length, 4)
      for (const r of metrics.rects) {
        assert.ok(r.w > 0 && r.h > 0 && r.left >= 0 && r.right <= 390.5, `mobile operation field clipped: ${JSON.stringify(r)}`)
      }
      const all = metrics.rects.map(r => r.text).join(' ')
      assert.match(all, /ООО «Первая»/)
      assert.match(all, /15/)
      assert.match(all, /19\.12\.2026/)
      assert.match(all, /Успешно/)
      const totalsText = await page.locator('[data-totals]').innerText()
      assert.match(totalsText, /Операций: 310/)
      assert.match(totalsText, /Начислено/)
      assert.match(totalsText, /Возвращено/)
      assert.match(totalsText, /Итого к оплате/)

      await page.getByRole('button', { name: 'Далее' }).click()
      await page.waitForFunction(() => location.search.includes('page=2'))
      await page.waitForTimeout(100)
      assert.ok(state.opRequests.some(q => q.includes('page=1')), 'pagination must request second page')

      await page.locator('input[type=date]').first().fill('2026-12-01')
      await page.locator('input[type=date]').nth(1).fill('2026-12-20')
      await page.locator('select').filter({ hasText: 'Все' }).selectOption('FAILED')
      await page.getByRole('button', { name: 'Применить' }).click()
      await page.waitForFunction(() => location.search.includes('from=2026-12-01') && location.search.includes('status=FAILED'))
      await page.waitForTimeout(100)
      assert.ok(state.opRequests.some(q => q.includes('from=2026-12-01') && q.includes('to=2026-12-20') && q.includes('status=FAILED') && q.includes('page=0')))

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Скачать CSV за период' }).click(),
      ])
      assert.equal(download.suggestedFilename(), 'operations.csv')
      assert.ok(state.exportRequests.some(q => q.includes('from=2026-12-01') && q.includes('status=FAILED')))
      const [docDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: /Скачать Счёт INV-1/ }).click(),
      ])
      assert.equal(docDownload.suggestedFilename(), 'invoice-1.csv')
      await page.screenshot({ path: `${out}/account-billing-390.png`, fullPage: true })
      return { rects: metrics.rects.length, firstPageRequests: state.opRequests.length, exportRequests: state.exportRequests.length }
    })
  })

  await check('account-13.8-403-keeps-session-and-axe', async () => {
    const state = { user: userA, profileConfigured: true, opsStatus: 403, planStatus: 403, opRequests: [], exportRequests: [], documents: [], orders: [], corrections: [], correctionPosts: [], subs: [{ id: 's1', inn: '1643003031', name: 'АО Тест', active: true, last_event_at: '2026-12-19T10:00:00Z' }] }
    return withPage(browser, { cookie: 'token-a' }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page }) => {
      await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
      await page.getByText('Нет доступа к операциям.').waitFor()
      assert.equal(new URL(page.url()).pathname, '/account', '403 must not log out user')
      assert.match(await page.locator('main').innerText(), /Баланс: 123/)
      assert.match(await page.locator('main').innerText(), /Тариф недоступен/)
      assert.equal(await page.locator('.hd__link--account').count(), 1)
      await page.goto(`${base}/account?tab=companies`, { waitUntil: 'domcontentloaded' })
      await page.getByText('АО Тест').waitFor()
      const axe = await runAxe(page, 'account-companies-1440')
      assert.match(await page.locator('main').innerText(), /Открыть карточку/)
      assert.ok(!/API-ключ|Компания по email|apiKey/i.test(await page.locator('body').innerText()))
      return axe
    })
  })

  await check('account-5.4-sections-mobile', async () => {
    const state = { user: userA, profileConfigured: true, requisites: requisitesA, opRequests: [], exportRequests: [], documents: [], orders: [{ orderId: 'o1', invoiceNumber: 'INV-1', sku: 'start', period: 'MONTHLY', checks: 100, totalAmount: 990, status: 'INVOICE_ISSUED', createdAt: '2026-12-20T10:00:00', expiresAt: '2026-12-20T11:00:00' }], corrections: [{ id: 'c1', field: 'address', status: 'APPLIED', basis: 'Выписка', correctedValue: 'Новый адрес', response: 'Исправлено', createdAt: '2026-12-20T10:00:00' }], correctionPosts: [] }
    return withPage(browser, { cookie: 'token-a', viewport: { width: 390, height: 844 }, touch: true }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page }) => {
      for (const tab of ['companies', 'reports', 'billing', 'profile']) {
        await page.goto(`${base}/account?tab=${tab}`, { waitUntil: 'domcontentloaded' })
        await page.locator('main select').first().waitFor()
        const info = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          selectLabel: document.querySelector('main select')?.value,
          h2: document.querySelector('main section h2')?.textContent?.trim(),
        }))
        assert.equal(info.overflow, false, `${tab}: horizontal overflow`)
        assert.ok(info.h2, `${tab}: section heading missing`)
        assert.match(await page.locator('main').innerText(), /Мои компании|Отчёты|Тариф и оплата|Профиль и безопасность/)
        if (tab === 'profile') {
          await page.getByText('Обращения «Исправить данные»').waitFor()
          await page.getByText('Обращений пока нет.').or(page.getByText('c1')).waitFor().catch(() => {})
        }
      }
      await page.goto(`${base}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
      await page.getByText('INV-1').waitFor()
      await page.getByText('Счёт и документы').count()
      return { checks: 4 }
    })
  })

  await check('auth-5.2-track-returns-to-company-and-opens-confirm', async () => {
    let loginCalls = 0
    return withPage(browser, {}, async (route, page) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/v1/auth/login') {
        loginCalls++
        const body = route.request().postDataJSON()
        assert.equal(body.email, 'user@example.invalid')
        await json(route, { userId: 1, email: body.email, accessToken: 'token-login', refreshToken: 'refresh-login' })
        return true
      }
      if (url.pathname === '/api/v1/account/me') { await json(route, { ...userA, email: 'user@example.invalid' }); return true }
      if (url.pathname === '/api/v1/party/monitoring') { await json(route, { success: true, data: [] }); return true }
      return false
    }, async ({ page }) => {
      await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
      await page.locator('.rp-report').waitFor()
      await page.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false)
      await page.locator('[data-track-toggle]').click()
      await page.locator('dialog[open] #login-email').waitFor()
      await page.locator('#login-email').fill('bad-email')
      await page.locator('#login-password').fill('x')
      await page.locator('dialog[open] button[type=submit]').click()
      await page.locator('#login-email-error').waitFor()
      assert.equal(loginCalls, 0, 'invalid email must not call login')
      await page.locator('#login-email').fill('user@example.invalid')
      await page.locator('#login-password').fill('Password123')
      const typeBefore = await page.locator('#login-password').getAttribute('type')
      await page.locator('dialog[open] button[aria-label="Показать пароль"]').click()
      const typeAfter = await page.locator('#login-password').getAttribute('type')
      assert.equal(typeBefore, 'password')
      assert.equal(typeAfter, 'text')
      await page.locator('dialog[open] button[type=submit]').click()
      await page.waitForFunction(() => location.pathname === '/party/1643003031')
      await page.locator('dialog[open]').filter({ hasText: 'Отслеживать изменения?' }).waitFor()
      assert.equal(new URL(page.url()).pathname, '/party/1643003031')
      assert.equal(loginCalls, 1)
      assert.match(await page.locator('body').innerText(), /1643003031/)
      await page.keyboard.press('Escape')
      await page.locator('dialog[open]').waitFor({ state: 'hidden' })
      return { loginCalls, returnedToCompany: true }
    })
  })

  await check('pricing-12.6-order-confirm-idempotency-cancel', async () => {
    const state = {
      quoteRequests: [], orderRequests: [], profileConfigured: true, idempotencyKeys: [],
      user: userA, opRequests: [], exportRequests: [], orders: [], documents: [], corrections: [], correctionPosts: [],
    }
    let failFirstOrder = true
    let orderReads = 0
    return withPage(browser, { cookie: 'token-a' }, async (route, page) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/v1/plans/quote') {
        state.quoteRequests.push(url.search)
        const checks = Number(url.searchParams.get('checks') || 0)
        await json(route, { sku: url.searchParams.get('sku'), period: url.searchParams.get('period'), checks, total_price: checks === 100 ? 990 : 15 * checks, currency: 'RUB' })
        return true
      }
      if (url.pathname === '/api/v1/account/orders/order-1') {
        assert.equal(route.request().method(), 'GET')
        orderReads++
        await json(route, { orderId: 'order-1', invoiceNumber: 'INV-20261220-ABC', status: 'PAID', totalAmount: 990 })
        return true
      }
      if (url.pathname === '/api/v1/account/orders' && route.request().method() === 'POST') {
        const body = route.request().postDataJSON()
        state.orderRequests.push(body)
        state.idempotencyKeys.push(body.idempotencyKey)
        if (failFirstOrder) { failFirstOrder = false; await json(route, { success: false, error: { message: 'temporary' } }, 503); return true }
        await json(route, {
          orderId: 'order-1', sku: body.sku, period: body.period, checks: body.checks, totalAmount: 990,
          status: 'INVOICE_ISSUED', invoiceNumber: 'INV-20261220-ABC', expiresAt: '2026-12-20T12:00:00',
          documents: [{ documentId: 'doc-inv', type: 'INVOICE', number: 'INV-1', title: 'Счёт', amount: 990, filename: 'invoice-order-1.csv' }],
        })
        return true
      }
      if (url.pathname === '/api/v1/account/documents/doc-inv/download') {
        await route.fulfill({ status: 200, contentType: 'text/csv; charset=UTF-8', body: 'invoice,csv\n' })
        return true
      }
      return accountHandler(route, state)
    }, async ({ page }) => {
      await page.goto(`${base}/pricing?inn=1643003031&company=${encodeURIComponent('АО «Тест»')}`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'За месяц' }).click()
      const startTier = page.locator('.tier').filter({ has: page.locator('.tier__name', { hasText: /^PRO Start$/ }) })
      await startTier.getByRole('button', { name: /Оформить на месяц/ }).click()
      await page.locator('dialog[open]').waitFor()
      await page.locator('dialog[open]').getByRole('button', { name: 'Оформить заказ и выставить счёт' }).waitFor()
      const dialogText = await page.locator('dialog[open]').innerText()
      assert.match(dialogText, /PRO Start/)
      assert.match(dialogText, /месяц/)
      assert.match(dialogText, /Проверок в месяц/)
      assert.match(dialogText, /АО «Тест»/)
      assert.match(dialogText, /Ожидаемый результат/)
      assert.match(dialogText, /990/)
      assert.ok(state.quoteRequests.some(q => q.includes('sku=start') && q.includes('period=MONTHLY') && q.includes('checks=100')))
      await page.locator('dialog[open]').getByRole('button', { name: 'Отмена' }).click()
      await page.locator('dialog[open]').waitFor({ state: 'hidden' })
      const banner = await page.locator('main').innerText()
      assert.match(banner, /PRO Start/)
      assert.match(banner, /Проверок в месяц: 100/)
      await page.getByRole('button', { name: 'Открыть заказ' }).click()
      await page.locator('dialog[open]').waitFor()
      await page.locator('dialog[open]').getByRole('button', { name: 'Оформить заказ и выставить счёт' }).waitFor()
      await page.locator('dialog[open]').getByRole('button', { name: /Оформить заказ/ }).click()
      await page.locator('dialog[open]').getByRole('alert').waitFor()
      await page.locator('dialog[open]').getByRole('button', { name: /Повторить оформление/ }).click()
      await page.getByText('Заказ оформлен').waitFor()
      assert.equal(state.orderRequests.length, 2)
      assert.equal(state.idempotencyKeys[0], state.idempotencyKeys[1], 'retry must keep idempotency key')
      assert.equal(state.orderRequests[0].sku, 'start')
      assert.equal(state.orderRequests[0].period, 'MONTHLY')
      assert.equal(state.orderRequests[0].checks, 100)
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('dialog[open]').getByRole('button', { name: 'Скачать счёт CSV' }).click(),
      ])
      assert.equal(download.suggestedFilename(), 'invoice-order-1.csv')
      await page.reload()
      await page.locator('dialog[open]').getByText(/Статус заказа: Оплачен/).waitFor()
      assert.equal(orderReads, 1)
      assert.equal(state.orderRequests.length, 2)
      assert.equal(await page.getByText('Скачать счёт CSV').count(), 0)
      await page.locator('dialog[open]').getByRole('button', { name: 'Закрыть' }).first().click()
      return { quoteRequests: state.quoteRequests.length, orderRequests: state.orderRequests.length, sameKey: state.idempotencyKeys[0] === state.idempotencyKeys[1] }
    })
  })

  await check('corrections-8.3-user-form-validation-and-list', async () => {
    const state = { user: userA, profileConfigured: true, opRequests: [], exportRequests: [], orders: [], documents: [], corrections: [{ id: 'old-1', field: 'okved', status: 'APPLIED', basis: 'Выписка', correctedValue: '62.01', response: 'Исправлено оператором', createdAt: '2026-12-19T10:00:00Z' }], correctionPosts: [] }
    return withPage(browser, { cookie: 'token-a' }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page }) => {
      await page.goto(`${base}/account?tab=profile`, { waitUntil: 'domcontentloaded' })
      await page.getByText('Исправлено оператором').waitFor()
      await page.getByRole('button', { name: 'Новое обращение' }).click()
      const form = page.locator('#corrections form')
      await form.waitFor()
      await form.locator('#correction-inn').fill('abc')
      await form.locator('#correction-basis').fill('Выписка из ЕГРЮЛ')
      await form.getByRole('button', { name: 'Отправить обращение' }).click()
      await form.getByText('ИНН должен быть корректным').waitFor()
      assert.equal(state.correctionPosts.length, 0, 'invalid form must not POST')
      await form.locator('#correction-inn').fill('7707083893')
      await form.locator('#correction-field').selectOption('address')
      await form.locator('#correction-value').fill('Москва, новая улица, 2')
      await form.getByRole('button', { name: 'Отправить обращение' }).click()
      await page.getByText(/Обращение № corr-1 принято/).waitFor()
      assert.equal(state.correctionPosts.length, 1)
      assert.ok(state.correctionPosts[0].idem, 'X-Idempotency-Key must be sent')
      assert.equal(state.correctionPosts[0].body.inn, '7707083893')
      assert.equal(state.correctionPosts[0].body.field, 'address')
      assert.equal(state.correctionPosts[0].body.basis, 'Выписка из ЕГРЮЛ')
      return { posts: state.correctionPosts.length, listVisible: true }
    })
  })

  await check('corrections-8.3-admin-actions', async () => {
    const item = { id: 'corr-1', inn: '7707083893', field: 'address', correctedValue: 'Москва', basis: 'Выписка', status: 'RECEIVED', createdAt: '2026-12-20T10:00:00Z' }
    const state = { user: admin, adminItems: [item], adminRequests: [], opRequests: [], exportRequests: [], orders: [], documents: [], corrections: [], correctionPosts: [] }
    return withPage(browser, { cookie: 'token-admin' }, async (route, page) => {
      if (page.url().includes('/api/')) return false
      return accountHandler(route, state)
    }, async ({ page }) => {
      await page.goto(`${base}/account?tab=profile`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('link', { name: 'Администрирование обращений' }).click()
      await page.waitForFunction(() => location.pathname === '/admin/corrections')
      await page.getByRole('button', { name: /№ corr-1/ }).waitFor()
      await page.getByRole('button', { name: /№ corr-1/ }).click()
      await page.getByText('Поле: Адрес').waitFor()
      await page.getByRole('button', { name: 'Принять' }).click()
      await page.getByText('Подтвердите проверку основания').waitFor()
      assert.equal(state.adminRequests.filter(r => r.path.endsWith('/accept')).length, 0)
      await page.getByLabel('Основание проверено').check()
      await page.getByRole('button', { name: 'Принять' }).click()
      await page.getByText('Действие выполнено.').waitFor()
      await page.locator('textarea').fill('Информация проверена и обновлена')
      await page.getByRole('button', { name: 'Отправить ответ' }).click()
      await page.waitForTimeout(150)
      await page.getByRole('button', { name: 'Применить' }).click()
      await page.waitForTimeout(100)
      await page.getByLabel('Причина ограничения').fill('Дубликат записи')
      await page.getByRole('button', { name: 'Ограничить' }).click()
      await page.waitForTimeout(150)
      await page.getByLabel('Причина удаления').fill('Устаревшая запись')
      await page.getByRole('button', { name: 'Удалить' }).click()
      await page.waitForTimeout(100)
      await page.getByRole('button', { name: 'Отклонить' }).click()
      await page.waitForTimeout(150)
      const actions = state.adminRequests.filter(r => r.method === 'POST').map(r => r.path.split('/').pop())
      for (const action of ['accept', 'respond', 'apply', 'restrict', 'delete', 'reject']) {
        assert.ok(actions.includes(action), `missing admin action ${action}`)
      }
      const accept = state.adminRequests.find(r => r.method === 'POST' && r.path.endsWith('/accept'))
      assert.equal(accept.body.basisVerified, true)
      return { actions }
    })
  })
} finally {
  await browser.close()
}

console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
