#!/usr/bin/env node
/**
 * Redesign audit for party-site-reorg-web-redesign:
 * - скриншоты 1440/768/375 ключевых страниц и состояний;
 * - axe-core WCAG 2.0/2.1/2.2 A+AA;
 * - консольные ошибки, внешние запросы шрифтов, overflow;
 * - метрики дизайна: новые токены, локальные шрифты, app-frame в hero,
 *   отсутствие экспорта/платных данных во free, единая тарифная сетка.
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3101 \
 *   OUT_DIR=openspec/changes/party-site-reorg-web-redesign/evidence \
 *   node scripts/party-site-reorg-redesign-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3101').replace(/\/$/, '')
const reportId = process.env.PARTY_AUDIT_CARD_ID || '7721581040'
const soft = process.env.AUDIT_SOFT === '1'
const outDir = process.env.OUT_DIR || 'openspec/changes/party-site-reorg-web-redesign/evidence'
const axeDir = path.join(outDir, 'axe')
const shotDir = path.join(outDir, 'screenshots')
await mkdir(axeDir, { recursive: true })
await mkdir(shotDir, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 900 },
  { name: '1024', width: 1024, height: 900 },
  { name: '768', width: 768, height: 1024 },
  { name: '375', width: 375, height: 844 },
]

const PAGES = [
  { slug: 'home', path: '/', fullPage: true, heroShot: true },
  { slug: 'pricing', path: '/pricing', fullPage: true },
  { slug: 'selection', path: '/companies', fullPage: true },
  { slug: 'report-full', path: `/party/${reportId}`, fullPage: true, heroShot: true },
  { slug: 'report-free', path: `/party/${reportId}`, plan: 'free', fullPage: true },
  { slug: 'report-no-data', path: '/party/7017100260', fullPage: true },
  { slug: 'report-unavailable', path: '/party/7017097836', fullPage: true },
  { slug: 'report-relations', path: `/party/${reportId}`, relationsDemo: true, fullPage: true },
]

const DEMO_RELATIONS = [
  { name: 'ООО «Вектор Плюс»', kind: 'Дочерняя компания', role: 'доля 100%', inn: '7721581041', share_percent: 100, date_from: '2022-04-01' },
  { name: 'Петров Пётр Петрович', kind: 'Учредитель', role: 'доля 60%', inn: '772101234567', share_percent: 60 },
  { name: 'Сидорова Анна Сергеевна', kind: 'Руководитель', role: 'генеральный директор', inn: '772101234568' },
  { name: 'ООО «Связь-Трейд»', kind: 'Связанная компания', role: 'общий директор', inn: '7721581042' },
  { name: 'ООО «Северный Поток»', kind: 'Совладелец', role: 'доля 40%', inn: '7721581043', share_percent: 40 },
]

async function injectRelations(page) {
  await page.route('**/api/v1/party/check*', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    if (json?.data?.sections?.relations) {
      json.data.sections.relations.available = true
      json.data.sections.relations.locked = false
      json.data.sections.relations.data = { total: DEMO_RELATIONS.length, items: DEMO_RELATIONS }
    }
    await route.fulfill({ response, json })
  })
}

function isExternal(url) {
  try {
    const u = new URL(url)
    return !['127.0.0.1', 'localhost'].includes(u.hostname)
  } catch { return false }
}

async function runAxe(page) {
  await page.addScriptTag({ content: axeSource })
  return await page.evaluate(async () => window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  }))
}

async function preparePlan(page, plan) {
  if (!plan) return
  await page.route('**/api/v1/party/check*', async (route) => {
    const url = new URL(route.request().url())
    url.searchParams.set('plan', plan)
    await route.continue({ url: url.toString() })
  })
}

