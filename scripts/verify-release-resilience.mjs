#!/usr/bin/env node
/** 12.9 resilience checks: race/stale responses, network failure/retry, blocked storage,
 * copy/download errors, duplicate submit protection, aborted card request. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-resilience'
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
const selItem = name => ({ inn: '1643003031', ogrn: '1001601570080', type: 'LEGAL', name, is_msp: false, status: 'ACTIVE', region_name: 'Татарстан', registration_date: '2000-04-04' })
const selectionBody = name => ({ success: true, data: { available: true, total: 1, counts: { all: 1, legal: 1, individual: 0 }, limit: 20, offset: 0, page: 1, items: [selItem(name)], applied_filters: { type: 'LEGAL', sort: 'name' }, unavailable_filters: [] } })
const waitHydrated = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(80)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await chromium.launch()
try {
  await check('12.9-companies-stale-response-and-network-retry', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    let failNext = false
    await page.route('**/api/v1/party/selection**', async route => {
      const u = new URL(route.request().url())
      const q = u.searchParams.get('q') || ''
      if (failNext) { failNext = false; return route.abort('failed') }
      if (q === 'slow') { await sleep(500); return json(route, selectionBody('Устаревший ответ')) }
      if (q === 'fast') return json(route, selectionBody('Новый ответ'))
      return json(route, selectionBody(`Ответ ${q || 'все'}`))
    })
    await page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
    await page.locator('.cs-list__item').first().waitFor()
    await waitHydrated(page)
    await page.locator('#cs-search-input').fill('slow')
    await page.locator('.cs-search__submit').click()
    await sleep(60)
    await page.locator('#cs-search-input').fill('fast')
    await page.locator('.cs-search__submit').click()
    await page.getByText('Новый ответ').waitFor()
    await sleep(700)
    const listText = await page.locator('.cs-list').innerText()
    assert.match(listText, /Новый ответ/)
    assert.doesNotMatch(listText, /Устаревший ответ/)
    // Network failure then retry
    await page.locator('#cs-search-input').fill('retry')
    failNext = true
    await page.locator('.cs-search__submit').click()
    await page.getByText(/Не удалось загрузить подбор|Не удалось получить список/).first().waitFor()
    await page.getByRole('button', { name: /Повторить/ }).click()
    await page.getByText('Ответ retry').waitFor()
    await ctx.close()
    return { staleIgnored: true, networkRetry: true }
  })

  await check('12.9-home-search-error-retry-and-stale-suggestions', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    let failSearch = false
    await page.route('**/api/v1/party/search**', async route => {
      const u = new URL(route.request().url())
      const q = u.searchParams.get('q') || ''
      if (failSearch) { failSearch = false; return route.abort('failed') }
      if (u.searchParams.get('autocomplete') === 'true') {
        if (q === 'А') { await sleep(400); return json(route, { success: true, data: { items: [{ ...selItem('АО Старое'), inn: '1111111111', name: 'Старое' }], total: 1, degraded: false } }) }
        if (q === 'Ар') return json(route, { success: true, data: { items: [{ ...selItem('АО Новое'), inn: '2222222222', name: 'Новое' }], total: 1, degraded: false } })
        return json(route, { success: true, data: { items: [], total: 0, degraded: false } })
      }
      if (q === '1643003031') return json(route, { success: true, data: { items: [selItem('АО Тест')], total: 1, degraded: false } })
      return json(route, { success: true, data: { items: [], total: 0, degraded: false } })
    })
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.locator('#ls-query').fill('А')
    await sleep(80)
    await page.locator('#ls-query').fill('Ар')
    await page.getByText('Новое', { exact: true }).waitFor()
    await sleep(500)
    const suggestText = await page.locator('#ls-suggestions').innerText()
    assert.match(suggestText, /Новое/)
    assert.doesNotMatch(suggestText, /Старое/)
    await page.keyboard.press('Escape')
    await page.locator('#ls-query').fill('1643003031')
    failSearch = true
    await page.locator('#ls-query').press('Enter')
    await page.getByRole('button', { name: /Повторить|Попробовать/ }).or(page.getByText(/Не удалось связаться|Сервис временно недоступен/)).first().waitFor()
    const retry = page.getByRole('button', { name: /Повторить/ }).first()
    if (await retry.count()) await retry.click()
    else { await page.locator('#ls-query').press('Enter') }
    await page.waitForFunction(() => location.pathname === '/party/1643003031', null, { timeout: 8000 })
    await ctx.close()
    return { staleSuggestionIgnored: true, searchRetry: true }
  })

  await check('12.9-card-copy-error-and-download-error', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const page = await ctx.newPage()
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('clipboard blocked'))
    })
    await page.getByRole('button', { name: 'Скопировать реквизиты' }).click()
    await page.getByText(/Не удалось скопировать/).waitFor()
    await page.route('**/api/v1/party/*/export**', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
    await page.goto(`${base}/party/1643003031?tab=documents`, { waitUntil: 'domcontentloaded' })
    await page.locator('#panel-documents').waitFor()
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Скачать отчёт ApiHub в формате CSV' }).click()
    await page.getByText(/Не удалось сформировать файл \(ошибка 500\)/).waitFor()
    await ctx.close()
    return { copyError: true, downloadError: true }
  })

  await check('12.9-storage-blocked-app-loads', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(() => {
      const blocked = { get() { throw new Error('storage disabled') }, configurable: true }
      try { Object.defineProperty(window, 'localStorage', blocked) } catch { /* ignore */ }
      try { Object.defineProperty(window, 'sessionStorage', blocked) } catch { /* ignore */ }
    })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    assert.match(await page.locator('main').innerText(), /Проверка контрагентов/)
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Скопировать реквизиты' }).click()
    await page.locator('[role=status]').filter({ hasText: /Реквизиты скопированы|Не удалось скопировать/ }).first().waitFor()
    assert.deepEqual(errors, [])
    await ctx.close()
    return { loadedWithStorageBlocked: true, pageErrors: 0 }
  })

  await check('12.9-cookies-blocked-auth-modal-safe', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(() => {
      try {
        Object.defineProperty(Document.prototype, 'cookie', {
          configurable: true,
          get() { return '' },
          set() { throw new Error('cookies disabled') },
        })
      } catch { /* ignore */ }
    })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.locator('.hd__burger').click()
    await page.locator('.hd-drawer').getByRole('button', { name: 'Войти' }).click()
    await page.locator('dialog[open] #login-email').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [])
    await ctx.close()
    return { modalOpenedWithCookiesBlocked: true }
  })

  await check('12.9-duplicate-submit-single-request', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    let loginCalls = 0
    await page.route('**/api/v1/auth/login', async route => {
      loginCalls++
      await sleep(250)
      json(route, { userId: 1, email: 'user@example.invalid', accessToken: 'tok', refreshToken: 'ref' })
    })
    await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'user@example.invalid', balance: 0, emailVerified: true }))
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: /Войти/ }).first().click()
    await page.locator('#login-email').fill('user@example.invalid')
    await page.locator('#login-password').fill('Password123')
    const btn = page.locator('dialog[open] button[type=submit]')
    await btn.click()
    await btn.click({ force: true }).catch(() => {})
    await page.waitForFunction(() => location.pathname === '/account', null, { timeout: 5000 }).catch(() => {})
    await sleep(400)
    assert.equal(loginCalls, 1, 'double click must not send two login requests')
    await ctx.close()
    return { loginCalls }
  })

  await check('12.9-card-slow-navigation-abort-no-errors', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.route('**/api/v1/party/search**', route => json(route, { success: true, data: { items: [{ inn: '1643003031', ogrn: '1001601570080', type: 'LEGAL', name: 'АО Тест', is_msp: false, status: 'ACTIVE' }], total: 1, degraded: false } }))
    await page.route('**/api/party-card**', async route => { await sleep(800); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, status: 503, message: 'later' }) }) })
    await page.locator('#ls-query').fill('1643003031')
    await page.locator('#ls-query').press('Enter')
    await page.waitForFunction(() => location.pathname === '/party/1643003031', null, { timeout: 5000 })
    await page.locator('.rp-skeleton').waitFor()
    await page.goto(`${base}/faq`, { waitUntil: 'domcontentloaded' })
    await sleep(900)
    assert.match(await page.locator('main').innerText(), /Частые вопросы/)
    assert.deepEqual(errors, [])
    await ctx.close()
    return { abortedCardNoErrors: true }
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
