#!/usr/bin/env node
/**
 * B2 evidence audit for party-site-reorg-web:
 * - e2e сценарии поиска/лендинга (Playwright, реальный mock через Nuxt-прокси
 *   + контролируемые ответы для 400/404/503/degraded/медленного ответа)
 * - axe-core WCAG 2.0/2.1/2.2 A+AA на новых состояниях 1440/768/375
 * - горизонтальный overflow и метрики разметки
 * - скриншоты состояний и отчёта после перехода
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3001 OUT_DIR=openspec/changes/party-site-reorg-web/evidence/B2 \
 *     node scripts/party-reorg-b2-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || 'openspec/changes/party-site-reorg-web/evidence/B2'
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

function envelopeError(status, code, message) {
  return {
    status,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify({
      success: false,
      error: { code, message },
      timestamp: new Date().toISOString(),
    }),
  }
}

async function waitHydrated(page) {
  await page.waitForSelector('#ls-query', { timeout: 15000 })
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(250)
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

async function collectMetrics(page, state, viewportName) {
  return await page.evaluate(({ state, viewportName }) => {
    const header = document.querySelector('header')
    const footer = document.querySelector('footer')
    const allNavLinks = Array.from(document.querySelectorAll('header a, footer a, nav a'))
      .map(el => el.getAttribute('href') || '')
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
      landmarks: {
        header: !!header,
        nav: !!document.querySelector('nav'),
        main: !!document.querySelector('main'),
        footer: !!footer,
      },
      hiddenProductLinks: allNavLinks.filter(h =>
        h.includes('/products/suggestions') || h.includes('/products/email-company') ||
        h.includes('/docs/suggest') || h.includes('suggest-address'),
      ),
      bodyTextLength: (document.body.textContent || '').trim().length,
    }
  }, { state, viewportName })
}

async function setInput(page, value) {
  const input = page.locator('#ls-query')
  await input.fill(value)
}

async function submitSearch(page) {
  await page.locator('.ls-submit').click()
}

const STATES = [
  {
    name: 'initial',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
    },
  },
  {
    name: 'suggestions',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'ООО')
      await page.waitForSelector('.ls-suggest__item', { timeout: 8000 })
    },
  },
  {
    name: 'results',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'Агро')
      await submitSearch(page)
      await page.waitForSelector('.ls-card', { timeout: 8000 })
    },
  },
  {
    name: 'invalid-inn',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, '5001007327')
      await submitSearch(page)
      await page.waitForSelector('.ls-field-error', { timeout: 5000 })
    },
  },
  {
    name: 'not-found',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, '7017102194')
      await submitSearch(page)
      await page.locator('.ds-empty__title', { hasText: 'Компания не найдена' }).waitFor({ timeout: 8000 })
    },
  },
  {
    name: 'empty',
    prepare: async () => {},
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'Несуществующая компания')
      await submitSearch(page)
      await page.locator('.ds-empty__title', { hasText: 'Ничего не найдено' }).waitFor({ timeout: 8000 })
    },
  },
  {
    name: 'server-error-503',
    prepare: async (page) => {
      await page.route('**/api/v1/party/search*', route => {
        const err = envelopeError(503, 'SOURCES_UNAVAILABLE', 'Официальные источники временно недоступны. Повторите запрос позже.')
        return route.fulfill(err)
      })
    },
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'Агро')
      await submitSearch(page)
      await page.locator('.ds-error__title', { hasText: 'Сервис временно недоступен' }).waitFor({ timeout: 8000 })
    },
  },
  {
    name: 'server-400',
    prepare: async (page) => {
      await page.route('**/api/v1/party/search*', route => {
        const err = envelopeError(400, 'INVALID_QUERY', 'Поисковый запрос должен содержать минимум 2 символа')
        return route.fulfill(err)
      })
    },
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'Ошибка')
      await submitSearch(page)
      await page.locator('.ds-error__title', { hasText: 'Проверьте запрос' }).waitFor({ timeout: 8000 })
    },
  },
  {
    name: 'slow-loading',
    prepare: async (page) => {
      await page.route('**/api/v1/party/search*', async route => {
        await new Promise(resolve => setTimeout(resolve, 2200))
        try {
          await route.continue()
        } catch {
          // запрос мог быть отменён при уходе со страницы
        }
      })
    },
    run: async (page) => {
      await waitHydrated(page)
      await setInput(page, 'Агро')
      await submitSearch(page)
      await page.waitForSelector('.ls-loading', { timeout: 3000 })
      await page.waitForTimeout(150)
    },
  },
]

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
  // ── Axe + screenshots по состояниям и viewport ──
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      reducedMotion: 'reduce',
    })
    await context.route('**/*', (route) => {
      if (isExternal(route.request().url())) return route.abort()
      return route.continue()
    })

    for (const state of STATES) {
      const page = await context.newPage()
      await state.prepare(page)
      await page.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await state.run(page)
      const axe = await runAxe(page)
      const blocking = axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
      const axeFile = path.join(axeDir, `${state.name}-${vp.name}.json`)
      await writeFile(axeFile, JSON.stringify(axe, null, 2))
      const metrics = await collectMetrics(page, state.name, vp.name)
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
      if (state.name === 'slow-loading') {
        // дожидаемся завершения отложенного ответа, чтобы не оставлять висящий route
        await page.waitForSelector('.ls-card', { timeout: 10000 }).catch(() => {})
      }
      await page.close()
    }
    await context.close()
  }

  // ── E2E сценарии ──
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await context.route('**/*', (route) => {
    if (isExternal(route.request().url())) return route.abort()
    return route.continue()
  })

  const e2eResults = []
  async function e2e(name, fn) {
    const page = await context.newPage()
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

  await e2e('01 initial: h1, форма, примеры, источники, нет старых текстов/скрытых продуктов', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const text = await page.locator('body').innerText()
    if (!text.includes('Проверка контрагента по ИНН, ОГРН или названию')) throw new Error('h1/hero text missing')
    if (text.includes('Подсказки сейчас недоступны')) throw new Error('old fallback text still present')
    if (!text.includes('Источники и методология')) throw new Error('methodology block missing')
    if (!(await page.locator('a[href="https://egrul.nalog.ru/"]').count())) throw new Error('source link missing')
    if (!(await page.locator('.ls-example').count())) throw new Error('examples missing')
    const hidden = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('header a, footer a, nav a')).map(a => a.getAttribute('href') || '')
      return links.filter(h => h.includes('/products/suggestions') || h.includes('/products/email-company') || h.includes('/docs/suggest'))
    })
    if (hidden.length) throw new Error(`hidden product links present: ${hidden.join(', ')}`)
    return 'ok'
  })

  let fullReportShot = false
  await e2e('02 переход по ИНН 7017097811 → отчёт загружен, не белый экран', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, '7017097811')
    await submitSearch(page)
    await page.waitForURL('**/party/7017097811', { timeout: 10000 })
    await page.waitForSelector('.rp-company__name', { timeout: 15000 })
    const text = await page.locator('body').innerText()
    if (!/Северный\s+Ветер/i.test(text)) throw new Error('report company name missing')
    if (text.trim().length < 200) throw new Error('report page looks empty')
    await page.screenshot({ path: path.join(shotDir, 'report-after-search-1440.png'), fullPage: false })
    fullReportShot = true
    return 'report rendered'
  })

  await e2e('03 переход по названию (результаты поиска) → отчёт 7017099865', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, 'Агро')
    await submitSearch(page)
    await page.waitForSelector('.ls-card', { timeout: 8000 })
    const cardText = await page.locator('.ls-card').first().innerText()
    if (!/Агро/i.test(cardText) || !cardText.includes('7017099865')) throw new Error(`unexpected result card: ${cardText}`)
    await page.locator('.ls-card').first().click()
    await page.waitForURL('**/party/7017099865', { timeout: 10000 })
    await page.waitForSelector('.rp-company__name', { timeout: 15000 })
    const name = await page.locator('.rp-company__name').innerText()
    if (!/Агротрейд/i.test(name)) throw new Error(`unexpected report name: ${name}`)
    return name
  })

  await e2e('04 подсказки: клавиатура ArrowDown/Escape/Enter → отчёт', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, 'ООО')
    await page.waitForSelector('.ls-suggest__item', { timeout: 8000 })
    await page.keyboard.press('ArrowDown')
    const activeDescendant = await page.locator('#ls-query').getAttribute('aria-activedescendant')
    if (!activeDescendant) throw new Error('aria-activedescendant not set after ArrowDown')
    const selected = await page.locator('.ls-suggest__item[aria-selected="true"]').count()
    if (!selected) throw new Error('no selected option after ArrowDown')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(120)
    const expanded = await page.locator('#ls-query').getAttribute('aria-expanded')
    if (expanded === 'true') throw new Error('suggestions still expanded after Escape')
    await setInput(page, 'Северный')
    await page.waitForSelector('.ls-suggest__item', { timeout: 8000 })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/party/7017097811', { timeout: 10000 })
    await page.waitForSelector('.rp-company__name', { timeout: 15000 })
    return activeDescendant
  })

  await e2e('05 переход по ОГРН 5077746329876 → отчёт 7721581040', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, '5077746329876')
    await submitSearch(page)
    await page.waitForURL('**/party/5077746329876', { timeout: 10000 })
    await page.waitForSelector('.rp-company__name', { timeout: 15000 })
    const text = await page.locator('body').innerText()
    if (!text.includes('7721581040')) throw new Error('report for OGRN did not resolve to INN 7721581040')
    return 'ogrn resolved'
  })

  await e2e('06 невалидный ИНН 5001007327 → inline 400 без перехода', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, '5001007327')
    await submitSearch(page)
    await page.waitForSelector('.ls-field-error', { timeout: 5000 })
    const errorText = await page.locator('.ls-field-error').innerText()
    if (!/ИНН/i.test(errorText)) throw new Error(`unexpected error text: ${errorText}`)
    const invalid = await page.locator('#ls-query').getAttribute('aria-invalid')
    if (invalid !== 'true') throw new Error(`aria-invalid=${invalid}`)
    if (new URL(page.url()).pathname !== '/') throw new Error(`navigated unexpectedly to ${page.url()}`)
    return errorText
  })

  await e2e('07 не найдено 7017102194 → состояние 404/не найдено', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, '7017102194')
    await submitSearch(page)
    await page.locator('.ds-empty__title', { hasText: 'Компания не найдена' }).waitFor({ timeout: 8000 })
    if (new URL(page.url()).pathname !== '/') throw new Error(`navigated unexpectedly to ${page.url()}`)
    await page.getByRole('button', { name: 'Изменить запрос' }).click()
    await page.waitForSelector('.ls-idle', { timeout: 3000 })
    return 'not-found handled'
  })

  await e2e('08 пустая выдача → «Ничего не найдено»', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, 'Несуществующая компания')
    await submitSearch(page)
    await page.locator('.ds-empty__title', { hasText: 'Ничего не найдено' }).waitFor({ timeout: 8000 })
    const text = await page.locator('body').innerText()
    if (!text.includes('Несуществующая компания')) throw new Error('empty state does not include query')
    return 'empty handled'
  })

  await e2e('09 медленный ответ: loading виден, затем результаты (без белого экрана)', async (page) => {
    await page.route('**/api/v1/party/search*', async route => {
      await new Promise(resolve => setTimeout(resolve, 1500))
      try {
        await route.continue()
      } catch {
        // ignore cancelled
      }
    })
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, 'Агро')
    await submitSearch(page)
    await page.waitForSelector('.ls-loading', { timeout: 3000 })
    const loadingText = await page.locator('.ls-loading').innerText()
    if (!/Ищем|реестр/i.test(loadingText)) throw new Error(`loading text missing: ${loadingText}`)
    await page.waitForSelector('.ls-card', { timeout: 10000 })
    return 'loading → results'
  })

  await e2e('10 ошибка 503 и повтор (retry) → результаты', async (page) => {
    let fail = true
    await page.route('**/api/v1/party/search*', async route => {
      if (fail) {
        return route.fulfill(envelopeError(503, 'SOURCES_UNAVAILABLE', 'Официальные источники временно недоступны. Повторите запрос позже.'))
      }
      return route.continue()
    })
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await setInput(page, 'Агро')
    await submitSearch(page)
    await page.locator('.ds-error__title', { hasText: 'Сервис временно недоступен' }).waitFor({ timeout: 8000 })
    fail = false
    await page.locator('.ds-error__retry').click()
    await page.waitForSelector('.ls-card', { timeout: 8000 })
    return 'error → retry → results'
  })

  await e2e('11 недавние проверки: сохранение и очистка', async (page) => {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const recentCount = await page.locator('.ls-recent__link').count()
    if (!recentCount) throw new Error('recent checks were not persisted in localStorage')
    const recentText = await page.locator('.ls-recent').innerText()
    if (!recentText.includes('7017097811') && !recentText.includes('7721581040')) {
      throw new Error(`unexpected recent list: ${recentText}`)
    }
    await page.getByRole('button', { name: 'Очистить' }).click()
    if (await page.locator('.ls-recent').count()) throw new Error('recent list not cleared')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    if (await page.locator('.ls-recent').count()) throw new Error('recent list reappeared after reload')
    return `had ${recentCount} items`
  })

  if (!fullReportShot) {
    throw new Error('report screenshot was not captured')
  }
  summary.e2e = e2eResults
  summary.checks = {
    e2ePassed: e2eResults.filter(r => r.ok).length,
    e2eTotal: e2eResults.length,
    axeChecks: summary.axe.length,
    axeSeriousCritical: summary.axe.filter(a => a.seriousCritical > 0).length,
    overflowStates: summary.metrics.filter(m => m.horizontalOverflow).map(m => `${m.state}@${m.viewport}`),
    oldFallbackTextFound: false,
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
console.log(`E2E: ${summary.checks?.e2ePassed ?? 0}/${summary.checks?.e2eTotal ?? 0} passed`)
if (summary.error) console.log(`ERROR: ${summary.error}`)
if (blockers.length || overflow.length || summary.error || (summary.checks && summary.checks.e2ePassed !== summary.checks.e2eTotal)) {
  process.exitCode = 1
}
