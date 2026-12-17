#!/usr/bin/env node
/**
 * Playwright-проверка страницы «Подбор компаний» (/companies).
 * Требует запущенные selection-mock (4011) и web (3010) — см. README/evidence.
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

const report = { base, generatedAt: new Date().toISOString(), checks: {}, console: [], pageErrors: [], axe: {}, screenshots: [], functional: {} }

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
  await page.waitForTimeout(120)
}

async function waitResponse(page, action) {
  const [resp] = await Promise.all([
    page.waitForResponse(r => r.url().includes('/api/v1/party/selection') && r.request().method() === 'GET', { timeout: 15000 }),
    action(),
  ])
  return resp
}

async function metrics(page) {
  return await page.evaluate(() => {
    const smallTargets = Array.from(document.querySelectorAll('.cs-page button, .cs-page a, .cs-page input, .cs-page select, .cs-drawer button, .cs-drawer input, .cs-drawer select'))
      .filter((el) => {
        const r = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && (r.height < 43.5 || r.width < 43.5)
      })
      .map(el => ({ tag: el.tagName, cls: el.className, text: (el.textContent || '').trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
    return {
      path: location.pathname + location.search,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      h1: Array.from(document.querySelectorAll('h1')).map(el => (el.textContent || '').trim()),
      cards: document.querySelectorAll('.csc').length,
      tabs: Array.from(document.querySelectorAll('.cs-tab')).map(el => ({
        label: el.querySelector('.cs-tab__label')?.textContent?.trim(),
        count: el.querySelector('.cs-tab__count')?.textContent?.trim(),
        selected: el.getAttribute('aria-selected'),
      })),
      summary: document.querySelector('.cs-toolbar__summary')?.textContent?.trim(),
      chips: Array.from(document.querySelectorAll('.cs-chip')).map(el => el.textContent.replace(/\s+/g, ' ').trim()),
      unavailableDisabled: document.querySelectorAll('.csf__unavailable-btn[disabled]').length,
      smallTargets,
    }
  })
}

async function runAxe(page, name) {
  await page.addScriptTag({ content: axeSource })
  const result = await page.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    })
  })
  const serious = result.violations.filter(v => ['serious', 'critical'].includes(v.impact))
  report.axe[name] = {
    violations: result.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })),
    seriousCritical: serious.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
  }
  return serious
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
    report.checks[`viewport-${viewport.name}`] = {
      ...m,
      consoleErrors: errors.length,
      axeSeriousCritical: serious.length,
    }
    report.console.push(...errors)
    await context.close()
  }

  // 2. Functional flow on desktop
  const desktop = { width: 1440, height: 1000 }
  const { context, page, errors } = await newPage(browser, desktop)
  await page.goto(`${base}/companies`, { waitUntil: 'domcontentloaded' })
  await waitResults(page, 1)

  const initial = await metrics(page)
  report.functional.initial = { tabs: initial.tabs, cards: initial.cards, summary: initial.summary, unavailableDisabled: initial.unavailableDisabled }

  // Tabs: Юрлица
  await waitResponse(page, () => page.click('#cs-tab-legal'))
  await waitResults(page, 1)
  report.functional.tabLegal = {
    url: page.url(),
    selected: await page.getAttribute('#cs-tab-legal', 'aria-selected'),
    summary: (await page.locator('.cs-toolbar__summary').innerText()).trim(),
    cards: await page.locator('.cs-list__item').count(),
  }

  // Tab IP
  await waitResponse(page, () => page.click('#cs-tab-ip'))
  await waitResults(page, 1)
  report.functional.tabIp = {
    url: page.url(),
    cards: await page.locator('.cs-list__item').count(),
  }
  await waitResponse(page, () => page.click('#cs-tab-all'))
  await waitResults(page, 1)

  // Sorting
  await waitResponse(page, () => page.selectOption('#cs-sort-select', 'name:asc'))
  await waitResults(page, 1)
  const sortedNames = await page.locator('.csc__title').allInnerTexts()
  report.functional.sort = {
    url: page.url(),
    first: sortedNames[0],
    sortedAsc: sortedNames.every((v, i, arr) => i === 0 || arr[i - 1].localeCompare(v, 'ru') <= 0),
  }

  // Apply filters: region 70 + okved 62 + status active
  await page.selectOption('#cs-desktop-region', '70')
  await page.fill('#cs-desktop-okved', '62')
  await page.selectOption('#cs-desktop-status', 'active')
  await waitResponse(page, () => page.click('.cs-sidebar button[type="submit"]'))
  await waitResults(page, 1)
  const filtered = await metrics(page)
  const filteredNames = await page.locator('.csc__title').allInnerTexts()
  report.functional.filters = {
    url: decodeURIComponent(page.url()),
    chips: filtered.chips,
    cards: filtered.cards,
    names: filteredNames,
    summary: filtered.summary,
    hasQuery: page.url().includes('region=70') && page.url().includes('okved=62') && page.url().includes('status=active'),
  }
  await page.screenshot({ path: path.join(shotDir, 'companies-filters-applied-1440.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-filters-applied-1440.png')))

  // Remove chip via keyboard/click
  await waitResponse(page, () => page.click('.cs-chip'))
  await waitResults(page, 1)
  report.functional.chipRemoved = { url: decodeURIComponent(page.url()), chips: await page.locator('.cs-chip').count() }

  // Reset all
  await waitResponse(page, () => page.click('.cs-chips__reset'))
  await waitResults(page, 1)
  report.functional.reset = { url: decodeURIComponent(page.url()), chips: await page.locator('.cs-chip').count(), cards: await page.locator('.cs-list__item').count() }

  // Pagination: Показать ещё
  const beforeMore = await page.locator('.cs-list__item').count()
  await waitResponse(page, () => page.click('.cs-more__btn'))
  await waitResults(page, 21)
  const afterMore = await page.locator('.cs-list__item').count()
  const moreCount = (await page.locator('.cs-more__count').innerText()).trim()
  report.functional.pagination = { beforeMore, afterMore, moreCount, hasMoreButton: await page.locator('.cs-more__btn').count() > 0 }

  // Search
  await page.fill('#cs-search-input', 'Сбербанк')
  await waitResponse(page, () => page.click('.cs-search__submit'))
  await waitResults(page, 1)
  report.functional.search = {
    url: decodeURIComponent(page.url()),
    cards: await page.locator('.cs-list__item').count(),
    first: await page.locator('.csc__title').first().innerText(),
  }

  // Empty state
  await page.fill('#cs-search-input', 'zzzz-нет-такой-компании')
  await waitResponse(page, () => page.click('.cs-search__submit'))
  await page.waitForSelector('.ds-empty', { timeout: 10000 })
  await page.screenshot({ path: path.join(shotDir, 'companies-empty-1440.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-empty-1440.png')))
  const emptySerious = await runAxe(page, 'empty-1440')
  report.functional.empty = {
    url: decodeURIComponent(page.url()),
    title: (await page.locator('.ds-empty__title').innerText()).trim(),
    axeSeriousCritical: emptySerious.length,
  }

  // Back/forward URL sync: go back to search result
  await page.goBack()
  await waitResults(page, 1)
  report.functional.urlBack = {
    url: decodeURIComponent(page.url()),
    input: await page.inputValue('#cs-search-input'),
    cards: await page.locator('.cs-list__item').count(),
  }

  // Error state via route interception
  await page.route('**/api/v1/party/selection*', route => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, error: { code: 'UNAVAILABLE', message: 'Сервис подбора временно недоступен' } }),
  }))
  await waitResponse(page, () => page.selectOption('#cs-sort-select', 'revenue:desc'))
  await page.waitForSelector('.ds-error', { timeout: 10000 })
  await page.screenshot({ path: path.join(shotDir, 'companies-error-1440.png'), fullPage: false })
  report.screenshots.push(path.relative(process.cwd(), path.join(shotDir, 'companies-error-1440.png')))
  const errorSerious = await runAxe(page, 'error-1440')
  report.functional.error = {
    title: (await page.locator('.ds-error__title').innerText()).trim(),
    message: (await page.locator('.ds-error__message').innerText()).trim(),
    axeSeriousCritical: errorSerious.length,
  }
  await page.unroute('**/api/v1/party/selection*')
  await waitResponse(page, () => page.click('.ds-error__retry'))
  await waitResults(page, 1)
  report.functional.errorRetry = { cards: await page.locator('.cs-list__item').count() }

  // Direct URL with filters
  await page.goto(`${base}/companies?region=70&okved=62&status=active&sort=name&order=asc`, { waitUntil: 'domcontentloaded' })
  await waitResults(page, 1)
  report.functional.directUrl = {
    region: await page.inputValue('#cs-desktop-region'),
    okved: await page.inputValue('#cs-desktop-okved'),
    status: await page.inputValue('#cs-desktop-status'),
    sort: await page.inputValue('#cs-sort-select'),
    chips: await page.locator('.cs-chip').count(),
    names: await page.locator('.csc__title').allInnerTexts(),
  }

  report.console.push(...errors)
  await context.close()

  // 3. Mobile drawer flow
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
  await mpage.selectOption('#cs-mobile-region', '77')
  await waitResponse(mpage, () => mpage.click('#cs-mobile-filters button[type="submit"]'))
  await waitResults(mpage, 1)
  await mpage.waitForTimeout(300)
  report.functional.mobileDrawer = {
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

  // 4. Header/footer navigation check
  const nctx = await newPage(browser, desktop)
  const npage = nctx.page
  await npage.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await npage.waitForSelector('.hd')
  const headerLink = npage.locator('.hd__nav a', { hasText: 'Подбор компаний' })
  const footerLink = npage.locator('.footer a', { hasText: 'Подбор компаний' })
  report.functional.navigation = {
    headerLink: await headerLink.count(),
    footerLink: await footerLink.count(),
    href: await headerLink.first().getAttribute('href'),
  }
  await headerLink.first().click()
  await npage.waitForURL('**/companies')
  await waitResults(npage, 1)
  report.functional.navigation.openedViaHeader = npage.url().endsWith('/companies')
  report.console.push(...nctx.errors)
  await nctx.context.close()
} finally {
  await browser.close()
}

const expectedConsoles = report.console.filter(e => /503|Service Unavailable/.test(e.text))
const unexpectedConsoles = report.console.filter(e => !/503|Service Unavailable/.test(e.text))
report.expectedConsoles = expectedConsoles
report.console = unexpectedConsoles
report.summary = {
  consoleErrors: unexpectedConsoles.length,
  expectedErrorStateConsoles: expectedConsoles.length,
  pageErrors: report.pageErrors.length,
  axeSeriousCritical: Object.fromEntries(Object.entries(report.axe).map(([k, v]) => [k, v.seriousCritical.length])),
  overflow: Object.fromEntries(Object.entries(report.checks).filter(([k]) => k.startsWith('viewport-')).map(([k, v]) => [k, v.overflow])),
  smallTouchTargets: Object.fromEntries(Object.entries(report.checks).filter(([k]) => k.startsWith('viewport-')).map(([k, v]) => [k, v.smallTargets])),
}

await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report.summary, null, 2))
console.log('Functional:', JSON.stringify(report.functional, null, 2))
if (report.console.length) console.log('Console errors:', JSON.stringify(report.console, null, 2))