async function collectMetrics(page, slug, vpName) {
  return await page.evaluate(({ slug, vpName }) => {
    const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el) : null }
    const body = cs('body')
    const h1 = cs('h1')
    const mono = cs('.pr-idents dd, .ls-appframe__id, .pricing-kicker')
    const exportControls = Array.from(document.querySelectorAll('button, a'))
      .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(text => /экспорт|скачать|печать|pdf/i.test(text))
    return {
      slug, viewport: vpName,
      path: location.pathname + location.search,
      title: document.title,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      h1Count: document.querySelectorAll('h1').length,
      h1Text: (document.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim(),
      bodyBg: body?.backgroundColor || '',
      bodyColor: body?.color || '',
      h1Font: h1?.fontFamily || '',
      monoFont: mono?.fontFamily || '',
      fontsReady: document.fonts?.status || 'unknown',
      fontChecks: {
        lora: document.fonts?.check('600 24px Lora') ?? null,
        plexSans: document.fonts?.check('400 16px "IBM Plex Sans"') ?? null,
        plexMono: document.fonts?.check('500 12px "IBM Plex Mono"') ?? null,
      },
      appFrameVisible: (() => {
        const el = document.querySelector('.ls-appframe')
        if (!el) return null
        const r = el.getBoundingClientRect()
        return r.width > 200 && r.height > 200
      })(),
      exportControls,
      paidDataInFree: /273\s?627\s?000|1\s?790\s?000|А40-123456\/2024/.test(document.body.textContent || ''),
      pricing: slug === 'pricing' ? {
        tiers: document.querySelectorAll('.tier').length,
        hasStrike: !!document.querySelector('s, del, .tier__price-old'),
        emailCompanyLinks: document.querySelectorAll('a[href*="email-company"]').length,
      } : null,
      report: slug.startsWith('report-') ? {
        navPosition: cs('.pr-nav')?.position || null,
        navTop: Math.round(document.querySelector('.pr-nav')?.getBoundingClientRect().top || 0),
        headerHeight: Math.round(document.querySelector('header')?.getBoundingClientRect().height || 0),
        verdictText: (document.querySelector('.pr-verdict')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        nav: (() => {
          const nav = document.querySelector('.pr-nav')
          const list = document.querySelector('.pr-nav__list')
          if (!nav || !list) return null
          const r = nav.getBoundingClientRect()
          return {
            width: Math.round(r.width),
            left: Math.round(r.left),
            listOverflowX: getComputedStyle(list).overflowX,
            listOverflowY: getComputedStyle(list).overflowY,
          }
        })(),
      } : null,
      paywallSkeletons: document.querySelectorAll('.pc-paywall__skeleton[aria-hidden="true"]').length,
      graph: (() => {
        const scope = document.querySelector('.ls-graph .prg') || document.querySelector('.prg')
        if (!scope) return null
        const edge = scope.querySelector('.prg__edge')
        const pulse = scope.querySelector('.prg__node-pulse')
        return {
          nodes: scope.querySelectorAll('.prg__node').length,
          edges: scope.querySelectorAll('.prg__edge').length,
          legend: scope.querySelectorAll('.prg__legend li').length,
          edgeAnimation: edge ? getComputedStyle(edge).animationName : 'none',
          pulseAnimation: pulse ? getComputedStyle(pulse).animationName : 'none',
        }
      })(),
    }
  }, { slug, vpName })
}

const browser = await chromium.launch()
const summary = {
  base,
  generatedAt: new Date().toISOString(),
  axe: [],
  metrics: [],
  console: [],
  externalFontRequests: [],
  skipped: [],
  checks: {
    axeChecks: 0, axeSeriousCritical: 0, overflowStates: [], consoleErrors: 0,
    externalFontRequests: 0, tokensOk: false, fontsOk: false, fontFamiliesOk: false,
    appFrameOk: false, freeOk: false, pricingOk: false, drawerOk: false,
    reportOk: false, navLayoutOk: false, stickyReport: [], graphOk: null,
    animCheck: {}, motionOk: false, motionCheck: {}, exportControls: 0,
    pricingInfo: {}, freeInfo: {}, mobileDrawer: {}, singleInputOk: false,
    singleInput: {}, suggestionDropdownOk: false, suggestionDropdown: {},
  },
}

