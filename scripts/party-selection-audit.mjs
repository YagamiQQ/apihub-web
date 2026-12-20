#!/usr/bin/env node
/**
 * Playwright-проверка страницы «Подбор компаний» (/companies) с точной панелью фильтров Rusprofile.
 * Требует запущенные selection-mock (4011) и web (3010) с NUXT_GATEWAY_BASE=http://127.0.0.1:4011.
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3010 OUT_DIR=openspec/changes/party-company-selection/evidence \
 *     node scripts/party-selection-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3010').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || 'openspec/changes/party-company-selection/evidence'
const shotDir = path.join(outDir, 'screenshots')
await mkdir(shotDir, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '1024', width: 1024, height: 900 },
  { name: '390', width: 390, height: 844 },
]

const report = {
  base,
  generatedAt: new Date().toISOString(),
  checks: {},
  console: [],
  pageErrors: [],
  axe: {},
  screenshots: [],
  functional: {},
  criticalFailures: [],
}

function critical(cond, message) {
  if (!cond) report.criticalFailures.push(message)
}

function assertNoApiNotFound(html, label) {
  critical(!/API не найден/i.test(String(html || '')),
    `A12 ${label}: HTTP 200 with "API не найден" must fail the check`)
}

function isExternal(url) {
  try {
    const u = new URL(url)
    return !['127.0.0.1', 'localhost'].includes(u.hostname)
  } catch {
    return false
  }
}

async function newPage(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: 'reduce' })
  await context.route('**/*', (route) => {
    if (isExternal(route.request().url())) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push({ url: page.url(), text: msg.text() })
  })
  page.on('pageerror', (err) => {
    errors.push({ url: page.url(), text: `pageerror: ${err.message}` })
  })
  return { context, page, errors }
}

async function waitResults(page, min = 1) {
  await page.waitForFunction((n) => {
    const items = document.querySelectorAll('.cs-list__item').length
    const empty = !!document.querySelector('.ds-empty')
    const error = !!document.querySelector('.ds-error')
    const loading = !!document.querySelector('.cs-skeleton')
    return !loading && (items >= n || empty || error)
  }, min, { timeout: 15000 })
  await page.waitForTimeout(100)
}

async function waitResponse(page, action) {
  const [resp] = await Promise.all([
    page.waitForResponse(r => r.url().includes('/api/v1/party/selection') && r.request().method() === 'GET', { timeout: 15000 }),
    action(),
  ])
  return resp
}

async function applyDesktopFilters(page) {
  const done = page.locator('dialog[open] .csf__tree-done')
  if (await done.count()) await done.click()
  const resp = await waitResponse(page, () => page.click('.cs-sidebar button[type="submit"]'))
  await waitResults(page, 0)
  return decodeURIComponent(resp.url())
}

async function metrics(page) {
  return await page.evaluate(() => {
    const smallTargets = Array.from(document.querySelectorAll('.cs-page button, .cs-page a, .cs-page input, .cs-page select, .cs-drawer button, .cs-drawer input, .cs-drawer select'))
      .filter((el) => {
        let target = el
        if (el.matches('input[type="checkbox"]')) {
          const label = el.closest('label')
          if (label) target = label
          else return false
        }
        const r = target.getBoundingClientRect()
        const style = getComputedStyle(target)
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && (r.height < 43.5 || r.width < 43.5)
      })
      .map(el => ({ tag: el.tagName, cls: String(el.className).slice(0, 60), text: (el.textContent || '').trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
    return {
      path: location.pathname + location.search,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      h1: Array.from(document.querySelectorAll('h1')).map(el => (el.textContent || '').trim()),
      cards: document.querySelectorAll('.csc').length,
      summary: document.querySelector('.cs-toolbar__summary')?.textContent?.trim(),
      chips: Array.from(document.querySelectorAll('.cs-chip')).map(el => el.textContent.replace(/\s+/g, ' ').trim()),
      filterHeadings: Array.from(document.querySelectorAll('.cs-sidebar .csf__group-head, .cs-sidebar .csf__block-title'))
        .map(el => el.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean),
      disabledInputs: document.querySelectorAll('.cs-sidebar .csf__input:disabled').length,
      disabledCheckboxes: document.querySelectorAll('.cs-sidebar .csf__checkbox:disabled').length,
      smallTargets,
    }
  })
}

async function runAxe(page, name) {
  await page.addScriptTag({ content: axeSource })
  const result = await page.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      // target-size flags controls clipped at the viewport edge as "partially obscured";
      // touch target sizes are measured separately in `metrics().smallTargets`.
      rules: { 'target-size': { enabled: false } },
    })
  })
  const serious = result.violations.filter(v => ['serious', 'critical'].includes(v.impact))
  report.axe[name] = {
    violations: result.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })),
    seriousCritical: serious.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => ({ target: n.target, html: n.html, summary: n.failureSummary })) })),
  }
  return serious
}

