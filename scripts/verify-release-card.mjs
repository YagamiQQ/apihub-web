#!/usr/bin/env node
/**
 * RC1 card acceptance checks: 3.2 dates/status/requisites/copy/no-inn,
 * 3.3 labels, 3.4/12.2 all section deep links/reload/Back, documents export,
 * 12.4 finance/tax semantics. Uses live :3100 data and encoded mock reports.
 */
import { chromium, firefox } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { encodePartyEnvelope } from '../utils/party-envelope.ts'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const gw = (process.env.GATEWAY_BASE || 'http://127.0.0.1:8080').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-card'
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out, { recursive: true })

const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 700) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 400))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}

async function axe(page, label) {
  await page.addScriptTag({ path: axePath })
  const r = await page.evaluate(async () => window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
  }))
  const serious = r.violations.filter(v => ['serious', 'critical'].includes(v.impact))
  assert.deepEqual(serious.map(v => v.id), [], `${label}: axe serious/critical`)
  return { violations: r.violations.length, incomplete: r.incomplete.map(i => i.id) }
}

const baseReport = (await (await fetch(`${gw}/api/v1/party/check?inn=1643003031`)).json()).data
assert.ok(baseReport?.identity && baseReport?.sections)

function mockReport(mutate) {
  const copy = structuredClone(baseReport)
  mutate?.(copy)
  return copy
}

function overlay(mutate) {
  return mockReport((r) => {
    r.checked_at = '2026-12-20T10:00:00Z'
    r.rules_version = 'test-2026.12'
    r.sections.egrul = {
      ...r.sections.egrul,
      coverage: 'ok',
      presence: 'present',
      access: 'public',
      available: true,
      locked: false,
      as_of: '2026-12-16',
      source: 'egrul',
      public_fields: [
        { key: 'registration_date', label: 'Дата регистрации', value: '2000-04-04' },
        { key: 'ogrn_date', label: 'Дата ОГРН', value: '2002-09-20' },
        { key: 'slice_date', label: 'Дата среза', value: '2026-12-16' },
        { key: 'address', label: 'Адрес', value: '423332, Республика Татарстан, г. Азнакаево' },
        { key: 'okved', label: 'ОКВЭД', value: '29.10.5 — Производство автомобилей' },
      ],
    }
    r.status = {
      active: false,
      code: 'LIQUIDATED',
      reason: 'Исключение из ЕГРЮЛ: ликвидация 15.12.2026',
      source: 'egrul',
      updated_at: '2026-12-16T00:00:00Z',
      in_msp: false,
      is_msp: false,
      category: null,
    }
    mutate?.(r)
  })
}

async function mockClientCard(browser, report, fn, opts = {}) {
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, permissions: opts.permissions || [] })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/api/v1/party/search**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { items: [{ inn: '1643003031', ogrn: '1001601570080', type: 'LEGAL', name: report.identity?.name?.short_with_opf || 'АО Тест', is_msp: false, status: 'ACTIVE' }], total: 1, degraded: false } }),
  }))
  await page.route('**/api/party-card**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, status: 200, env: encodePartyEnvelope(report) }),
  }))
  await page.route('**/api/v1/dictionaries/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }))
  try {
    return await fn({ context, page, errors })
  } finally {
    await context.close()
  }
}

async function openMockCard(browser, report, opts = {}) {
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, permissions: opts.permissions || [] })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/api/v1/party/search**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { items: [{ inn: '1643003031', ogrn: '1001601570080', type: 'LEGAL', name: report.identity?.name?.short_with_opf || 'АО Тест', is_msp: false, status: 'ACTIVE' }], total: 1, degraded: false } }),
  }))
  await page.route('**/api/party-card**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, status: 200, env: encodePartyEnvelope(report) }),
  }))
  await page.route('**/api/v1/dictionaries/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }))
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.locator('#ls-query').fill('1643003031')
  await page.locator('#ls-query').press('Enter')
  await page.waitForFunction(() => location.pathname === '/party/1643003031', null, { timeout: 8000 })
  await page.locator('.rp-report').waitFor({ timeout: 8000 })
  await page.waitForTimeout(200)
  return { context, page, errors }
}