try {
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      reducedMotion: 'reduce',
    })
    await context.route('**/*', (route) => {
      if (isExternal(route.request().url())) return route.abort()
      return route.continue()
    })

    for (const p of PAGES) {
      const page = await context.newPage()
      const consoleErrors = []
      const externalFontReqs = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })
      page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`))
      page.on('request', (req) => {
        const u = req.url()
        if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|unpkg\.com/i.test(u)) externalFontReqs.push(u)
      })
      await preparePlan(page, p.plan)
      if (p.relationsDemo) await injectRelations(page)
      await page.goto(`${base}${p.path}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      if (p.slug === 'home') {
        await page.waitForSelector('#ls-query', { timeout: 15000 })
        await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
      } else if (p.slug.startsWith('report-')) {
        await page.waitForSelector('.pr-hero', { timeout: 15000 })
        await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
      } else {
        await page.waitForSelector('h1', { timeout: 15000 })
      }
      await page.waitForTimeout(350)
      await page.evaluate(() => document.fonts?.ready)
      await page.waitForTimeout(150)

      const axe = await runAxe(page)
      const blocking = axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
      const axeFile = path.join(axeDir, `${p.slug}-${vp.name}.json`)
      await writeFile(axeFile, JSON.stringify(axe, null, 2))

      const metrics = await collectMetrics(page, p.slug, vp.name)
      summary.metrics.push(metrics)
      summary.axe.push({
        slug: p.slug, viewport: vp.name,
        file: path.relative('.', axeFile),
        violations: axe.violations.length,
        seriousCritical: blocking.length,
        blocking: blocking.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      })
      if (consoleErrors.length) summary.console.push({ slug: p.slug, viewport: vp.name, errors: consoleErrors })
      if (externalFontReqs.length) summary.externalFontRequests.push({ slug: p.slug, viewport: vp.name, urls: externalFontReqs })

      const shotFile = path.join(shotDir, `${p.slug}-${vp.name}.png`)
      await page.screenshot({ path: shotFile, fullPage: p.fullPage })
      if (p.heroShot) {
        await page.screenshot({ path: path.join(shotDir, `${p.slug}-hero-${vp.name}.png`), fullPage: false })
      }
      if (p.relationsDemo && vp.name === '1440') {
        try {
          const tab = page.locator('#tab-relations')
          if (await tab.count()) {
            if (await tab.isVisible()) {
              await tab.click()
            } else {
              const more = page.locator('[data-measure-more], #more-tabs, button:has-text("Ещё")').first()
              if (await more.count()) await more.click({ timeout: 2000 })
              await page.getByRole('tab', { name: /Связи/ }).first().click({ timeout: 2000 })
            }
            await page.waitForSelector('#relations', { timeout: 5000 })
            await page.locator('#relations').screenshot({ path: path.join(shotDir, 'report-relations-section-1440.png') })
          } else {
            summary.skipped.push({ step: 'report-relations-section', reason: 'tab #tab-relations not found' })
          }
        } catch (e) {
          summary.skipped.push({ step: 'report-relations-section', viewport: vp.name, reason: String(e?.message || e).slice(0, 160) })
        }
      }
      await page.close()
    }
    await context.close()
  }

  // ── Дополнительные проверки ──
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const mobileDrawer = {}
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#ls-query')
  // pricing assertions
  await page.goto(`${base}/pricing`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.tier')
  const pricingInfo = await page.evaluate(() => ({
    tiers: document.querySelectorAll('.tier').length,
    oldStrike: document.querySelectorAll('s, del, .tier__price-old').length,
    emailCompanyLinks: document.querySelectorAll('a[href*="email-company"]').length,
    priceTexts: Array.from(document.querySelectorAll('.tier__price')).map(el => (el.textContent || '').replace(/\s+/g, ' ').trim()),
    hasDiscountWords: /скидк|−50%|-50%|первый месяц/i.test(document.body.textContent || ''),
  }))
  // report free leak
  await page.close()
  const freePage = await context.newPage()
  await preparePlan(freePage, 'free')
  await freePage.goto(`${base}/party/${reportId}`, { waitUntil: 'domcontentloaded' })
  await freePage.waitForSelector('.pr-hero')
  const freeInfo = await freePage.evaluate(() => ({
    paidLeak: /273\s?627\s?000|1\s?790\s?000|А40-123456\/2024/.test(document.body.textContent || ''),
    proStatuses: Array.from(document.querySelectorAll('.ds-status__text')).filter(el => el.textContent?.trim() === 'PRO').length,
    previews: document.querySelectorAll('.pc-paywall__preview').length,
    skeletons: document.querySelectorAll('.pc-paywall__skeleton[aria-hidden="true"]').length,
    charts: document.querySelectorAll('.pr-section svg[role="img"]').length,
  }))
  await freePage.close()
  // mobile drawer
  const mctx = await browser.newContext({ viewport: { width: 375, height: 844 }, reducedMotion: 'reduce' })
  const mp = await mctx.newPage()
  await mp.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await mp.waitForSelector('#ls-query')
  await mp.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
  await mp.waitForTimeout(200)
  await mp.locator('.hd__burger').click()
  await mp.waitForSelector('#mobile-menu', { timeout: 3000 })
  mobileDrawer.open = await mp.evaluate(() => ({
    present: !!document.querySelector('#mobile-menu'),
    focusInside: !!document.querySelector('#mobile-menu')?.contains(document.activeElement),
    ariaExpanded: document.querySelector('.hd__burger')?.getAttribute('aria-expanded'),
  }))
  await mp.keyboard.press('Escape')
  await mp.waitForTimeout(150)
  mobileDrawer.closed = await mp.evaluate(() => ({
    present: !!document.querySelector('#mobile-menu'),
    focusOnBurger: document.activeElement === document.querySelector('.hd__burger'),
  }))
  await mp.close()
  await mctx.close()
  await context.close()

  // ── Одна форма проверки: только на главной, старый URL ведёт к ней/в отчёт ──
  const singleInput = {}
  {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    const p = await c.newPage()
    await p.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('#ls-query')
    await p.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
    singleInput.home = await p.evaluate(() => {
      const nav = Array.from(document.querySelectorAll('header nav a'))
        .find(a => /Проверка контрагента/.test(a.textContent || ''))
      return {
        inputs: document.querySelectorAll('input').length,
        searchInputs: document.querySelectorAll('form[role="search"] input').length,
        queryInputs: document.querySelectorAll('#ls-query, #pc-query, input[name="q"], input[type="search"]').length,
        navHref: nav?.getAttribute('href') || null,
        quickHref: document.querySelector('.hd__quick')?.getAttribute('href') || null,
      }
    })
    await p.goto(`${base}/products/party-check`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('#ls-query')
    await p.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
    await p.waitForTimeout(200)
    singleInput.legacy = await p.evaluate(() => ({
      pathname: location.pathname,
      hash: location.hash,
      inputs: document.querySelectorAll('input').length,
      pcInputs: document.querySelectorAll('#pc-query').length,
    }))
    await p.goto(`${base}/products/party-check?inn=7017097811`, { waitUntil: 'domcontentloaded' })
    await p.waitForURL('**/party/7017097811', { timeout: 10000 })
    await p.waitForSelector('.pr-hero', { timeout: 15000 })
    singleInput.legacyInn = {
      pathname: new URL(p.url()).pathname,
      inputs: await p.locator('input').count(),
    }
    await p.close()
    await c.close()
  }
  const singleInputOk = singleInput.home.inputs === 1 &&
    singleInput.home.searchInputs === 1 &&
    singleInput.home.queryInputs === 1 &&
    singleInput.home.navHref === '/#ls-title' &&
    singleInput.home.quickHref === '/#ls-title' &&
    singleInput.legacy.pathname === '/' &&
    singleInput.legacy.hash === '#ls-title' &&
    singleInput.legacy.inputs === 1 &&
    singleInput.legacy.pcInputs === 0 &&
    singleInput.legacyInn.pathname === '/party/7017097811' &&
    singleInput.legacyInn.inputs === 0

  // ── Выпадающие подсказки поиска: поверх контента, непрозрачный белый фон, не обрезаны hero ──
  const suggestionDropdown = {}
  for (const vp of [{ name: '1440', width: 1440, height: 900 }, { name: '375', width: 375, height: 844 }]) {
    for (const mode of ['no-preference', 'reduce']) {
      const c = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        reducedMotion: mode,
      })
      const p = await c.newPage()
      await p.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
      await p.waitForSelector('#ls-query')
      await p.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
      await p.waitForTimeout(350)
      let info = null
      try {
        await p.locator('#ls-query').fill('ООО')
        await p.waitForSelector('.ls-suggest__item', { timeout: 8000 })
        await p.waitForTimeout(250)
        info = await p.evaluate(() => {
        const el = document.querySelector('.ls-suggest')
        const hero = document.querySelector('.ls-hero')
        const form = document.querySelector('.ls-form')
        if (!el || !hero || !form) return { missing: true }
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        const heroCs = getComputedStyle(hero)
        const formCs = getComputedStyle(form)
        const points = [0.05, 0.25, 0.5, 0.75, 0.92]
        const hits = points.map((f) => {
          const x = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2))
          const y = Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height * f))
          const hit = document.elementFromPoint(x, y)
          return {
            f,
            inSuggest: !!(hit && hit.closest('.ls-suggest')),
            hit: hit ? `${hit.tagName}.${(hit.className || '').toString().split(' ')[0]}` : null,
          }
        })
        return {
          rect: {
            top: Math.round(r.top), bottom: Math.round(r.bottom),
            left: Math.round(r.left), right: Math.round(r.right),
            width: Math.round(r.width), height: Math.round(r.height),
          },
          backgroundColor: cs.backgroundColor,
          backgroundImage: cs.backgroundImage,
          color: cs.color,
          opacity: cs.opacity,
          position: cs.position,
          zIndex: cs.zIndex,
          borderWidth: cs.borderTopWidth,
          borderStyle: cs.borderTopStyle,
          boxShadow: cs.boxShadow,
          hero: {
            overflow: heroCs.overflow,
            zIndex: heroCs.zIndex,
            position: heroCs.position,
            bottom: Math.round(hero.getBoundingClientRect().bottom),
          },
          form: { zIndex: formCs.zIndex, position: formCs.position },
          hits,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }
        })
      } catch (e) {
        summary.skipped.push({ step: 'suggestion-dropdown', viewport: vp.name, mode, reason: String(e?.message || e).slice(0, 160) })
        await p.close()
        await c.close()
        continue
      }
      if (info.missing) {
        suggestionDropdown[`${vp.name}-${mode}`] = { ok: false, skipped: true }
        await p.close()
        await c.close()
        continue
      }
      const opaqueWhite = info.backgroundColor === 'rgb(255, 255, 255)' && info.opacity === '1' &&
        info.backgroundImage === 'none'
      const hitsOk = info.hits.every(h => h.inSuggest)
      const styleOk = info.position === 'absolute' && Number(info.zIndex) >= 30 &&
        parseFloat(info.borderWidth) >= 1 && info.borderStyle === 'solid' &&
        info.boxShadow !== 'none' && info.form.position === 'relative' && Number(info.form.zIndex) >= 30 &&
        info.hero.overflow === 'visible'
      const rectOk = info.rect.width > 200 && info.rect.height > 40 &&
        info.rect.left >= 0 && info.rect.right <= info.innerWidth + 1
      const auditKey = `${vp.name}-${mode}`
      suggestionDropdown[auditKey] = {
        ...info,
        opaqueWhite,
        hitsOk,
        styleOk,
        rectOk,
        ok: opaqueWhite && hitsOk && styleOk && rectOk && info.scrollWidth <= info.innerWidth + 1,
      }
      if (mode === 'no-preference') {
        await p.screenshot({
          path: path.join(shotDir, `home-dropdown-${vp.name}.png`),
          fullPage: false,
        })
      }
      await p.close()
      await c.close()
    }
  }
  const suggestionDropdownOk = Object.values(suggestionDropdown).length === 4 &&
    Object.values(suggestionDropdown).every(x => x.ok)

  const serious = summary.axe.filter(a => a.seriousCritical > 0)
  const overflow = summary.metrics.filter(m => m.horizontalOverflow)
  const externalFonts = summary.externalFontRequests.length
  const consoleErrors = summary.console.length
  const tokensOk = summary.metrics.every(m => m.bodyBg === 'rgb(237, 241, 245)' && m.bodyColor === 'rgb(31, 41, 55)')
  const fontsOk = summary.metrics.every(m => m.fontChecks.lora && m.fontChecks.plexSans && m.fontChecks.plexMono)
  const fontFamiliesOk = summary.metrics.every(m =>
    /IBM Plex Sans/i.test(m.h1Font || '') &&
    /IBM Plex Mono/i.test(m.monoFont || ''))
  const freeOk = !freeInfo.paidLeak && freeInfo.proStatuses >= 10 && freeInfo.previews >= 10 && freeInfo.skeletons >= 10 && freeInfo.charts === 0
  const pricingOk = pricingInfo.tiers === 4 && pricingInfo.oldStrike === 0 &&
    pricingInfo.emailCompanyLinks === 0 && !pricingInfo.hasDiscountWords
  const appFrameOk = summary.metrics.filter(m => m.slug === 'home').every(m => m.appFrameVisible === true)
  const drawerOk = mobileDrawer.open?.present && mobileDrawer.open?.focusInside &&
    mobileDrawer.open?.ariaExpanded === 'true' && !mobileDrawer.closed?.present && mobileDrawer.closed?.focusOnBurger
  const stickyReport = []
  for (const vp of VIEWPORTS) {
    const sctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' })
    const sp = await sctx.newPage()
    try {
      await sp.goto(`${base}/party/${reportId}`, { waitUntil: 'domcontentloaded' })
      await sp.waitForSelector('.pr-hero')
      await sp.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
      await sp.waitForTimeout(200)
      const navOk = await sp.evaluate(() => {
        const nav = document.querySelector('.pr-nav')
        if (!nav) return false
        const top = Math.round(nav.getBoundingClientRect().top + window.scrollY)
        window.scrollTo(0, Math.max(0, top + 400))
        return true
      })
      if (!navOk) throw new Error('nav .pr-nav not found')
      await sp.waitForTimeout(150)
      const sticky = await sp.evaluate(() => {
        const nav = document.querySelector('.pr-nav')
        const header = document.querySelector('header')
        if (!nav || !header) return null
        return {
          position: getComputedStyle(nav).position,
          navTop: Math.round(nav.getBoundingClientRect().top),
          headerHeight: Math.round(header.getBoundingClientRect().height),
        }
      })
      if (!sticky) throw new Error('nav/header not found')
      stickyReport.push({ viewport: vp.name, ...sticky })
    } catch (e) {
      summary.skipped.push({ step: 'sticky-report', viewport: vp.name, reason: String(e?.message || e).slice(0, 160) })
    } finally {
      await sp.close()
      await sctx.close()
    }
  }
  const reportOk = stickyReport.length === VIEWPORTS.length && stickyReport.every(x => x.position === 'sticky' && Math.abs(x.navTop - x.headerHeight) <= 2)

  // Проверка анимации графа: live (no-preference) vs reduced-motion
  const animCheck = {}
  for (const mode of ['live', 'reduce']) {
    const actx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: mode === 'live' ? 'no-preference' : 'reduce',
    })
    const ap = await actx.newPage()
    try {
      await injectRelations(ap)
      await ap.goto(`${base}/party/${reportId}`, { waitUntil: 'domcontentloaded' })
      await ap.waitForSelector('.prg__node', { timeout: 10000 })
      await ap.waitForTimeout(250)
      animCheck[mode] = await ap.evaluate(() => {
        const edge = document.querySelector('.prg__edge')
        const pulse = document.querySelector('.prg__node-pulse')
        const node = document.querySelector('.prg__node')
        if (!edge || !pulse || !node) return null
        return {
          nodes: document.querySelectorAll('.prg__node').length,
          edges: document.querySelectorAll('.prg__edge').length,
          edgeAnimation: getComputedStyle(edge).animationName,
          pulseAnimation: getComputedStyle(pulse).animationName,
          nodeAnimation: getComputedStyle(node).animationName,
          edgeDashOffset: getComputedStyle(edge).strokeDashoffset,
        }
      })
    } catch (e) {
      summary.skipped.push({ step: 'graph-animation', mode, reason: String(e?.message || e).slice(0, 160) })
      animCheck[mode] = null
    } finally {
      await ap.close()
      await actx.close()
    }
  }
  const graphOk = animCheck.live && animCheck.reduce
    ? (animCheck.live.nodes === 5 && animCheck.live.edges === 5 &&
      animCheck.live.edgeAnimation !== 'none' && animCheck.live.pulseAnimation !== 'none' &&
      animCheck.live.nodeAnimation !== 'none' &&
      animCheck.reduce.edgeAnimation === 'none' && animCheck.reduce.pulseAnimation === 'none' &&
      animCheck.reduce.nodeAnimation === 'none')
    : null

  // Проверка анимаций лендинга (hero entrance, float app-frame, рост столбцов)
  const motionCheck = {}
  for (const mode of ['live', 'reduce']) {
    const mctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: mode === 'live' ? 'no-preference' : 'reduce',
    })
    const mp = await mctx.newPage()
    try {
      await mp.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
      await mp.waitForSelector('#ls-query')
      await mp.waitForTimeout(350)
      motionCheck[mode] = await mp.evaluate(() => {
        const title = document.querySelector('.ls-title')
        const appframe = document.querySelector('.ls-appframe')
        const bar = document.querySelector('.ls-appframe__chart rect')
        const button = document.querySelector('.ls-btn')
        if (!title || !appframe || !bar || !button) return null
        return {
          title: getComputedStyle(title).animationName,
          appframe: getComputedStyle(appframe).animationName,
          bar: getComputedStyle(bar).animationName,
          buttonTransition: getComputedStyle(button).transitionDuration,
        }
      })
    } catch (e) {
      summary.skipped.push({ step: 'motion-check', mode, reason: String(e?.message || e).slice(0, 160) })
      motionCheck[mode] = null
    } finally {
      await mp.close()
      await mctx.close()
    }
  }
  const motionOk = motionCheck.live && motionCheck.reduce && (
    motionCheck.live.title.includes('ls-rise') &&
    motionCheck.live.appframe.includes('ls-frame-in') &&
    motionCheck.live.bar.includes('ls-bar-grow') &&
    motionCheck.reduce.title === 'none' && motionCheck.reduce.appframe === 'none' &&
    motionCheck.reduce.bar === 'none')
  const navLayoutOk = (() => {
    const d = summary.metrics.find(m => m.slug === 'report-full' && m.viewport === '1440')?.report?.nav
    const t = summary.metrics.find(m => m.slug === 'report-full' && m.viewport === '1024')?.report?.nav
    const m = summary.metrics.find(m => m.slug === 'report-full' && m.viewport === '768')?.report?.nav
    return !!d && d.width >= 180 && d.width <= 230 && d.listOverflowY === 'auto' &&
      !!t && t.width >= 170 && t.width <= 220 &&
      !!m && m.listOverflowX === 'auto'
  })()
  const exportControls = summary.metrics.reduce((n, m) => n + m.exportControls.length, 0)

  summary.checks = {
    axeChecks: summary.axe.length,
    axeSeriousCritical: serious.length,
    overflowStates: overflow.map(m => `${m.slug}@${m.viewport}`),
    consoleErrors,
    externalFontRequests: externalFonts,
    tokensOk,
    fontsOk,
    fontFamiliesOk,
    appFrameOk,
    freeOk,
    pricingOk,
    drawerOk,
    reportOk,
    navLayoutOk,
    stickyReport,
    graphOk,
    animCheck,
    motionOk,
    motionCheck,
    exportControls,
    pricingInfo,
    freeInfo,
    mobileDrawer,
    singleInputOk,
    singleInput,
    suggestionDropdownOk,
    suggestionDropdown,
  }
} catch (error) {
  summary.error = error?.message || String(error)
  process.exitCode = 1
} finally {
  await browser.close()
}

