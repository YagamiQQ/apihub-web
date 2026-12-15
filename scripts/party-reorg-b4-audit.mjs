#!/usr/bin/env node
/**
 * B4 evidence audit for party-site-reorg-web (секции отчёта B4.1–B4.5):
 * - реквизиты/ЕГРЮЛ, финансы/БФО (графики+таблица+актуальность), риски,
 *   суды/ФССП/банкротство/проверки, ЕИС/РНП/ЦБ/лицензии/Росстат/реестры/
 *   связи/история; фильтры и пагинация; декодирование кодов; провенанс;
 * - состояния has-data / no-data / unavailable / PRO, free без платных данных;
 * - axe-core WCAG 2.0/2.1/2.2 A+AA на состояниях и viewport 1440/768/375;
 * - overflow, CLS, keybord/reduced-motion, отсутствие экспорта/печати.
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3001 OUT_DIR=openspec/changes/party-site-reorg-web/evidence/B4 \
 *     node scripts/party-reorg-b4-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || 'openspec/changes/party-site-reorg-web/evidence/B4'
const axeDir = path.join(outDir, 'axe')
const shotDir = path.join(outDir, 'screenshots')
await mkdir(axeDir, { recursive: true })
await mkdir(shotDir, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '768', width: 768, height: 1024 },
  { name: '375', width: 375, height: 844 },
]

function isExternal(url) {
  try {
    const u = new URL(url)
    return !['127.0.0.1', 'localhost'].includes(u.hostname)
  } catch {
    return false
  }
}

async function txt(locator) {
  const raw = await locator.innerText()
  return raw.replace(/[\u00a0\u202f\u2009]/g, ' ')
}

async function waitReport(page) {
  await page.waitForSelector('.pr-hero', { timeout: 15000 })
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(250)
}

async function withPlan(page, plan) {
  await page.route('**/api/v1/party/check*', async (route) => {
    const url = new URL(route.request().url())
    url.searchParams.set('plan', plan)
    await route.continue({ url: url.toString() })
  })
}

async function runAxe(page) {
  await page.addScriptTag({ content: axeSource })
  return await page.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    })
  })
}

async function collectMetrics(page, state, viewportName, exportRequests) {
  return await page.evaluate(({ state, viewportName, exportRequests }) => {
    const nav = document.querySelector('.pr-nav')
    const exportControls = Array.from(document.querySelectorAll('button, a'))
      .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(text => /экспорт|скачать|печать|pdf/i.test(text))
    const shifts = window.__layoutShifts || []
    const cls = shifts.reduce((acc, value) => acc + value, 0)
    return {
      state,
      viewport: viewportName,
      path: location.pathname + location.search,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      h1Count: document.querySelectorAll('h1').length,
      navLinks: document.querySelectorAll('.pr-nav__link').length,
      sections: Array.from(document.querySelectorAll('.pr-section[id]')).map(el => ({
        id: el.id,
        state: el.querySelector('.pr-section__head .ds-status__text')?.textContent?.trim() || '',
        tables: el.querySelectorAll('table').length,
        charts: el.querySelectorAll('svg[role="img"]').length,
        sourceLinks: el.querySelectorAll('.pr-block__source-link').length,
        sources: el.querySelectorAll('.ds-source').length,
      })),
      statesInDom: {
        hasData: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Есть данные'),
        noData: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Нет данных'),
        unavailable: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Источник недоступен'),
        pro: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'PRO'),
      },
      exportControls,
      exportRequests,
      cls: Number(cls.toFixed(5)),
      bodyTextLength: (document.body.textContent || '').trim().length,
    }
  }, { state, viewportName, exportRequests })
}

const STATES = [
  { name: 'full-pro', inn: '7721581040', prepare: async () => {} },
  { name: 'loss-finance', inn: '7017098759', prepare: async () => {} },
  { name: 'free-locked', inn: '7721581040', prepare: async (page) => { await withPlan(page, 'free') } },
  { name: 'source-unavailable', inn: '7017097836', prepare: async () => {} },
  { name: 'no-data', inn: '7017100260', prepare: async () => {} },
  { name: 'high-risk', inn: '7017099270', prepare: async () => {} },
]