const browser = await chromium.launch()
try {
  await check('parity-codes-people-presence', async () => {
    const sample = mockReport(r => {
      r.sections.egrul = { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'egrul', data: {
        managers: [{ name: 'ПЕРВЫЙ ТЕСТ' }, { name: 'ВТОРОЙ ТЕСТ' }], founders: [],
        okved: '29.10', additionalOkved: [{ code:'29.10.5', text:'Контрольный вид' }],
      } }
      r.sections.rosstat = { coverage:'ok', presence:'present', access:'public', available:true, data: {
        resolved: { okpo:'00123456', okato:'00123456789', okatoName:'Контрольная территория', oktmo:'00999999' },
      } }
      r.sections.msp = { coverage:'error', presence:'unknown', access:'restricted', locked:true, data:{ included:false } }
      r.sections.finance = { coverage:'not_connected', presence:'unknown', access:'restricted', locked:true, data:{ years:[{year:2025,revenue:99881233}] } }
      r.sections.founders = { coverage:'ok', presence:'present', access:'public', available:true }
      delete r.sections.links
      delete r.sections.relations
      delete r.sections.graph
      delete r.identity.is_msp
    })
    const { page, context } = await openMockCard(browser,sample)
    try {
      const text = await page.locator('.rp-report').innerText()
      assert.match(text,/ОКПО 00123456/)
      assert.match(text,/Контрольная территория \(код 00123456789\)/)
      assert.match(text,/ОКТМО 00999999/)
      assert.doesNotMatch(text,/Не входит в реестр МСП|Учредители: 0|99\s?881\s?233|ОКОГУ /)
      await page.locator('.pr-codes__item').first().screenshot({path:`${out}/codes.png`})
      await page.locator('#tab-founders, [data-tab="founders"]').first().click()
      const people = await page.locator('#founders-section').innerText()
      assert.match(people,/первый тест/i)
      assert.match(people,/второй тест/i)
      await page.locator('#founders-section').screenshot({path:`${out}/people.png`})
      return { codes:3, managers:2 }
    } finally { await context.close() }
  })
  await check('card-3.2-live-dates-copy-noinn', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const page = await ctx.newPage()
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    const hero = await page.locator('.pr-hero').innerText()
    assert.match(hero, /Дата регистрации:\s*04\.04\.2000/)
    assert.match(hero, /Дата ОГРН:\s*20\.09\.2002/)
    assert.match(hero, /ИНН\s*1643003031/)
    assert.match(hero, /ОГРН\s*1001601570080/)
    assert.match(hero, /Срез ЕГРЮЛ:/)
    assert.match(hero, /Проверка:/)
    assert.doesNotMatch(hero, /undefined|null|\[object Object\]/)
    await page.waitForFunction(() => !!document.getElementById('__nuxt')?.__vue_app__)
    await page.getByRole('button', { name: 'Скопировать реквизиты' }).click()
    await page.getByText('Реквизиты скопированы').waitFor()
    const clip = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(clip, /ИНН 1643003031/)
    assert.match(clip, /ОГРН 1001601570080/)
    assert.match(clip, /Дата регистрации: 04\.04\.2000/)
    assert.match(clip, /Дата ОГРН: 20\.09\.2002/)

    await page.goto(`${base}/party/1001601570080`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    const byOgrn = await page.locator('.pr-hero').innerText()
    assert.match(byOgrn, /ИНН\s*1643003031/)
    assert.doesNotMatch(byOgrn, /ИНН\s*1001601570080/)
    assert.match(await page.title(), /ОГРН 1001601570080/)
    assert.doesNotMatch(await page.title(), /ИНН 1001601570080/)
    assert.ok((await page.locator('link[rel=canonical]').getAttribute('href')).endsWith('/party/1001601570080'))
    const onlyOgrn = mockReport(r => {
      delete r.inn
      delete r.identity.inn
      r.ogrn = r.identity.ogrn = '1047000159029'
      r.sections = {}
    })
    const partial = await openMockCard(browser, onlyOgrn)
    try {
      const text = await partial.page.locator('.pr-hero').innerText()
      assert.match(text, /ИНН неизвестен\. Проверки по ИНН недоступны\./)
      assert.match(text, /ОГРН\s*1047000159029/)
      assert.doesNotMatch(text, /ИНН\s*1047000159029/)
    } finally { await partial.context.close() }

    // Demo and invalid-ID robots/404 checks
    await page.goto(`${base}/party/1643003031?demo=1`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex,nofollow')
    const bad = await page.goto(`${base}/party/invalid`, { waitUntil: 'domcontentloaded' })
    assert.equal(bad.status(), 404)
    await ctx.close()
    return { datesSeparate: true, copied: true, noInn: true, robotsDemo: 'noindex,nofollow', invalid404: true }
  })

  await check('card-3.2-mock-new-contract-status-reason', async () => {
    const report = overlay()
    const { context, page } = await openMockCard(browser, report)
    const hero = await page.locator('.pr-hero').innerText()
    assert.match(hero, /Дата регистрации:\s*04\.04\.2000/)
    assert.match(hero, /Дата ОГРН:\s*20\.09\.2002/)
    assert.match(hero, /Срез ЕГРЮЛ:\s*16\.12\.2026/)
    assert.match(hero, /Проверка:\s*20\.12\.2026/)
    assert.match(hero, /Ликвидирована/)
    assert.match(hero, /Исключение из ЕГРЮЛ: ликвидация 15\.12\.2026/)
    assert.doesNotMatch(hero, /Статус не указан|undefined/)
    const axeResult = await axe(page, 'card-mock-1440')
    await page.screenshot({ path: `${out}/card-mock-status-1440.png`, fullPage: false })
    await context.close()
    return { statusReason: true, sliceDate: true, axe: axeResult }
  })

  await check('card-4.1-aliases', async () => {
    const aliases = { contracts: 'procurement', rnp: 'procurement', fns_licenses: 'licenses', zalogi: 'pledges', pledge: 'pledges', export: 'documents' }
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      try {
        for (const [alias, target] of Object.entries(aliases)) {
          await page.goto(`${base}/party/1643003031?tab=${alias}`, { waitUntil: 'domcontentloaded' })
          await page.locator(`#panel-${target}`).waitFor()
        }
      } finally { await page.close() }
    }
    return aliases
  })

  await check('card-12.2-25-tabs-deeplink-reload-back', async () => {
    const tabs = [
      'summary', 'finance', 'relations', 'arbitration', 'courts-general', 'trademarks', 'leasing',
      'facts', 'founders', 'reliability', 'sanctions', 'taxes', 'fssp', 'history', 'requisites',
      'activities', 'egrul', 'changes',
      'documents', 'procurement', 'inspections', 'licenses', 'branches', 'pledges', 'bankruptcy',
    ]
    const checked = {}
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport })
      const page = await ctx.newPage()
      for (const id of tabs) {
        await page.goto(`${base}/party/1643003031?tab=${id}`, { waitUntil: 'domcontentloaded' })
        await page.locator('.rp-report').waitFor()
        await page.locator(`#panel-${id}`).waitFor()
        const text = (await page.locator(`#panel-${id}`).innerText()).replace(/\s+/g, ' ').trim()
        assert.ok(text.length > 20, `${viewport.width} ${id}: panel is empty`)
        assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\[object Object\]/, `${viewport.width} ${id}: raw value in panel`)
        assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), `${viewport.width} ${id}: overflow`)
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.locator('.rp-report').waitFor()
        await page.locator(`#panel-${id}`).waitFor()
        // Back must preserve previous section selected through history.
        if (id === 'finance' || id === 'taxes' || id === 'documents') {
          await page.goto(`${base}/party/1643003031?tab=summary`, { waitUntil: 'domcontentloaded' })
          await page.locator('#panel-summary').waitFor()
          await page.goto(`${base}/party/1643003031?tab=${id}`, { waitUntil: 'domcontentloaded' })
          await page.locator(`#panel-${id}`).waitFor()
          await page.goBack({ waitUntil: 'domcontentloaded' })
          await page.locator('#panel-summary').waitFor()
          await page.goForward({ waitUntil: 'domcontentloaded' })
          await page.locator(`#panel-${id}`).waitFor()
        }
      }
      checked[viewport.width] = tabs.length
      await ctx.close()
    }
    return { viewports: checked }
  })

  await check('card-3.4-documents-export-success-error', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true })
    const page = await ctx.newPage()
    let failFormat = 'xlsx'
    await page.route('**/api/v1/party/*/export**', route => {
      const url = new URL(route.request().url())
      const format = url.searchParams.get('format')
      if (format === failFormat) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: { message: 'source down' } }) })
      if (format === 'pdf') return route.fulfill({ status: 402, contentType: 'application/json', body: JSON.stringify({ success: false, error: { message: 'payment required' } }) })
      return route.fulfill({
        status: 200,
        contentType: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : (format === 'pdf' ? 'application/pdf' : 'text/csv; charset=UTF-8'),
        headers: { 'Content-Disposition': `attachment; filename="apihub-test.${format}"` },
        body: format === 'csv' ? 'inn;name\r\n1643003031;Тест\r\n' : 'binary',
      })
    })
    await page.goto(`${base}/party/1643003031?tab=documents`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    const panel = await page.locator('#panel-documents').innerText()
    assert.match(panel, /Документы и выгрузка/)
    assert.match(panel, /не официальная выписка из ЕГРЮЛ/i)
    assert.ok((await page.locator('#panel-documents a[href="https://egrul.nalog.ru/"]').count()) === 1)
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Скачать отчёт ApiHub в формате CSV' }).click(),
    ])
    assert.equal(dl.suggestedFilename(), 'apihub-test.csv')
    await page.getByText(/Файл apihub-test\.csv сформирован и скачан/).waitFor()
    await page.getByRole('button', { name: 'Скачать отчёт ApiHub в формате XLSX' }).click()
    await page.getByText(/Сервис выгрузки временно недоступен/).waitFor()
    await page.getByRole('button', { name: 'Скачать отчёт ApiHub в формате PDF' }).click()
    await page.getByText(/Лимит проверок исчерпан/).waitFor()
    assert.ok((await page.locator('#panel-documents a[href="/pricing"]').count()) >= 1)
    await page.screenshot({ path: `${out}/card-documents-390.png`, fullPage: false })
    await ctx.close()
    return { csv: true, error503: true, error402: true, officialLink: true }
  })

  await check('card-12.3-graph-keyboard-roles-retry', async () => {
    const report = overlay(r => {
      r.sections.relations = { available: true, locked: false, data: {
        depth: 2, truncated: true,
        nodes: [
          { type: 'company', id: 'root', inn: '1643003031' },
          { type: 'person', id: 'p', entityKey: 'person:test', name: 'Иван Иванов', manualReview: true },
          { type: 'company', id: 'other', inn: '7707083893', name: 'Вторая компания' },
          { type: 'address', id: 'a', entityKey: 'address:test', address: 'Тестовый адрес' },
        ],
        edges: [
          { from: 'p', to: 'root', type: 'FOUNDER', evidence: { sharePercent: 0 } },
          { from: 'root', to: 'a', type: 'ADDRESS' },
          { from: 'p', to: 'other', type: 'MANAGER' },
          { from: 'root', to: 'root', type: 'FOUNDER' },
        ],
      } }
    })
    const { context, page, errors } = await openMockCard(browser, report)
    try {
      let requests = 0
      await page.route('**/api/v1/party/graph/entity**', route => {
        if (++requests === 1) return route.fulfill({ status: 503, json: { message: 'INTERNAL_ERROR_SENTINEL' } })
        const key = new URL(route.request().url()).searchParams.get('key')
        return route.fulfill({ json: { data: { key, entity: { key }, truncated: true,
          nodes: [{ id: 'other', entityKey: 'company:7707083893', type: 'company', inn: '7707083893', name: 'Вторая компания' }],
          edges: [{ from: key, to: 'other', type: 'MANAGER' }, { from: 'person:unrelated', to: 'other', type: 'FOUNDER' }],
        } } })
      })
      await page.locator('#tab-relations, [data-tab="relations"]').first().click()
      const panel = page.locator('#panel-relations')
      await panel.locator('.prl-table').waitFor({ timeout: 5000 })
      assert.equal(await panel.locator('tbody tr').count(), 2)
      assert.match(await panel.innerText(), /Требует сверки/)
      assert.match(await panel.innerText(), /0%/)
      const node = panel.locator('g[data-entity-key="person:test"]')
      await node.press('Enter')
      const dialog = page.locator('[role="dialog"]:visible')
      await dialog.getByRole('button', { name: 'Повторить' }).waitFor()
      assert.doesNotMatch(await dialog.innerText(), /INTERNAL_ERROR_SENTINEL/)
      await dialog.getByRole('button', { name: 'Повторить' }).click()
      await dialog.locator('a[href="/party/7707083893"]').waitFor()
      assert.match(await dialog.innerText(), /Руководитель/)
      assert.doesNotMatch(await dialog.innerText(), /Учредитель/)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await panel.locator('button[data-entity-key="address:test"]').click()
      await dialog.getByText('Компании по адресу', { exact: true }).waitFor()
      assert.deepEqual(errors, [])
      return { requests, keyboard: true, list: true, directEdges: 2 }
    } finally { await context.close() }
  })

  await check('card-12.4-3.3-finance-taxes-mock', async () => {
    const report = overlay((r) => {
      r.sections.finance = {
        available: true,
        locked: false,
        source: 'bfo',
        as_of: '2025-12-31',
        updated_at: '2026-12-16T00:00:00Z',
        data: {
          latest_year: 2023,
          years: [
            { year: 2020, revenue: 1_500_000_000, expenses: 900_000_000, profit: -250_000_000 },
            { year: 2021, revenue: -250_000_000, expenses: 100_000_000, profit: -350_000_000 },
            { year: 2023, revenue: 50_000_000, expenses: 40_000_000, profit: 10_000_000 },
          ],
        },
      }
      r.sections.taxes = {
        available: true,
        locked: false,
        source: 'paytax',
        as_of: '2025-12-31',
        data: {
          year: 2025,
          total: 250000,
          years: [
            { year: 2024, total: 100000, by_type: [{ type: 'НДС', amount: 100000 }], tax_modes: ['OSNO'] },
            { year: 2025, total: 250000, by_type: [{ type: 'НДС', amount: 200000 }, { type: 'Страховые взносы', amount: 50000 }], tax_modes: ['USN'] },
          ],
        },
      }
      r.headcount = { available: true, source: 'sshr', year: 2025, count: 106 }
      r.sections.headcount = { available: true, locked: false, source: 'sshr', data: { year: 2025, count: 106, avg_salary: null } }
    })
    const { context, page } = await openMockCard(browser, report)
    // Summary labels: no wrong "ГИР БО"/"начислено"/"чистая прибыль"
    const summaryText = await page.locator('#panel-summary').innerText()
    assert.doesNotMatch(summaryText, /ГИР БО|Начислено налогов|Чистая прибыль/i)
    assert.match(summaryText, /Финансы|Выручка|Прибыль/i)

    await page.locator('#tab-finance, [data-tab="finance"]').first().click()
    await page.locator('#panel-finance').waitFor()
    await page.waitForTimeout(150)
    const financeText = await page.locator('#panel-finance').innerText()
    assert.match(financeText, /2023/)
    assert.match(financeText, /−|-\s?250|250/)
    const financeHtml = await page.locator('#panel-finance').innerHTML()
    assert.match(financeHtml, /gap|missing/i, 'gap between 2021 and 2023 should be marked')
    const gapRow = page.locator('#panel-finance tbody tr').filter({ hasText: '2023' }).first()
    await gapRow.waitFor({ state: 'attached' })
    assert.equal(await gapRow.locator('.pfs__delta').count(), 0, 'no annual delta across missing 2022')
    assert.match(financeText, /₽/)
    assert.match(financeText, /Выручка|Доходы/)
    assert.match(financeText, /Пропуск|пунктир|Пунктир/i)
    const periodLabels = await page.locator('#panel-finance .compare .period').evaluateAll(els => els.map(e => e.getAttribute('aria-label') || ''))
    assert.ok(periodLabels.some(l => /2020/.test(l) && /1[\s\u00a0]?500[\s\u00a0]?000[\s\u00a0]?000/.test(l)), `full period label: ${periodLabels.join(' | ')}`)
    await page.locator('#panel-finance .compare .period').first().focus()
    await page.waitForTimeout(50)
    assert.match(await page.locator('#panel-finance .compare .details').innerText(), /2020/)
    await page.screenshot({ path: `${out}/card-finance-1440.png`, fullPage: false })

    // Taxes: switch reporting year, check exact amount and year.
    await page.locator('#tab-taxes, [data-tab="taxes"]').first().click()
    await page.locator('#panel-taxes').waitFor()
    await page.waitForTimeout(100)
    const taxesPanel = page.locator('#panel-taxes')
    assert.match(await taxesPanel.innerText(), /Уплачено налогов и взносов/)
    assert.doesNotMatch(await taxesPanel.innerText(), /Начислено/i)
    const yearSelect = page.locator('#tax-year-select')
    await yearSelect.selectOption('2024')
    await page.waitForTimeout(100)
    const text2024 = await taxesPanel.innerText()
    assert.match(text2024, /100\s?000/)
    assert.match(text2024, /2024/)
    await yearSelect.selectOption('2025')
    await page.waitForTimeout(100)
    assert.match(await taxesPanel.innerText(), /250\s?000/)
    assert.match(await taxesPanel.innerText(), /2025/)
    await page.screenshot({ path: `${out}/card-taxes-1440.png`, fullPage: false })
    await context.close()
    return {
      finance: { gapMarked: true, negative: true, currency: true, fullLabel: true },
      taxes: { yearSwitch: true, amounts: [100000, 250000] },
      threeCompanyComparison: 'not-available (backend 4.6/4.7)',
    }
  })

  await check('card-16.2-screenshots-390-1440', async () => {
    const shots = []
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport })
      const page = await ctx.newPage()
      await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
      await page.locator('.rp-report').waitFor()
      await page.waitForTimeout(100)
      const file = `${out}/card-overview-${viewport.width}.png`
      await page.screenshot({ path: file, fullPage: false })
      shots.push(file)
      await page.goto(`${base}/party/1643003031?tab=documents`, { waitUntil: 'domcontentloaded' })
      await page.locator('#panel-documents').waitFor()
      await page.screenshot({ path: `${out}/card-documents-${viewport.width}.png`, fullPage: false })
      shots.push(`${out}/card-documents-${viewport.width}.png`)
      await ctx.close()
    }
    return { shots: shots.length }
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
