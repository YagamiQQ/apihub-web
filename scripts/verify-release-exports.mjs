#!/usr/bin/env node
/**
 * Release checks for PRO section exports and selection export:
 * - card has no mass selection export block;
 * - section CSV export works on PRO and shows lock → /pricing#pro on FREE;
 * - 200-row cap with filter hint;
 * - selection export panel is explicit: locked for FREE, works for PRO.
 * Evidence: docs/evidence/2026-12-21/card-exports-*.png, selection-export-*.png, exports.json
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { encodePartyEnvelope } from '../utils/party-envelope.ts'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || 'docs/evidence/2026-12-21'
await mkdir(out, { recursive: true })

const fixture = JSON.parse(await readFile(new URL('../fixtures/party-site-reorg/check/7721581040.json', import.meta.url), 'utf8'))
const baseReport = fixture.data
const results = []
async function check(name, fn) {
  try {
    const value = await fn()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 800) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 500))
    process.exitCode = 1
  }
  await writeFile(`${out}/exports.json`, JSON.stringify({ base, checks: results }, null, 2))
}
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

async function openMockCard(browser, report, plan, fn, opts = {}) {
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, acceptDownloads: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await context.addCookies([{ url: base, name: 'accessToken', value: 'evidence-token' }])
  await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'evidence@example.invalid', emailVerified: true }))
  await page.route('**/api/v1/account/suggest-subscription**', route => json(route, { plan: 'FREE', checkProPlan: plan, checkProLimit: 100, checkProUsed: 1, checkProRemaining: 99 }))
  await page.route('**/api/v1/party/search**', route => json(route, { success: true, data: { items: [{ inn: report.inn, ogrn: report.ogrn, type: 'LEGAL', name: report.identity?.name?.short_with_opf || 'АО Тест', is_msp: false, status: 'ACTIVE' }], total: 1, degraded: false } }))
  await page.route('**/api/party-card**', route => json(route, { ok: true, status: 200, env: encodePartyEnvelope(report) }))
  await page.route('**/api/v1/dictionaries/**', route => json(route, { items: [] }))
  try {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
    await page.locator('#ls-query').fill(report.inn)
    await page.locator('#ls-query').press('Enter')
    await page.waitForFunction(() => location.pathname.startsWith('/party/'), null, { timeout: 8000 })
    await page.locator('.rp-report').waitFor({ timeout: 8000 })
    await page.waitForTimeout(300)
    const value = await fn({ context, page, errors })
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`)
    return value
  } finally {
    await context.close()
  }
}

const browser = await chromium.launch()
try {
  await check('card-live-no-mass-export-and-no-errors', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const page = await context.newPage()
    const errors = []
    const requests = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', r => { if (r.url().includes('/api/')) requests.push(new URL(r.url()).pathname) })
    try {
      await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
      await page.locator('.rp-report').waitFor()
      await page.waitForTimeout(200)
      const text = await page.locator('.rp-report').innerText()
      assert.doesNotMatch(text, /Сохранить в список или выгрузить/)
      assert.doesNotMatch(text, /Выгрузка выборки/)
      assert.equal(await page.locator('.wa').count(), 0, 'no WorkspaceActions block in card')
      await page.locator('#tab-documents').click()
      await page.locator('#panel-documents').waitFor()
      await page.screenshot({ path: `${out}/card-no-mass-export-1440.png`, fullPage: false })
      assert.deepEqual(errors, [], 'no page errors')
      assert.ok(!requests.some(p => p.includes('/account/suggest-subscription')), 'guest makes no plan request')
      return { url: page.url(), requests: [...new Set(requests)], workspaces: 0 }
    } finally { await context.close() }
  })

  await check('card-demo-opens-no-mass-export', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    try {
      await page.goto(`${base}/party/7017097811?demo=1`, { waitUntil: 'domcontentloaded' })
      await page.locator('.rp-report').waitFor()
      await page.waitForTimeout(150)
      assert.equal(await page.locator('.wa').count(), 0)
      assert.doesNotMatch(await page.locator('.rp-report').innerText(), /Сохранить в список или выгрузить|Выгрузка выборки/)
      await page.locator('#tab-documents').click()
      await page.locator('#panel-documents').waitFor()
      assert.deepEqual(errors, [], 'no page errors in demo')
      return { demo: true, workspaces: 0, tab: 'documents' }
    } finally { await context.close() }
  })

  await check('card-section-export-pro-csv', async () => openMockCard(browser, baseReport, 'PRO_START', async ({ context, page }) => {
    await page.locator('#tab-arbitration').click()
    await page.locator('#panel-arbitration').waitFor()
    const panel = page.locator('#panel-arbitration')
    const btn = panel.getByRole('button', { name: 'Выгрузить в Excel/CSV: Арбитражные дела' })
    await btn.waitFor()
    await btn.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/card-exports-pro-1440.png`, fullPage: false })
    const [download] = await Promise.all([page.waitForEvent('download'), btn.click()])
    const filename = download.suggestedFilename()
    const csv = await readFile(await download.path(), 'utf8')
    assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM')
    assert.match(filename, /\.csv$/)
    assert.match(filename, /apihub-courts-7721581040-/)
    const lines = csv.replace('\uFEFF', '').trim().split('\r\n')
    assert.equal(lines[0], 'Номер дела;Роль;Сумма;Дата;Статус;Результат')
    assert.equal(lines.length, 1 + baseReport.sections.courts.data.items.length)
    assert.ok(lines[1].includes(baseReport.sections.courts.data.items[0].case_no))
    await panel.getByRole('status').filter({ hasText: /Файл .* скачан: 2 строк/ }).waitFor()
    // other table sections also expose the export control
    await page.locator('#tab-fssp').click()
    await page.locator('#panel-fssp').getByRole('button', { name: 'Выгрузить в Excel/CSV: Исполнительные производства' }).waitFor()
    await page.locator('#tab-inspections').click()
    await page.locator('#panel-inspections').getByRole('button', { name: 'Выгрузить в Excel/CSV: Проверки' }).waitFor()
    await page.locator('#tab-licenses').click()
    await page.locator('#panel-licenses').getByRole('button', { name: 'Выгрузить в Excel/CSV: Лицензии' }).waitFor()
    return { filename, rows: lines.length - 1, sections: ['arbitration', 'fssp', 'inspections', 'licenses'] }
  }, { viewport: { width: 1440, height: 1000 } }))

  await check('card-section-export-free-lock-pricing-pro', async () => openMockCard(browser, baseReport, 'NONE', async ({ page }) => {
    await page.locator('#tab-arbitration').click()
    await page.locator('#panel-arbitration').waitFor()
    const panel = page.locator('#panel-arbitration')
    const lock = panel.getByRole('link', { name: /Выгрузка в Excel\/CSV раздела «Арбитражные дела» доступна на тарифе PRO/ })
    await lock.waitFor()
    assert.equal(await lock.getAttribute('href'), '/pricing#pro')
    assert.equal(await panel.getByRole('button', { name: /Выгрузить в Excel\/CSV/ }).count(), 0)
    assert.match(await lock.innerText(), /Excel\/CSV · PRO/)
    await lock.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/card-exports-free-1440.png`, fullPage: false })
    return { lockText: (await lock.innerText()).trim(), href: await lock.getAttribute('href') }
  }))

  await check('card-section-export-cap-200-with-hint', async () => {
    const report = structuredClone(baseReport)
    report.sections.courts.data.items = Array.from({ length: 205 }, (_, i) => ({
      case_no: `А40-${String(i + 1).padStart(6, '0')}/2026`,
      role: 'defendant',
      amount: 1000 + i,
      date: '2026-01-15',
      status: 'В процессе',
      result: 'Иск принят',
    }))
    report.sections.courts.data.summary = { total: 205, as_defendant: 205, as_plaintiff: 0, as_other: 0, total_amount: 205000 }
    return openMockCard(browser, report, 'PRO_START', async ({ page }) => {
      await page.locator('#tab-arbitration').click()
      await page.locator('#panel-arbitration').waitFor()
      const btn = page.locator('#panel-arbitration').getByRole('button', { name: 'Выгрузить в Excel/CSV: Арбитражные дела' })
      const [download] = await Promise.all([page.waitForEvent('download'), btn.click()])
      const csv = await readFile(await download.path(), 'utf8')
      const lines = csv.replace('\uFEFF', '').trim().split('\r\n')
      assert.equal(lines.length, 201, 'header + 200 rows max')
      await page.locator('#panel-arbitration').getByRole('status').filter({ hasText: /Выгружены первые 200 из 205 строк/ }).waitFor()
      return { rows: lines.length - 1, total: 205, hint: 'Выгружены первые 200 из 205 строк' }
    })
  })

  async function selectionContext(browser, plan, fn) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await context.addCookies([{ url: base, name: 'accessToken', value: 'evidence-token' }])
    const items = [
      { name: 'ООО «Ромашка»', inn: '7707083893', ogrn: '1027700132195', type: 'LEGAL', status: 'ACTIVE', region_name: 'Москва', okved: '62.01' },
      { name: 'ООО «Василёк»', inn: '7701234567', ogrn: '1027700132201', type: 'LEGAL', status: 'ACTIVE', region_name: 'Москва', okved: '62.02' },
    ]
    await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'evidence@example.invalid', emailVerified: true }))
    await page.route('**/api/v1/account/suggest-subscription**', route => json(route, { plan: 'FREE', checkProPlan: plan, checkProLimit: 100, checkProUsed: 1, checkProRemaining: 99 }))
    await page.route('**/api/v1/party/selection**', route => json(route, { success: true, data: { available: true, total: 2, limit: 20, offset: 0, items, counts: { all: 2, legal: 2, individual: 0, ip: 0 } } }))
    await page.route('**/api/v1/party/lists', route => route.request().method() === 'GET' ? json(route, { success: true, data: [] }) : json(route, { success: true, data: { id: 'list-1', name: 'Тестовая выборка' } }))
    await page.route('**/api/v1/party/exports**', route => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'POST') return json(route, { success: true, data: { id: 'exp-1', status: 'COMPLETED', format: 'csv', selected_count: 2, selected_keys: items.map(i => i.ogrn), criteria_version: 'selection-v1/test', fields: ['inn', 'ogrn', 'name', 'status'], sort: 'name:asc', limit: 2, filename: 'selection-exp-1.csv', expires_at: new Date(Date.now() + 3600000).toISOString() } })
      if (url.pathname.endsWith('/download')) return route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', headers: { 'Content-Disposition': 'attachment; filename="selection-exp-1.csv"' }, body: '\uFEFFinn;ogrn\r\n7707083893;1027700132195\r\n' })
      return json(route, { success: true, data: { id: 'exp-1', status: 'COMPLETED', format: 'csv', selected_count: 2 } })
    })
    try {
      await page.goto(`${base}/companies?q=Ромашка`, { waitUntil: 'domcontentloaded' })
      await page.locator('.cs-list__item').first().waitFor()
      assert.equal(await page.getByText('В сравнение').count(), 0)
      assert.equal(await page.locator('.cs-pick input, .cs-compare').count(), 0)
      await page.getByRole('button', { name: 'Собрать выборку по фильтрам' }).click()
      await page.getByRole('heading', { name: 'Выгрузка выборки' }).waitFor()
      await page.waitForTimeout(150)
      const value = await fn({ page, items })
      assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`)
      return value
    } finally { await context.close() }
  }

  await check('selection-export-free-lock', async () => selectionContext(browser, 'NONE', async ({ page }) => {
    const wa = page.locator('.wa--selection')
    assert.match(await wa.innerText(), /Доступно для выгрузки:\s*2 компаний/)
    const lock = wa.getByRole('link', { name: 'Открыть PRO' })
    assert.equal(await lock.getAttribute('href'), '/pricing#pro')
    assert.match(await wa.innerText(), /Выгрузка доступна на тарифе PRO/)
    assert.match(await wa.innerText(), /CSV|XLSX/)
    assert.match(await wa.innerText(), /Мои отчёты/)
    assert.equal(await wa.getByRole('button', { name: 'Выгрузить выборку' }).count(), 0)
    await wa.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/selection-export-free-1440.png`, fullPage: false })
    return { lock: 'Открыть PRO', href: '/pricing#pro', count: 2 }
  }))

  await check('selection-export-pro-flow-and-formats', async () => selectionContext(browser, 'PRO_START', async ({ page }) => {
    const wa = page.locator('.wa--selection')
    const format = wa.locator('select[aria-label="Формат выгрузки"]')
    const options = await format.locator('option').allTextContents()
    assert.ok(options.some(o => /CSV/.test(o)) && options.some(o => /XLSX/.test(o)))
    assert.match(await wa.innerText(), /До 500 компаний и до 5 000 строк/)
    assert.match(await wa.innerText(), /Мои отчёты/)
    assert.match(await wa.innerText(), /PRO Start/)
    const btn = wa.getByRole('button', { name: 'Выгрузить выборку' })
    await wa.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/selection-export-pro-1440.png`, fullPage: false })
    await btn.click()
    const downloadBtn = wa.getByRole('button', { name: 'Скачать файл' })
    await downloadBtn.waitFor({ timeout: 8000 })
    const [download] = await Promise.all([page.waitForEvent('download'), downloadBtn.click()])
    const csv = await readFile(await download.path(), 'utf8')
    assert.ok(csv.includes('7707083893'))
    await wa.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/selection-export-pro-done-1440.png`, fullPage: false })
    return { options, filename: download.suggestedFilename(), rows: 1 }
  }))
} finally {
  await browser.close()
  await writeFile(`${out}/exports.json`, JSON.stringify({
    base,
    generated_at: new Date().toISOString(),
    total: results.length,
    passed: results.filter(r => r.passed).length,
    failed: results.filter(r => !r.passed).length,
    checks: results,
  }, null, 2))
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