async function openSection(page, prefix, name) {
  const btn = page.locator(`#${prefix}-legend-${name}`)
  const expanded = await btn.getAttribute('aria-expanded')
  if (expanded !== 'true') await btn.click()
  await page.waitForTimeout(80)
}

const browser = await chromium.launch()
try {
  // 1. Views + axe + console + overflow
  for (const viewport of VIEWPORTS) {
    const { context, page, errors } = await newPage(browser, viewport)
    await page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
    await waitResults(page, 1)
    const file = path.join(shotDir, `companies-${viewport.name}.png`)
    await page.screenshot({ path: file, fullPage: false })
    report.screenshots.push(path.relative(process.cwd(), file))

    const m = await metrics(page)
    const serious = await runAxe(page, `default-${viewport.name}`)
    const html = await page.content()
    assertNoApiNotFound(html, `/companies ${viewport.name}`)
    critical(!m.overflow, `A10 ${viewport.name}: horizontal overflow on /companies`)
    critical(await page.locator('a[href^="/docs"], a[href^="/products/find-party"]').count() === 0,
      `A12 ${viewport.name}: developer documentation links remain in page navigation`)
    critical(await page.locator('.psp--visible').count() === 0,
      `A10 ${viewport.name}: sticky paywall overlay visible on /companies`)
    report.checks[`viewport-${viewport.name}`] = {
      ...m,
      consoleErrors: errors.length,
      axeSeriousCritical: serious.length,
    }
    report.console.push(...errors)

    // A7: полный код ОКВЭД с двумя точками должен приниматься подбором на обеих ширинах.
    const okvedRespPromise = page.waitForResponse(
      r => r.url().includes('/api/v1/party/selection') && r.url().includes('okved=29.10.5'),
      { timeout: 10000 },
    ).catch(() => null)
    await page.goto(`${base}/companies?okved=29.10.5`, { waitUntil: 'domcontentloaded' })
    const okvedResp = await okvedRespPromise
    await waitResults(page, 0)
    critical(Boolean(okvedResp) && okvedResp.status() === 200,
      `A7 ${viewport.name}: okved=29.10.5 selection expected HTTP 200, got ${okvedResp ? okvedResp.status() : 'no request'}`)
    critical((await page.locator('.ds-error').count()) === 0,
      `A7 ${viewport.name}: okved=29.10.5 renders error state`)
    await context.close()
  }

  // 2. Functional flow on desktop
  const desktop = { width: 1440, height: 1000 }
  const { context, page, errors } = await newPage(browser, desktop)
  await page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(page, 1)

  const initial = await metrics(page)
  report.functional.initial = {
    cards: initial.cards,
    summary: initial.summary,
    chips: initial.chips,
    filterHeadings: initial.filterHeadings,
    disabledInputs: initial.disabledInputs,
    disabledCheckboxes: initial.disabledCheckboxes,
    activeStatusChecked: await page.locator('#cs-desktop-status-active').isChecked(),
    okvedStrictCheckedDefault: null,
  }

  // Structure: section order / labels / disabled filters
  const structure = await page.evaluate(() => {
    const aside = document.querySelector('.cs-sidebar')
    const checks = (sel) => Array.from(aside.querySelectorAll(sel)).map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
    const legendBtns = Array.from(aside.querySelectorAll('.csf__group-head')).map(el => ({ text: (el.textContent || '').replace(/\s+/g, ' ').trim(), expanded: el.getAttribute('aria-expanded') }))
    const blocks = Array.from(aside.querySelectorAll('.csf__block-title')).map(el => (el.textContent || '').trim())
    return {
      title: aside.querySelector('.csf__title')?.textContent?.trim(),
      switchTitle: aside.querySelector('.csf__switch-title')?.textContent?.trim(),
      legendButtons: legendBtns,
      blockTitles: blocks,
      statuses: Array.from(aside.querySelectorAll('[id^="cs-desktop-status-"]')).map(el => el.closest('label')?.textContent?.replace(/\s+/g, ' ').trim()),
      msp: Array.from(aside.querySelectorAll('[id^="cs-desktop-msp-"]')).map(el => el.closest('label')?.textContent?.replace(/\s+/g, ' ').trim()),
      contacts: Array.from(aside.querySelectorAll('[id^="cs-desktop-contact-"]')).map(el => el.closest('label')?.textContent?.replace(/\s+/g, ' ').trim()),
      disabledNotes: Array.from(aside.querySelectorAll('.csf__note')).map(el => el.textContent.replace(/\s+/g, ' ').trim()),
      disabledInputs: aside.querySelectorAll('.csf__input:disabled').length,
      disabledCheckboxes: aside.querySelectorAll('.csf__checkbox:disabled').length,
      okvedPlaceholder: aside.querySelector('#cs-desktop-okved-q')?.getAttribute('placeholder'),
      regionPlaceholder: aside.querySelector('#cs-desktop-region-q')?.getAttribute('placeholder'),
      okopfPlaceholder: aside.querySelector('#cs-desktop-okopf-q')?.getAttribute('placeholder'),
      okvedStrictLabel: aside.querySelector('#cs-desktop-okved-scope')?.closest('label')?.textContent?.replace(/\s+/g, ' ').trim(),
      bfoLabel: aside.querySelector('#cs-desktop-has-bfo')?.closest('label')?.textContent?.replace(/\s+/g, ' ').trim(),
      actions: Array.from(aside.querySelectorAll('.csf__actions button')).map(el => (el.textContent || '').trim()),
      checkLabels: checks('.csf__check-label'),
      codeCounts: { okved: aside.querySelectorAll('[id^="cs-desktop-okved-"].stree__checkbox, [id*="cs-desktop-okved-"]').length },
    }
  })
  report.functional.structure = structure

  // Только выбранные: скрывает невыбранные секции (остаётся Статус)
  const beforeOnlySelected = await page.locator('.cs-sidebar .csf__group').count()
  await page.locator('.cs-sidebar .csf__switch').click()
  await page.waitForTimeout(150)
  const afterOnlySelected = await page.locator('.cs-sidebar .csf__group').count()
  await page.locator('.cs-sidebar .csf__switch').click()
  await page.waitForTimeout(150)
  report.functional.onlySelected = {
    before: beforeOnlySelected,
    after: afterOnlySelected,
    hidesUnselected: afterOnlySelected < beforeOnlySelected,
    statusStillVisible: await page.locator('#cs-desktop-legend-status').isVisible(),
  }

  // OKVED tree: open, roots 21 A–U, expand A, strict default checked
  await openSection(page, 'cs-desktop', 'okved')
  const okvedRoots = await page.locator('#cs-desktop-body-okved .stree > .stree__item > .stree__row').evaluateAll(rows => rows.map(row => ({
    code: row.querySelector('.stree__code')?.textContent?.trim() || '',
    name: row.querySelector('.stree__name')?.textContent?.trim() || '',
  })))
  const okvedStrictChecked = await page.locator('#cs-desktop-okved-scope').isChecked()
  await page.locator('#cs-desktop-body-okved .stree > .stree__item').first().locator('.stree__toggle').click()
  await page.waitForTimeout(150)
  const okvedAChildren = await page.locator('#cs-desktop-body-okved .stree > .stree__item').first().locator('ul.stree > .stree__item').count()
  report.functional.initial.okvedStrictCheckedDefault = okvedStrictChecked
  report.functional.okvedTree = {
    roots: okvedRoots.length,
    first: okvedRoots[0],
    last: okvedRoots[okvedRoots.length - 1],
    codes: okvedRoots.map(r => r.code),
    aExpandedChildren: okvedAChildren,
    strictCheckedDefault: okvedStrictChecked,
    strictLabel: structure.okvedStrictLabel,
    placeholder: structure.okvedPlaceholder,
  }
  critical(okvedAChildren > 0 && !await page.locator('dialog .stree__code').count(), '12.1: expected named OKVED branches without codes')
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const sticky = document.querySelector('.cs-sidebar__sticky')
    if (sticky) sticky.scrollTop = 0
  })
  await page.waitForTimeout(120)
  const okvedShot = path.join(shotDir, 'companies-filters-okved-1440.png')
  await page.screenshot({ path: okvedShot, fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), okvedShot))
  const panelShot = path.join(shotDir, 'companies-panel-okved-1440.png')
  await page.locator('.cs-sidebar__sticky').screenshot({ path: panelShot })
  report.screenshots.push(path.relative(process.cwd(), panelShot))

  // OKVED: select section J, apply -> request params okved=J, okved_sections=J, okved_scope=main, okved_strict=true
  await page.locator('#cs-desktop-okved-J').check()
  const okvedRespUrl = await applyDesktopFilters(page)
  const okvedAfter = await metrics(page)
  const okvedCardsNames = await page.locator('.csc__title').allInnerTexts()
  report.functional.okvedApply = {
    requestUrl: okvedRespUrl,
    hasOkvedJ: okvedRespUrl.includes('okved=J') && okvedRespUrl.includes('okved_sections=J'),
    hasStrictMain: okvedRespUrl.includes('okved_scope=main') && okvedRespUrl.includes('okved_strict=true'),
    url: decodeURIComponent(page.url()),
    chips: okvedAfter.chips,
    cards: okvedAfter.cards,
    summary: okvedAfter.summary,
    firstNames: okvedCardsNames.slice(0, 3),
  }

  // OKVED: uncheck strict -> scope=any
  await openSection(page, 'cs-desktop', 'okved')
  await page.locator('#cs-desktop-okved-scope').uncheck()
  const okvedAnyUrl = await applyDesktopFilters(page)
  report.functional.okvedScopeAny = {
    requestUrl: okvedAnyUrl,
    hasAny: okvedAnyUrl.includes('okved_scope=any') && okvedAnyUrl.includes('okved_strict=false'),
    cards: await page.locator('.cs-list__item').count(),
  }

  // OKVED search "62" -> okved_q
  await openSection(page, 'cs-desktop', 'okved')
  await page.locator('#cs-desktop-okved-J').uncheck()
  await page.locator('#cs-desktop-okved-scope').check()
  await page.locator('#cs-desktop-okved-q').fill('62')
  const okvedQUrl = await applyDesktopFilters(page)
  report.functional.okvedSearch = {
    requestUrl: okvedQUrl,
    hasOkvedQ: okvedQUrl.includes('okved_q=62'),
    cards: await page.locator('.cs-list__item').count(),
    firstNames: (await page.locator('.csc__title').allInnerTexts()).slice(0, 3),
  }

  // Reset
  const resetResp = await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)
  const resetMetrics = await metrics(page)
  report.functional.reset = {
    url: decodeURIComponent(page.url()),
    requestUrl: decodeURIComponent(resetResp.url()),
    chips: resetMetrics.chips,
    cards: resetMetrics.cards,
    statusActiveChecked: await page.locator('#cs-desktop-status-active').isChecked(),
    onlyDefaultStatus: decodeURIComponent(resetResp.url()).includes('status=ACTIVE') && !decodeURIComponent(resetResp.url()).includes('okved'),
  }

  // Status: multi checkboxes (Действующая + Ликвидированная)
  await openSection(page, 'cs-desktop', 'status')
  await page.locator('#cs-desktop-status-liquidated').check()
  const statusRespUrl = await applyDesktopFilters(page)
  report.functional.status = {
    requestUrl: statusRespUrl,
    hasMulti: statusRespUrl.includes('status=ACTIVE,LIQUIDATED') || statusRespUrl.includes('status=LIQUIDATED,ACTIVE'),
    cards: await page.locator('.cs-list__item').count(),
    names: await page.locator('.csc__title').allInnerTexts(),
    chips: (await metrics(page)).chips,
  }
  // only Liquidated
  await page.locator('#cs-desktop-status-active').uncheck()
  const statusResp2 = await applyDesktopFilters(page)
  report.functional.statusSingle = {
    requestUrl: statusResp2,
    hasLiquidated: statusResp2.includes('status=LIQUIDATED'),
    cards: await page.locator('.cs-list__item').count(),
  }
  // reset via button
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // Region: Центральный ФО -> region codes + region_districts
  await openSection(page, 'cs-desktop', 'region')
  const regionBody = page.locator('#cs-desktop-body-region')
  await regionBody.locator('label', { hasText: 'Центральный федеральный округ' }).locator('input').check()
  const regionRespUrl = await applyDesktopFilters(page)
  await openSection(page, 'cs-desktop', 'region')
  const regionState = await regionBody.locator('input[type="checkbox"]:checked').count()
  report.functional.region = {
    requestUrl: regionRespUrl,
    hasDistrict: regionRespUrl.includes('region_districts=central'),
    hasRegion77: regionRespUrl.includes('77'),
    cards: await page.locator('.cs-list__item').count(),
    checked: regionState,
    chips: (await metrics(page)).chips,
    url: decodeURIComponent(page.url()),
  }
  // region search filter
  await regionBody.locator('#cs-desktop-region-q').fill('Моск')
  await page.waitForTimeout(150)
  report.functional.region.searchResults = await regionBody.locator('.stree__name').allInnerTexts()
  await regionBody.locator('#cs-desktop-region-q').fill('')
  await page.keyboard.press('Escape')
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // MSP: Микро
  await openSection(page, 'cs-desktop', 'msp')
  await page.locator('#cs-desktop-msp-micro').check()
  const mspRespUrl = await applyDesktopFilters(page)
  report.functional.msp = {
    requestUrl: mspRespUrl,
    hasCategories: mspRespUrl.includes('categories=MICRO'),
    hasIsMsp: mspRespUrl.includes('is_msp=true'),
    cards: await page.locator('.cs-list__item').count(),
    chips: (await metrics(page)).chips,
  }
  // MSP: Не входит
  await page.locator('#cs-desktop-msp-micro').uncheck()
  await page.locator('#cs-desktop-msp-none').check()
  const mspNoneUrl = await applyDesktopFilters(page)
  report.functional.mspNone = {
    requestUrl: mspNoneUrl,
    hasCategories: mspNoneUrl.includes('categories=NONE'),
    hasIsMspFalse: mspNoneUrl.includes('is_msp=false'),
    cards: await page.locator('.cs-list__item').count(),
  }
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // OKOPF: ООО
  await openSection(page, 'cs-desktop', 'okopf')
  const okopfBody = page.locator('#cs-desktop-body-okopf')
  const expandOkopf = async (name) => {
    const toggle = okopfBody.locator(`.stree__toggle[aria-label="Развернуть: ${name}"]`).first()
    if (await toggle.count()) await toggle.click()
    await page.waitForTimeout(150)
  }
  await expandOkopf('Коммерческие корпоративные организации')
  await expandOkopf('Хозяйственные общества')
  await okopfBody.locator('label', { hasText: 'ООО — Общества с ограниченной ответственностью' }).locator('input').check()
  const okopfRespUrl = await applyDesktopFilters(page)
  const okopfNames = await page.locator('.csc__title').allInnerTexts()
  report.functional.okopf = {
    requestUrl: okopfRespUrl,
    hasOkopf: okopfRespUrl.includes('okopf=12165,12300'),
    hasOpf: okopfRespUrl.includes('opf=ООО'),
    cards: await page.locator('.cs-list__item').count(),
    allOoo: okopfNames.length > 0 && okopfNames.every(n => n.startsWith('ООО')),
    chips: (await metrics(page)).chips,
  }
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // Contacts: Телефон
  await openSection(page, 'cs-desktop', 'contacts')
  await page.locator('#cs-desktop-contact-phone').check()
  const contactsUrl = await applyDesktopFilters(page)
  report.functional.contacts = {
    requestUrl: contactsUrl,
    hasPhone: contactsUrl.includes('has_phone=true'),
    cards: await page.locator('.cs-list__item').count(),
  }
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // Finance: Бухотчётность + Выручка от + Прибыль от
  await openSection(page, 'cs-desktop', 'bfo')
  await page.locator('#cs-desktop-has-bfo').check()
  await openSection(page, 'cs-desktop', 'revenue')
  await page.locator('#cs-desktop-revenue_from').fill('100000000')
  await openSection(page, 'cs-desktop', 'profit')
  await page.locator('#cs-desktop-profit_from').fill('1000000')
  await openSection(page, 'cs-desktop', 'employees')
  await page.locator('#cs-desktop-employees_from').fill('20')
  const financeUrl = await applyDesktopFilters(page)
  report.functional.finance = {
    requestUrl: financeUrl,
    hasBfo: financeUrl.includes('has_bfo=true') && financeUrl.includes('revenue_year=2025'),
    hasRevenue: financeUrl.includes('revenue_from=100000000'),
    hasProfit: financeUrl.includes('profit_from=1000000'),
    hasEmployees: financeUrl.includes('employees_from=20'),
    cards: await page.locator('.cs-list__item').count(),
    chips: (await metrics(page)).chips,
  }
  await page.screenshot({ path: path.join(shotDir, 'companies-filters-applied-1440.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-filters-applied-1440.png')))
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // Date input mask
  await openSection(page, 'cs-desktop', 'date')
  await page.locator('#cs-desktop-date_from').fill('01012015')
  const dateUrl = await applyDesktopFilters(page)
  report.functional.date = {
    requestUrl: dateUrl,
    hasDateFrom: dateUrl.includes('date_from=2015-01-01'),
    value: await page.locator('#cs-desktop-date_from').inputValue(),
  }
  await waitResponse(page, () => page.click('.cs-sidebar .csf__btn--ghost'))
  await waitResults(page, 1)

  // RC1: исключённые условия не должны рекламироваться как доступные.
  for (const key of ['capital', 'value', 'procurement-count', 'procurement-sum', 'claims', 'defendant']) {
    critical(await page.locator(`#cs-desktop-legend-${key}`).count() === 0, `12.1: unsupported filter ${key}`)
  }
  report.functional.disabled = await page.evaluate(() => {
    const aside = document.querySelector('.cs-sidebar')
    return {
      disabledInputs: aside.querySelectorAll('.csf__input:disabled').length,
      disabledCheckboxes: aside.querySelectorAll('.csf__checkbox:disabled').length,
      notes: Array.from(aside.querySelectorAll('.csf__note')).map(el => el.textContent.replace(/\s+/g, ' ').trim()),
      visibleDisabled: Array.from(aside.querySelectorAll('.csf__input:disabled, .csf__checkbox:disabled')).filter(el => el.offsetParent !== null).length,
    }
  })
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    const sticky = document.querySelector('.cs-sidebar__sticky')
    if (sticky) sticky.scrollTop = sticky.scrollHeight
  })
  await page.waitForTimeout(150)
  const disabledSerious = await runAxe(page, 'desktop-disabled-open')
  report.functional.disabled.axeSeriousCritical = disabledSerious.length
  await page.screenshot({ path: path.join(shotDir, 'companies-filters-disabled-1440.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-filters-disabled-1440.png')))

  // Tabs / sort / pagination / search smoke (not broken)
  const legalResponse = page.waitForResponse(r => r.url().includes('/api/v1/party/selection'))
  await page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(page, 1)
  critical(new URL((await legalResponse).url()).searchParams.get('type') === 'LEGAL', '12.1: legal entities only')
  report.functional.tabLegal = { url: decodeURIComponent(page.url()), cards: await page.locator('.cs-list__item').count() }
  await waitResponse(page, () => page.selectOption('#cs-sort-select', 'revenue:desc'))
  await waitResults(page, 1)
  report.functional.sort = { url: decodeURIComponent(page.url()), first: (await page.locator('.csc h2').first().innerText()).trim() }
  critical(await page.locator('#cs-tab-all,#cs-tab-ip,#cs-tab-individual').count() === 0, '12.1: non-RC subject tabs')
  const beforePagination = await page.locator('.cs-list__item').count()
  report.functional.pagination = {
    cards: beforePagination,
    paginationBlocks: await page.locator('.cs-pagination').count(),
    paginationText: (await page.locator('.cs-pagination').first().innerText()).replace(/\s+/g, ' ').trim(),
    oldLoadMoreButtons: await page.locator('.cs-more__btn').count(),
  }
  await page.fill('#cs-search-input', 'Сбербанк')
  await waitResponse(page, () => page.click('.cs-search__submit'))
  await waitResults(page, 1)
  report.functional.search = { url: decodeURIComponent(page.url()), cards: await page.locator('.cs-list__item').count(), first: (await page.locator('.csc h2').first().innerText()).trim() }

  // Direct URL with filters
  const direct = `${base}/companies?status=active,liquidated&okved=J&okved_scope=any&region=d:central&categories=micro&contacts=phone&revenue_year=2025&revenue_from=1000000`
  await page.goto(direct, { waitUntil: 'domcontentloaded' })
  await waitResults(page, 0)
  const directMetrics = await metrics(page)
  await openSection(page, 'cs-desktop', 'okved')
  report.functional.directUrl = {
    url: decodeURIComponent(page.url()),
    chips: directMetrics.chips,
    statusActive: await page.locator('#cs-desktop-status-active').isChecked(),
    statusLiquidated: await page.locator('#cs-desktop-status-liquidated').isChecked(),
    okvedQ: await page.locator('#cs-desktop-okved-q').inputValue(),
    scopeChecked: await page.locator('#cs-desktop-okved-scope').isChecked(),
    chipsCount: directMetrics.chips.length,
  }
  await page.waitForTimeout(200)

  // URL back/forward smoke
  report.console.push(...errors)
  await context.close()

  // 3. Desktop 1024 sidebar hidden -> drawer? and 1024 panel screenshot collapsed? capture open drawer at 1024
  const tablet = { width: 1024, height: 900 }
  const tctx = await newPage(browser, tablet)
  const tpage = tctx.page
  await tpage.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(tpage, 1)
  await tpage.click('.cs-filters-btn')
  await tpage.waitForSelector('#cs-mobile-filters')
  await tpage.waitForTimeout(300)
  await tpage.screenshot({ path: path.join(shotDir, 'companies-filters-drawer-1024.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-filters-drawer-1024.png')))
  const tabletSerious = await runAxe(tpage, 'drawer-1024')
  const tabletOverflow = await tpage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  report.functional.tabletDrawer = { axeSeriousCritical: tabletSerious.length, overflow: tabletOverflow }
  await tctx.context.close()
  report.console.push(...tctx.errors)

  // 4. Mobile drawer flow
  const mobile = { width: 390, height: 844 }
  const mctx = await newPage(browser, mobile)
  const mpage = mctx.page
  await mpage.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(mpage, 1)
  await mpage.click('.cs-filters-btn')
  await mpage.waitForSelector('#cs-mobile-filters')
  await mpage.waitForTimeout(350)
  await mpage.screenshot({ path: path.join(shotDir, 'companies-filters-drawer-390.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-filters-drawer-390.png')))
  const drawerSerious = await runAxe(mpage, 'drawer-390')
  // choose region Центральный ФО in mobile drawer? open region and check district
  const mopen = mpage.locator('#cs-mobile-legend-region')
  if ((await mopen.getAttribute('aria-expanded')) !== 'true') await mopen.click()
  await mpage.locator('#cs-mobile-body-region label', { hasText: 'Центральный федеральный округ' }).locator('input').check()
  await mpage.locator('dialog[open] .csf__tree-done').click()
  const mobileResp = await waitResponse(mpage, () => mpage.click('#cs-mobile-filters button[type="submit"]'))
  await waitResults(mpage, 0)
  await mpage.waitForTimeout(300)
  report.functional.mobileDrawer = {
    requestUrl: decodeURIComponent(mobileResp.url()),
    url: decodeURIComponent(mpage.url()),
    drawerClosed: await mpage.locator('#cs-mobile-filters').count() === 0,
    chips: await mpage.locator('.cs-chip').count(),
    cards: await mpage.locator('.cs-list__item').count(),
    axeSeriousCritical: drawerSerious.length,
  }
  await mpage.screenshot({ path: path.join(shotDir, 'companies-mobile-applied-390.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-mobile-applied-390.png')))

  // Escape closes drawer and restores focus
  await mpage.click('.cs-filters-btn')
  await mpage.waitForSelector('#cs-mobile-filters')
  await mpage.keyboard.press('Escape')
  await mpage.waitForTimeout(350)
  report.functional.mobileDrawerEscape = {
    closed: await mpage.locator('#cs-mobile-filters').count() === 0,
    focusOnFiltersBtn: await mpage.evaluate(() => document.activeElement?.classList.contains('cs-filters-btn')),
  }
  report.console.push(...mctx.errors)
  await mctx.context.close()

  // A12: устаревшие адреса справки/каталога не должны отдавать HTTP 200 с «API не найден».
  const docsPage = await newPage(browser, desktop)
  const docsResp = await docsPage.page.goto(`${base}/docs/find-party`, { waitUntil: 'domcontentloaded' }).catch(() => null)
  if (docsResp) {
    assertNoApiNotFound(await docsPage.page.content(), `/docs/find-party`)
    report.functional.docsLegacy = { status: docsResp.status(), url: docsPage.page.url() }
  }
  report.console.push(...docsPage.errors)
  await docsPage.context.close()

  // A1–A3: status/date labels from the selection fixture stay distinct on the card list.
  const dataPage = await newPage(browser, desktop)
  await dataPage.page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(dataPage.page, 1)
  const firstCardText = (await dataPage.page.locator('.csc').first().innerText()).replace(/\s+/g, ' ')
  report.functional.cardText = {
    hasStatus: /действующ|ликвидац|банкрот|прекращ|реорган/i.test(firstCardText),
    hasMislabelledStatus: /Статус не указан/i.test(firstCardText),
    dateLabels: await dataPage.page.locator('.csc').first().locator('text=/Дата регистрации|ОГРН/').allInnerTexts().catch(() => []),
  }
  critical(report.functional.cardText.hasStatus, 'A3: first selection card has no recognizable status')
  critical(!report.functional.cardText.hasMislabelledStatus, 'A3: selection card shows "Статус не указан"')
  report.console.push(...dataPage.errors)
  await dataPage.context.close()

  // 5. Header/footer navigation check
  const nctx = await newPage(browser, desktop)
  const npage = nctx.page
  await npage.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await npage.waitForSelector('.hd')
  const headerLink = npage.locator('.hd__nav a', { hasText: /^Подбор$/ })
  report.functional.navigation = {
    headerLink: await headerLink.count(),
    href: await headerLink.first().getAttribute('href'),
  }
  assertNoApiNotFound(await npage.content(), 'home')
  await nctx.context.close()
  report.console.push(...nctx.errors)
} finally {
  await browser.close()
}

report.summary = {
  consoleErrors: report.console.length,
  pageErrors: report.pageErrors.length,
  criticalFailures: report.criticalFailures.length,
  axeSeriousCritical: Object.fromEntries(Object.entries(report.axe).map(([k, v]) => [k, v.seriousCritical.length])),
  overflow: Object.fromEntries(Object.entries(report.checks).filter(([k]) => k.startsWith('viewport-')).map(([k, v]) => [k, v.overflow])),
  smallTouchTargets: Object.fromEntries(Object.entries(report.checks).filter(([k]) => k.startsWith('viewport-')).map(([k, v]) => [k, v.smallTargets])),
}

await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report.summary, null, 2))
console.log(JSON.stringify({
  okvedTree: report.functional.okvedTree,
  okvedApply: report.functional.okvedApply,
  region: report.functional.region,
  disabled: report.functional.disabled,
  directUrl: report.functional.directUrl,
}, null, 2))
if (report.criticalFailures.length) {
  console.error('FAILED: ' + report.criticalFailures.join('; '))
  process.exit(1)
}
