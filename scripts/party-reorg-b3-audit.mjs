#!/usr/bin/env node
/**
 * B3 evidence audit for party-site-reorg-web:
 * - проверки первого экрана отчёта (идентификация, вердикт риска, ключевые
 *   факты, дата актуальности, число источников, действия);
 * - состояния PRO / free (locked+preview) / нет данных / источник недоступен;
 * - sticky-навигация разделов: якоря, счётчики, aria-current, фокус,
 *   клавиатура, reduced-motion, 375/768/1440;
 * - axe-core WCAG 2.0/2.1/2.2 A+AA на состояниях и viewport;
 * - скриншоты, метрики (overflow, CLS, отсутствие экспорта/печати).
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3001 OUT_DIR=openspec/changes/party-site-reorg-web/evidence/B3 \
 *     node scripts/party-reorg-b3-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || 'openspec/changes/party-site-reorg-web/evidence/B3'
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
    const header = document.querySelector('header')
    const navLinks = Array.from(document.querySelectorAll('.pr-nav__link'))
    const exportControls = Array.from(document.querySelectorAll('button, a'))
      .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(text => /экспорт|скачать|печать|pdf/i.test(text))
    const shifts = window.__layoutShifts || []
    const cls = shifts.reduce((acc, value) => acc + value, 0)
    return {
      state,
      viewport: viewportName,
      path: location.pathname + location.search,
      title: document.title,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      h1Count: document.querySelectorAll('h1').length,
      h1Text: document.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      nav: {
        position: nav ? getComputedStyle(nav).position : null,
        top: nav ? Math.round(nav.getBoundingClientRect().top) : null,
        links: navLinks.length,
        counterTexts: navLinks.map(link => ({
          href: link.getAttribute('href'),
          text: (link.textContent || '').replace(/\s+/g, ' ').trim(),
        })),
        listOverflowX: (() => {
          const list = document.querySelector('.pr-nav__list')
          return list ? getComputedStyle(list).overflowX : null
        })(),
      },
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : null,
      facts: Array.from(document.querySelectorAll('.pr-fact')).map(el => ({
        key: el.getAttribute('data-fact'),
        state: el.getAttribute('data-state'),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      })),
      sections: Array.from(document.querySelectorAll('.pr-section[id]')).map(el => ({
        id: el.id,
        state: el.querySelector('.ds-status__text')?.textContent?.trim() || '',
        badges: Array.from(el.querySelectorAll(':scope > .pr-section__head .ds-status__text')).map(x => x.textContent?.trim()),
        sources: el.querySelectorAll('.ds-source').length,
      })),
      statesInDom: {
        hasData: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Есть данные'),
        noData: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Нет данных'),
        unavailable: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'Источник недоступен'),
        pro: !!Array.from(document.querySelectorAll('.ds-status__text')).find(el => el.textContent?.trim() === 'PRO'),
      },
      actionLabels: Array.from(document.querySelectorAll('.pr-hero__actions a, .pr-hero__actions button'))
        .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim()),
      exportControls,
      exportRequests,
      cls: Number(cls.toFixed(5)),
      bodyTextLength: (document.body.textContent || '').trim().length,
    }
  }, { state, viewportName, exportRequests })
}

const STATES = [
  {
    name: 'full-pro',
    inn: '7721581040',
    prepare: async () => {},
  },
  {
    name: 'free-locked',
    inn: '7721581040',
    prepare: async (page) => { await withPlan(page, 'free') },
  },
  {
    name: 'source-unavailable',
    inn: '7017097836',
    prepare: async () => {},
  },
  {
    name: 'no-data',
    inn: '7017100260',
    prepare: async () => {},
  },
  {
    name: 'high-risk',
    inn: '7017099270',
    prepare: async () => {},
  },
]

async function newContext(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    reducedMotion: 'reduce',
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
  // ── Axe + screenshots + метрики по состояниям и viewport ──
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

  // ── E2E сценарии B3 ──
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

  await e2e('01 первый экран PRO: название/ИНН/ОГРН/статус/вердикт/факты/дата/источники', async (page) => {
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const text = await page.locator('body').innerText()
    for (const needle of [
      'ООО "ДЕЙТА КЬЮ"', '7721581040', '5077746329876', 'Действующая',
      'Средний риск', 'Дата актуальности', 'Источников:', 'Вердикт риска',
      'Выручка', 'Суды', 'Исполнительные производства', 'Банкротство', 'Реестр МСП',
    ]) {
      if (!text.includes(needle)) throw new Error(`missing hero content: ${needle}`)
    }
    const facts = await page.locator('.pr-fact').evaluateAll(els => els.map(el => ({
      key: el.getAttribute('data-fact'),
      state: el.getAttribute('data-state'),
      text: (el.textContent || '').replace(/\s+/g, ' '),
    })))
    if (facts.length !== 5) throw new Error(`expected 5 key facts, got ${facts.length}`)
    for (const fact of facts) {
      if (fact.state !== 'has-data') throw new Error(`fact ${fact.key} state=${fact.state}`)
      if (!fact.text.includes('обновлено') && !fact.text.includes('на дату')) {
        throw new Error(`fact ${fact.key} has no provenance date`)
      }
      const sourceCount = await page.locator(`[data-fact="${fact.key}"] .ds-source`).count()
      if (!sourceCount) throw new Error(`fact ${fact.key} has no source badge`)
    }
    const financeText = await page.locator('[data-fact="finance"]').innerText()
    if (!/273\s?627\s?000/.test(financeText)) throw new Error(`expected revenue value, got: ${financeText}`)
    const navCount = await page.locator('.pr-nav__link').count()
    if (navCount < 12) throw new Error(`expected section nav links, got ${navCount}`)
    const exportControls = await page.evaluate(() => Array.from(document.querySelectorAll('button, a'))
      .map(el => (el.textContent || '').trim())
      .filter(t => /экспорт|скачать|печать|pdf/i.test(t)))
    if (exportControls.length) throw new Error(`export/print controls present: ${exportControls.join(', ')}`)
    return `facts=${facts.length}, nav=${navCount}`
  })

  await e2e('02 sticky-навигация: якоря, счётчики, aria-current, фокус, клавиатура', async (page) => {
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const navInfo = await page.evaluate(() => {
      const nav = document.querySelector('.pr-nav')
      return {
        position: nav ? getComputedStyle(nav).position : null,
        top: nav ? Math.round(nav.getBoundingClientRect().top) : null,
        links: Array.from(document.querySelectorAll('.pr-nav__link')).map(a => ({
          href: a.getAttribute('href'),
          text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
        })),
      }
    })
    if (navInfo.position !== 'sticky') throw new Error(`nav position=${navInfo.position}`)
    for (const link of navInfo.links) {
      const id = (link.href || '').replace(/^#/, '')
      if (!id || !(await page.locator(`#${id}`).count())) throw new Error(`anchor target missing: ${link.href}`)
    }
    const navText = navInfo.links.map(l => l.text).join(' | ')
    if (!/Суды\s*2/.test(navText)) throw new Error(`courts counter missing: ${navText}`)
    if (!/Исполнительные производства\s*1/.test(navText)) throw new Error(`fssp counter missing: ${navText}`)
    if (!/Источники и методология\s*15/.test(navText)) throw new Error(`sources counter missing: ${navText}`)

    await page.locator('.pr-nav__link[href="#courts"]').click()
    await page.waitForTimeout(150)
    if (!page.url().endsWith('#courts')) throw new Error(`hash not updated: ${page.url()}`)
    const stateAfterClick = await page.evaluate(() => ({
      activeId: document.getElementById('courts') === document.activeElement ? 'courts' : document.activeElement?.id || document.activeElement?.tagName,
      ariaCurrent: document.querySelector('.pr-nav__link[href="#courts"]')?.getAttribute('aria-current'),
      navTop: Math.round(document.querySelector('.pr-nav').getBoundingClientRect().top),
      headerBottom: Math.round(document.querySelector('header').getBoundingClientRect().bottom),
    }))
    if (stateAfterClick.activeId !== 'courts') throw new Error(`focus not moved to section: ${stateAfterClick.activeId}`)
    if (stateAfterClick.ariaCurrent !== 'location') throw new Error(`aria-current=${stateAfterClick.ariaCurrent}`)

    // клавиатура: фокус на ссылке раздела и Enter
    await page.locator('.pr-nav__link[href="#finance"]').focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    if (!page.url().endsWith('#finance')) throw new Error(`keyboard Enter did not navigate: ${page.url()}`)
    const focused = await page.evaluate(() => document.activeElement?.id)
    if (focused !== 'finance') throw new Error(`keyboard focus not moved to finance: ${focused}`)

    // sticky после прокрутки
    await page.evaluate(() => window.scrollTo(0, 1200))
    await page.waitForTimeout(100)
    const stickyTop = await page.evaluate(() => Math.round(document.querySelector('.pr-nav').getBoundingClientRect().top))
    if (stickyTop > 100) throw new Error(`nav not sticky after scroll: top=${stickyTop}`)
    return `sticky top=${stickyTop}, links=${navInfo.links.length}`
  })

  await e2e('03 free: locked+preview без платных данных, CTA PRO', async (page) => {
    await withPlan(page, 'free')
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const text = await page.locator('body').innerText()
    if (text.includes('273 627 000') || text.includes('1 790 000') || text.includes('А40-123456/2024')) {
      throw new Error('paid data leaked into free DOM')
    }
    for (const key of ['finance', 'courts', 'fssp', 'bankruptcy']) {
      const state = await page.locator(`[data-fact="${key}"]`).getAttribute('data-state')
      if (state !== 'pro') throw new Error(`fact ${key} state=${state} in free`)
      const factText = await page.locator(`[data-fact="${key}"]`).innerText()
      if (!factText.includes('Доступно в PRO')) throw new Error(`fact ${key} missing PRO label`)
    }
    const proSections = await page.locator('.pr-section .ds-status__text', { hasText: /^PRO$/ }).count()
    if (proSections < 10) throw new Error(`expected locked PRO sections, got ${proSections}`)
    const previews = await page.locator('.pc-paywall__preview').count()
    if (!previews) throw new Error('locked previews missing')
    const cta = await page.locator('.pr-hero__actions a', { hasText: 'Открыть PRO' }).count()
    if (!cta) throw new Error('PRO CTA missing on first screen')
    return `lockedSections=${proSections}, previews=${previews}`
  })

  await e2e('04 источник недоступен: ключевой факт и секция с причиной, не 0', async (page) => {
    await page.goto(`${base}/party/7017097836`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const fact = await page.locator('[data-fact="finance"]').innerText()
    if (!fact.includes('Источник недоступен')) throw new Error(`unavailable fact text: ${fact}`)
    if (fact.includes('0 ₽')) throw new Error('unavailable fact rendered as 0')
    const sectionState = await page.locator('#finance .pr-section__head .ds-status__text').innerText()
    if (sectionState.trim() !== 'Источник недоступен') throw new Error(`finance section state: ${sectionState}`)
    const sectionText = await page.locator('#finance').innerText()
    if (!sectionText.includes('превышен таймаут')) throw new Error('unavailable reason missing')
    const sourcesText = await page.locator('#sources').innerText()
    if (!sourcesText.includes('источник недоступен')) throw new Error('sources block does not mark unavailable source')
    return 'unavailable state ok'
  })

  await e2e('05 нет данных (БФО пусто): «Нет данных», а не 0', async (page) => {
    await page.goto(`${base}/party/7017100260`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const fact = await page.locator('[data-fact="finance"]').innerText()
    if (!fact.includes('Нет данных')) throw new Error(`no-data fact text: ${fact}`)
    if (fact.includes('0 ₽')) throw new Error('no-data fact rendered as 0')
    if (!fact.includes('не найдена')) throw new Error('no-data reason missing')
    const sectionState = await page.locator('#finance .pr-section__head .ds-status__text').innerText()
    if (sectionState.trim() !== 'Нет данных') throw new Error(`finance section state: ${sectionState}`)
    const sectionText = await page.locator('#finance').innerText()
    if (!sectionText.includes('Нет данных') || !sectionText.includes('не найдена')) {
      throw new Error(`finance no-data reason missing: ${sectionText}`)
    }
    return 'no-data state ok'
  })

  await e2e('06 риск HIGH: единый вердикт и факторы', async (page) => {
    await page.goto(`${base}/party/7017099270`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const verdict = await page.locator('.pr-verdict').innerText()
    if (!verdict.includes('Высокий риск')) throw new Error(`risk verdict missing: ${verdict}`)
    if (!verdict.includes('Факторов риска: 3')) throw new Error(`risk factors count missing: ${verdict}`)
    const factors = await page.locator('.pr-verdict__factors .pr-factor').count()
    if (factors !== 3) throw new Error(`expected 3 risk factors, got ${factors}`)
    return 'high risk verdict ok'
  })

  await e2e('07 «Отслеживать»: аноним → вход, авторизованный → переключение', async (page) => {
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    await page.getByRole('button', { name: 'Отслеживать' }).click()
    await page.waitForSelector('[role="dialog"][aria-label="Вход в аккаунт"]', { timeout: 3000 })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)
    const dialogGone = await page.locator('[role="dialog"][aria-label="Вход в аккаунт"]').count()
    if (dialogGone) throw new Error('auth modal did not close on Escape')

    const authContext = await newContext(browser, { width: 1440, height: 1000 })
    await authContext.addCookies([{ name: 'accessToken', value: 'test-token', url: `${base}/` }])
    await authContext.route('**/api/v1/account/me', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 1, email: 'user@example.test', apiKey: 'test-key' }),
    }))
    const authPage = await authContext.newPage()
    try {
      await authPage.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
      await waitReport(authPage)
      await authPage.getByRole('button', { name: 'Отслеживать' }).click()
      await authPage.waitForTimeout(100)
      const pressed = await authPage.locator('.pr-hero__actions button[aria-pressed]').getAttribute('aria-pressed')
      if (pressed !== 'true') throw new Error(`track aria-pressed=${pressed}`)
      const stored = await authPage.evaluate(() => localStorage.getItem('apihub-tracked-companies-v1'))
      if (!stored || !stored.includes('7721581040')) throw new Error(`tracking not persisted: ${stored}`)
    } finally {
      await authContext.close()
    }
    return 'track action ok'
  })

  await e2e('08 mobile 375: sticky nav, доступные touch-targets, нет overflow', async (page) => {
    await page.setViewportSize({ width: 375, height: 844 })
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const initialOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (initialOverflow) throw new Error('horizontal overflow at 375 (initial)')
    const offset = await page.evaluate(() => {
      const nav = document.querySelector('.pr-nav')
      return nav ? Math.round(nav.getBoundingClientRect().top + window.scrollY) : 0
    })
    await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, offset + 400))
    await page.waitForTimeout(150)
    const info = await page.evaluate(() => {
      const nav = document.querySelector('.pr-nav')
      const list = document.querySelector('.pr-nav__list')
      const link = document.querySelector('.pr-nav__link')
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        position: nav ? getComputedStyle(nav).position : null,
        top: nav ? Math.round(nav.getBoundingClientRect().top) : null,
        overflowX: list ? getComputedStyle(list).overflowX : null,
        linkHeight: link ? Math.round(link.getBoundingClientRect().height) : 0,
        headerHeight: Math.round(document.querySelector('header').getBoundingClientRect().height),
      }
    })
    if (info.overflow) throw new Error('horizontal overflow at 375')
    if (info.position !== 'sticky') throw new Error(`mobile nav position=${info.position}`)
    if (info.overflowX !== 'auto') throw new Error(`mobile nav list overflow-x=${info.overflowX}`)
    if (info.linkHeight < 44) throw new Error(`mobile nav touch target=${info.linkHeight}px`)
    if (Math.abs(info.top - info.headerHeight) > 2) throw new Error(`mobile nav overlaps header: top=${info.top}, header=${info.headerHeight}`)
    await page.locator('.pr-nav__link[href="#courts"]').click()
    await page.waitForTimeout(150)
    const activeId = await page.evaluate(() => document.activeElement?.id)
    if (activeId !== 'courts') throw new Error(`mobile anchor focus=${activeId}`)
    return `nav top=${info.top}, link=${info.linkHeight}px`
  })

  await e2e('09 prefers-reduced-motion: без плавной прокрутки и анимаций', async (page) => {
    await page.goto(`${base}/party/7721581040`, { waitUntil: 'domcontentloaded' })
    await waitReport(page)
    const styles = await page.evaluate(() => ({
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      btnTransition: getComputedStyle(document.querySelector('.pr-btn')).transitionDuration,
      navTransition: getComputedStyle(document.querySelector('.pr-nav__link')).transitionDuration,
    }))
    if (styles.scrollBehavior !== 'auto') throw new Error(`scroll-behavior=${styles.scrollBehavior}`)
    const reduced = ['0s', '1e-05s', '0.01ms', '0.00001s']
    if (!reduced.includes(styles.navTransition) && parseFloat(styles.navTransition) > 0.001) {
      // допускаем отключение через media-query в global CSS (0.01ms)
      throw new Error(`nav transition not reduced: ${styles.navTransition}`)
    }
    return JSON.stringify(styles)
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
} catch (error) {
  summary.error = error?.message || String(error)
  process.exitCode = 1
} finally {
  await browser.close()
}

await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(summary, null, 2))
await writeFile(path.join(outDir, 'metrics.json'), JSON.stringify({
  generatedAt: summary.generatedAt,
  base: summary.base,
  metrics: summary.metrics,
  checks: summary.checks,
}, null, 2))