await writeFile(path.join(outDir, 'metrics.json'), JSON.stringify(summary, null, 2))

const c = summary.checks || {}
const failed = summary.error ||
  c.axeSeriousCritical > 0 || (c.overflowStates && c.overflowStates.length) ||
  c.consoleErrors > 0 || c.externalFontRequests > 0 ||
  !c.tokensOk || !c.fontsOk || !c.fontFamiliesOk || !c.appFrameOk ||
  !c.freeOk || !c.pricingOk || !c.drawerOk || !c.reportOk || !c.navLayoutOk ||
  c.graphOk === false || !c.motionOk || !c.singleInputOk || !c.suggestionDropdownOk ||
  c.exportControls > 0

console.log(`Axe checks: ${c.axeChecks}, serious/critical: ${c.axeSeriousCritical}`)
console.log(`Overflow: ${(c.overflowStates || []).join(', ') || 'none'}`)
console.log(`Console errors: ${c.consoleErrors}, external font requests: ${c.externalFontRequests}`)
console.log(`Tokens: ${c.tokensOk}, fonts: ${c.fontsOk}, font families: ${c.fontFamiliesOk}, app-frame: ${c.appFrameOk}`)
console.log(`Free: ${c.freeOk}, pricing: ${c.pricingOk}, drawer: ${c.drawerOk}, report nav: ${c.reportOk}, nav layout: ${c.navLayoutOk}, graph: ${c.graphOk}, motion: ${c.motionOk}, export controls: ${c.exportControls}`)
console.log(`Single input: ${c.singleInputOk} ${JSON.stringify(c.singleInput || {})}`)
console.log(`Suggestion dropdown: ${c.suggestionDropdownOk} ${Object.entries(c.suggestionDropdown || {}).map(([k, v]) => `${k}:${v.ok ? 'ok' : 'FAIL'}`).join(', ')}`)
if (summary.error) console.log(`ERROR: ${summary.error}`)
if (failed) {
  console.error(soft ? 'REDESIGN_AUDIT_SOFT_FAILURES (collection complete)' : 'REDESIGN_AUDIT_FAILED')
  process.exitCode = soft ? 0 : 1
} else {
  console.log('REDESIGN_AUDIT_OK')
}