async function newContext(browser, viewport, options = {}) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    reducedMotion: options.reducedMotion || 'reduce',
  })
  await context.route('**/*', (route) => {
    if (isExternal(route.request().url())) return route.abort()
    return route.continue()
  })
  return context
}

async function instrument(page) {
  await page.addInitScript(() => {
    window.__layoutShifts = []
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__layoutShifts.push(entry.value)
        }
      }).observe({ type: 'layout-shift', buffered: true })
    } catch {
      // layout-shift API может быть недоступен
    }
  })
}

const browser = await chromium.launch()
const summary = {
  base,
  generatedAt: new Date().toISOString(),
  axe: [],
  metrics: [],
  e2e: [],
  checks: {},
}

try {
  // ── Axe + скриншоты + метрики по состояниям и viewport ──
  for (const vp of VIEWPORTS) {
    const context = await newContext(browser, vp)
    for (const state of STATES) {
      const page = await context.newPage()
      await instrument(page)
      const exportRequests = []
      page.on('request', (req) => {
        if (req.url().includes('/export')) exportRequests.push(req.url())
      })
      await state.prepare(page)
      await page.goto(`${base}/party/${state.inn}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await waitReport(page)
      const axe = await runAxe(page)
      const blocking = axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
      const axeFile = path.join(axeDir, `${state.name}-${vp.name}.json`)
      await writeFile(axeFile, JSON.stringify(axe, null, 2))
      const metrics = await collectMetrics(page, state.name, vp.name, exportRequests.length)
      summary.metrics.push(metrics)
      summary.axe.push({
        state: state.name,
        viewport: vp.name,
        file: path.relative('.', axeFile),
        violations: axe.violations.length,
        seriousCritical: blocking.length,
        blocking: blocking.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      })
      const shotFile = path.join(shotDir, `${state.name}-${vp.name}.png`)
      await page.screenshot({ path: shotFile, fullPage: true })
      await page.close()
    }
    await context.close()
  }

  // ── E2E сценарии B4 ──
  const context = await newContext(browser, { width: 1440, height: 1000 })
  const e2eResults = []
  async function e2e(name, fn) {
    const page = await context.newPage()
    await instrument(page)
    try {
      const detail = await fn(page)
      e2eResults.push({ name, ok: true, detail: detail || '' })
      console.log(`PASS ${name}${detail ? ' — ' + detail : ''}`)
    } catch (error) {
      e2eResults.push({ name, ok: false, error: error?.message || String(error) })
      console.log(`FAIL ${name} — ${error?.message || error}`)
      summary.e2e = e2eResults
      throw error
    } finally {
      await page.close()
    }
  }

  async function open(page, inn) {
    await page.goto(`${base}/party/${inn}`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
  }

  await e2e('01 B4.1 ЕГРЮЛ: реквизиты, ОПФ/ОКВЭД декодированы, учредители, история, без склеек', async (page) => {
    await open(page, '7721581040')
    const text = await txt(page.locator('#egrul'))
    for (const needle of [
      '7721581040', '5077746329876', '772101001',
      'Общество с ограниченной ответственностью',
      'Деятельность по обработке данных',
      'Генеральный директор', 'Петров Пётр Петрович', '100%',
      'Учредители', 'Филиалов нет', 'История', 'Изменений наименования не зафиксировано',
      'Официальный источник',
    ]) {
      if (!text.includes(needle)) throw new Error(`egrul missing: ${needle}`)
    }
    if (text.includes('""')) throw new Error('egrul has doubled quotes / concatenation artifact')
    if (text.includes('12300 —') || /\b12300\b/.test(text.replace(/\(код 12300\)/g, ''))) {
      throw new Error('raw OPF code without decoded label')
    }
    const tables = await page.locator('#egrul table').count()
    if (tables < 1) throw new Error('founders table missing')
    const source = await page.locator('#egrul .ds-source').count()
    if (!source) throw new Error('egrul provenance source badge missing')
    return `tables=${tables}, sourceBadges=${source}`
  })

  await e2e('02 B4.2 Финансы: все годы, графики+таблица, предупреждение об актуальности, reduced motion', async (page) => {
    await open(page, '7721581040')
    const text = await txt(page.locator('#finance'))
    for (const needle of ['2025', '2024', '273 627 000', '204 250 000', 'Бухгалтерская отчётность (ГИР БО)', 'Таблица содержит те же значения']) {
      if (!text.includes(needle)) throw new Error(`finance missing: ${needle}`)
    }
    if (!text.includes('Последний доступный отчётный год — 2025')) throw new Error('finance actuality warning missing')
    const charts = await page.locator('#finance svg[role="img"]').count()
    if (charts < 2) throw new Error(`expected revenue/profit charts, got ${charts}`)
    const chartA11y = await page.locator('#finance svg[role="img"]').evaluateAll(els => els.map(el => ({
      tabindex: el.getAttribute('tabindex'),
      title: el.querySelector('title')?.textContent?.trim() || '',
      desc: el.querySelector('desc')?.textContent?.trim() || '',
    })))
    for (const c of chartA11y) {
      if (c.tabindex !== '0') throw new Error('chart not keyboard focusable')
      if (!c.title || !c.desc) throw new Error('chart missing title/desc')
    }
    const rows = await page.locator('#finance table tbody tr').count()
    if (rows !== 2) throw new Error(`expected 2 finance years in table, got ${rows}`)
    await page.locator('#finance svg[role="img"]').first().focus()
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('role'))
    if (focused !== 'img') throw new Error(`chart keyboard focus failed: ${focused}`)
    const anim = await page.evaluate(() => getComputedStyle(document.querySelector('#finance .pfc__line')).animationName)
    if (anim !== 'none') throw new Error(`reduced-motion chart animation still active: ${anim}`)
    const tableWrap = await page.locator('#finance .b4-table-wrap').evaluate(el => getComputedStyle(el).overflowX)
    if (!['auto', 'scroll'].includes(tableWrap)) throw new Error(`finance table wrapper overflow=${tableWrap}`)

    // отрицательная прибыль (LOSS)
    await open(page, '7017098759')
    const lossText = await txt(page.locator('#finance'))
    if (!lossText.includes('2023') || !lossText.includes('98 000 000')) throw new Error('loss finance years missing')
    if (!lossText.includes('-23 000 000') && !lossText.includes('−23 000 000')) throw new Error('negative profit value missing')
    const lossCharts = await page.locator('#finance svg[role="img"]').count()
    if (lossCharts < 2) throw new Error('loss charts missing')

    // нет отчётности ≠ 0
    await open(page, '7017100260')
    const noDataText = await txt(page.locator('#finance'))
    if (!noDataText.includes('Нет данных') || !noDataText.includes('не найдена')) throw new Error('finance no-data note missing')
    if (await page.locator('#finance svg').count()) throw new Error('no-data must not render charts')

    // источник недоступен ≠ 0
    await open(page, '7017097836')
    const unavailableText = await txt(page.locator('#finance'))
    if (!unavailableText.includes('Источник недоступен') || unavailableText.includes('0 ₽')) {
      throw new Error('unavailable finance rendered incorrectly')
    }
    return `charts=${charts}, rows=${rows}, animation=${anim}`
  })

  await e2e('03 B4.3 Риски: severity/evidence/источник/дата, без AI-текста, пустые риски явно', async (page) => {
    await open(page, '7017099270')
    const text = await txt(page.locator('#risks'))
    for (const needle of [
      'Факторов риска', 'Высокий', 'Средний', 'Низкий',
      'Есть задолженность по налогам и сборам',
      '4 250 000', '2026-12-15', 'Источник:',
      'Среднесписочная численность', '7',
    ]) {
      if (!text.includes(needle)) throw new Error(`risks missing: ${needle}`)
    }
    for (const banned of ['вероятно', 'указывает на', 'Главное о компании', 'свидетельствует о']) {
      if (text.toLowerCase().includes(banned.toLowerCase())) throw new Error(`AI narrative found: ${banned}`)
    }
    const evidenceDt = await page.locator('#risks .prs__evidence-row dt').count()
    if (evidenceDt < 3) throw new Error(`risk evidence rows missing: ${evidenceDt}`)
    const riskCount = await page.locator('#risks .prs__item').count()
    if (riskCount !== 3) throw new Error(`expected 3 risks, got ${riskCount}`)

    await open(page, '7017097811')
    const clean = await txt(page.locator('#risks'))
    if (!clean.includes('Рисков не выявлено')) throw new Error('empty risks must be explicit')
    return `risks=${riskCount}, evidenceRows=${evidenceDt}`
  })

  await e2e('04 B4.4 Суды/ФССП/банкротство/проверки: сводки, фильтры, одна таблица, ссылки', async (page) => {
    await open(page, '7721581040')

    const courtsText = await txt(page.locator('#courts'))
    for (const needle of ['Дел всего', '2', 'Ответчик', 'Истец', '1 790 000', 'А40-123456/2024', 'Проиграно']) {
      if (!courtsText.includes(needle)) throw new Error(`courts missing: ${needle}`)
    }
    const courtTables = await page.locator('#courts table').count()
    if (courtTables !== 1) throw new Error(`courts must render one compact table, got ${courtTables}`)
    const caseLink = await page.locator('#courts a[href*="kad.arbitr.ru"]').count()
    if (!caseLink) throw new Error('court case source link missing')
    const rowsAll = await page.locator('#courts table tbody tr').count()
    if (rowsAll !== 2) throw new Error(`courts rows all=${rowsAll}`)
    await page.locator('#courts .b4-chip', { hasText: 'Ответчик' }).click()
    await page.waitForTimeout(100)
    const rowsDefendant = await page.locator('#courts table tbody tr').count()
    if (rowsDefendant !== 1) throw new Error(`courts filter defendant rows=${rowsDefendant}`)
    const pressed = await page.locator('#courts .b4-chip', { hasText: 'Ответчик' }).getAttribute('aria-pressed')
    if (pressed !== 'true') throw new Error('courts filter aria-pressed missing')
    const found = await txt(page.locator('#courts .pcs__found'))
    if (!found.includes('1')) throw new Error(`courts filter status not updated: ${found}`)

    const fsspText = await txt(page.locator('#fssp'))
    for (const needle of ['Производств', '120 000', '12345/24/77001-ИП', 'Взыскание задолженности']) {
      if (!fsspText.includes(needle)) throw new Error(`fssp missing: ${needle}`)
    }
    const fsspRows = await page.locator('#fssp table tbody tr').count()
    if (fsspRows !== 1) throw new Error(`fssp rows=${fsspRows}`)

    const bankruptcyText = await txt(page.locator('#bankruptcy'))
    if (!bankruptcyText.includes('Сообщений о банкротстве не найдено')) throw new Error('bankruptcy empty state missing')

    const inspectionsText = await txt(page.locator('#inspections'))
    for (const needle of ['Проверок всего', 'Государственная инспекция труда', 'Внеплановая', 'Нарушения выявлены']) {
      if (!inspectionsText.includes(needle)) throw new Error(`inspections missing: ${needle}`)
    }
    const inspectionRows = await page.locator('#inspections table tbody tr').count()
    if (inspectionRows !== 1) throw new Error(`inspections rows=${inspectionRows}`)

    // пагинация на длинном списке (тестовое расширение ответа в браузере, фикстуры не меняются)
    await page.route('**/api/v1/party/check?inn=7017098759*', async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      const baseItems = json.data.sections.courts.data.items
      const extra = []
      for (let i = 0; i < 5; i++) {
        extra.push({ ...baseItems[0], case_no: `ТЕСТ-${i + 1}`, url: `https://kad.arbitr.ru/Card/test-${i + 1}` })
      }
      json.data.sections.courts.data.items = [...baseItems, ...extra]
      json.data.sections.courts.data.summary.total = json.data.sections.courts.data.items.length
      await route.fulfill({ response, json })
    })
    await open(page, '7017098759')
    const pager = await page.locator('#courts .pp').count()
    if (!pager) throw new Error('courts pager missing for long list')
    const page1Rows = await page.locator('#courts table tbody tr').count()
    if (page1Rows !== 5) throw new Error(`pagination page size expected 5, got ${page1Rows}`)
    await page.locator('#courts .pp__btn', { hasText: 'Вперёд' }).click()
    await page.waitForTimeout(100)
    const page2Text = await txt(page.locator('#courts table tbody'))
    if (!page2Text.includes('ТЕСТ-')) throw new Error('pagination next page rows missing')
    return `courtsRows=${rowsAll}->${rowsDefendant}, fssp=${fsspRows}, inspections=${inspectionRows}, pager=${pager}`
  })

  await e2e('05 B4.5 Госзакупки/РНП/ЦБ/лицензии/Росстат/реестры/связи/история', async (page) => {
    await open(page, '7721581040')
    const contracts = await txt(page.locator('#contracts'))
    for (const needle of ['Контрактов', '8 700 000', 'Как поставщик', '5 200 000', 'Как заказчик', '3 500 000', '0173100000124000001', 'ФГУП «Почта России»']) {
      if (!contracts.includes(needle)) throw new Error(`contracts missing: ${needle}`)
    }
    await page.locator('#contracts .b4-chip', { hasText: 'Поставщик' }).click()
    await page.waitForTimeout(100)
    const contractRows = await page.locator('#contracts table tbody tr').count()
    if (contractRows !== 1) throw new Error(`contracts supplier rows=${contractRows}`)

    const rnp = await txt(page.locator('#rnp'))
    if (!rnp.includes('В РНП не значится')) throw new Error('rnp status missing')

    const licenses = await txt(page.locator('#licenses'))
    for (const needle of ['ПАО Сбербанк', '044525225', 'Warning-list ЦБ РФ', 'Не обнаружено', 'Л041-01162-77/0000001', 'Роскомнадзор', 'Действует']) {
      if (!licenses.includes(needle)) throw new Error(`licenses/cbr missing: ${needle}`)
    }

    const rosstat = await txt(page.locator('#rosstat'))
    for (const needle of ['ОКПО', '12345678', 'ОКФС', 'Частная собственность', 'ОКОПФ', 'Общества с ограниченной ответственностью']) {
      if (!rosstat.includes(needle)) throw new Error(`rosstat missing decoded code: ${needle}`)
    }
    if (/^\s*16\s*$/m.test(rosstat) || /^\s*12300\s*$/m.test(rosstat)) throw new Error('rosstat raw code without decoded name')

    for (const [id, needle] of [
      ['registries', 'Записей в прочих реестрах не найдено'],
      ['relations', 'Связей не найдено'],
      ['events', 'Событий не найдено'],
    ]) {
      const text = await txt(page.locator(`#${id}`))
      if (!text.includes(needle)) throw new Error(`${id} empty state missing: ${needle}`)
    }

    // долги/налоги/ССЧР
    await open(page, '7017099270')
    const taxes = await txt(page.locator('#taxes'))
    if (!taxes.includes('Начислено налогов') || !taxes.includes('Налоговые режимы')) throw new Error('taxes details missing')
    const headcount = await txt(page.locator('#taxes'))
    if (!headcount.includes('Среднесписочная численность')) throw new Error('headcount details missing')
    const debt = await txt(page.locator('#taxes'))
    if (!debt.includes('Задолженность')) throw new Error('debt details missing')
    return 'contracts/rnp/cbr/licenses/rosstat/registries/relations/events ok'
  })

  await e2e('06 free: PRO-секции locked+preview, платные данные и графики отсутствуют в DOM', async (page) => {
    await withPlan(page, 'free')
    await open(page, '7721581040')
    const text = await txt(page.locator('body'))
    for (const paid of ['273 627 000', '1 790 000', 'А40-123456/2024', '8 700 000', 'ПАО Сбербанк']) {
      if (text.includes(paid)) throw new Error(`free DOM leaked paid data: ${paid}`)
    }
    const charts = await page.locator('.pr-section svg[role="img"]').count()
    if (charts) throw new Error(`free DOM rendered paid chart(s): ${charts}`)
    const previews = await page.locator('.pc-paywall__preview').count()
    if (previews < 10) throw new Error(`free locked previews missing: ${previews}`)
    const proSections = await page.locator('.pr-section .ds-status__text', { hasText: /^PRO$/ }).count()
    if (proSections < 10) throw new Error(`free locked PRO sections=${proSections}`)
    return `lockedSections=${proSections}, previews=${previews}, charts=0`
  })

  await e2e('07 mobile 375: таблицы скроллятся внутри контейнера, страница без overflow', async (page) => {
    await page.setViewportSize({ width: 375, height: 844 })
    await open(page, '7721581040')
    const info = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      wraps: Array.from(document.querySelectorAll('.b4-table-wrap')).map(el => ({
        overflowX: getComputedStyle(el).overflowX,
        fits: el.scrollWidth <= el.clientWidth + 1,
      })),
      tables: document.querySelectorAll('.b4-table').length,
    }))
    if (info.overflow) throw new Error('horizontal overflow at 375')
    if (!info.tables) throw new Error('no tables rendered')
    for (const wrap of info.wraps) {
      if (!['auto', 'scroll'].includes(wrap.overflowX)) throw new Error(`table wrap overflowX=${wrap.overflowX}`)
    }
    return `tables=${info.tables}, wraps=${info.wraps.length}, overflow=false`
  })

  await e2e('08 провенанс и ссылки на источники у всех секций с данными', async (page) => {
    await open(page, '7721581040')
    const dataSections = page.locator('.pr-section')
    const count = await dataSections.count()
    let withSource = 0
    for (let i = 0; i < count; i++) {
      const section = dataSections.nth(i)
      const state = (await section.locator(':scope > .pr-section__head .ds-status__text').innerText()).trim()
      if (state !== 'Есть данные') continue
      const badges = await section.locator('.ds-source').count()
      if (!badges) throw new Error(`section without provenance badge: ${await section.getAttribute('id')}`)
      withSource++
    }
    if (withSource < 10) throw new Error(`too few data sections with provenance: ${withSource}`)
    const sourceLinks = await page.locator('.pr-block__source-link').count()
    if (sourceLinks < 10) throw new Error(`source links missing: ${sourceLinks}`)
    return `sectionsWithSource=${withSource}, sourceLinks=${sourceLinks}`
  })

  summary.e2e = e2eResults
  summary.checks = {
    e2ePassed: e2eResults.filter(r => r.ok).length,
    e2eTotal: e2eResults.length,
    axeChecks: summary.axe.length,
    axeSeriousCritical: summary.axe.filter(a => a.seriousCritical > 0).length,
    overflowStates: summary.metrics.filter(m => m.horizontalOverflow).map(m => `${m.state}@${m.viewport}`),
    exportRequests: summary.metrics.reduce((sum, m) => sum + m.exportRequests, 0),
    exportControls: summary.metrics.reduce((sum, m) => sum + m.exportControls.length, 0),
    maxCls: Math.max(...summary.metrics.map(m => m.cls)),
  }

  const metrics = {
    generatedAt: summary.generatedAt,
    base: summary.base,
    metrics: summary.metrics,
    checks: summary.checks,
  }
  await writeFile(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2))
  await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(summary, null, 2))

  console.log(`E2E: ${summary.checks.e2ePassed}/${summary.checks.e2eTotal} passed`)
  console.log(`Axe checks: ${summary.checks.axeChecks}, serious/critical: ${summary.checks.axeSeriousCritical}`)
  console.log(`Overflow: ${summary.checks.overflowStates.length ? summary.checks.overflowStates.join(', ') : 'none'}`)
  console.log(`Export controls: ${summary.checks.exportControls}, export requests: ${summary.checks.exportRequests}`)
  console.log(`Max CLS: ${summary.checks.maxCls}`)

  const failed = summary.checks.e2ePassed !== summary.checks.e2eTotal
    || summary.checks.axeSeriousCritical > 0
    || summary.checks.overflowStates.length > 0
    || summary.checks.exportControls > 0
    || summary.checks.exportRequests > 0
    || summary.checks.maxCls > 0.1
  if (failed) {
    console.error('AUDIT_FAILED')
    process.exitCode = 1
  } else {
    console.log('AUDIT_OK')
  }
} finally {
  await browser.close()
}