const blockers = summary.axe.filter(a => a.seriousCritical > 0)
console.log(`Axe checks: ${summary.axe.length}, serious/critical: ${blockers.length}`)
for (const b of blockers) {
  console.log(`BLOCKER ${b.state}@${b.viewport}: ${b.blocking.map(x => `${x.impact}:${x.id}(${x.nodes})`).join(', ')}`)
}
const overflow = summary.metrics.filter(m => m.horizontalOverflow)
console.log(`Overflow: ${overflow.map(m => `${m.state}@${m.viewport}`).join(', ') || 'none'}`)
console.log(`Export controls: ${summary.checks?.exportControls ?? 0}, export requests: ${summary.checks?.exportRequests ?? 0}`)
console.log(`Max CLS: ${summary.checks?.maxCls ?? 'n/a'}`)
console.log(`E2E: ${summary.checks?.e2ePassed ?? 0}/${summary.checks?.e2eTotal ?? 0} passed`)
if (summary.error) console.log(`ERROR: ${summary.error}`)
if (
  blockers.length ||
  overflow.length ||
  summary.error ||
  (summary.checks && summary.checks.e2ePassed !== summary.checks.e2eTotal) ||
  (summary.checks && (summary.checks.exportControls > 0 || summary.checks.exportRequests > 0))
) {
  process.exitCode = 1
}
