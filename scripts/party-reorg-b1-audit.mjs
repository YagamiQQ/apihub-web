#!/usr/bin/env node
/**
 * B1 evidence audit for party-site-reorg-web:
 * - axe-core WCAG 2.0/2.1/2.2 A+AA on key pages at 1440/768/375
 * - shell/navigation checks (menu items, hidden suggestions/addresses)
 * - mobile drawer keyboard test (focus trap, Escape, return focus)
 * - screenshots and layout metrics (horizontal overflow, h1, landmarks)
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3001 OUT_DIR=openspec/changes/party-site-reorg-web/evidence/B1 \
 *     node scripts/party-reorg-b1-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || 'openspec/changes/party-site-reorg-web/evidence/B1'
const axeDir = path.join(outDir, 'axe')
const shotDir = path.join(outDir, 'screenshots')
await mkdir(axeDir, { recursive: true })
await mkdir(shotDir, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '768', width: 768, height: 1024 },
  { name: '375', width: 375, height: 844 },
]

const PAGES = [
  { path: '/', slug: 'home', shot: true },
  { path: '/products/party-check', slug: 'party-check', shot: true, viewportShot: true },
  { path: '/products/find-party', slug: 'find-party', shot: true, viewportShot: true },
  { path: '/pricing', slug: 'pricing', shot: true },
  { path: '/design-system', slug: 'design-system', shot: true },
  { path: '/docs/find-party', slug: 'docs-find-party', shot: false },
  { path: '/faq', slug: 'faq', shot: false },
  { path: '/legal', slug: 'legal', shot: false },
]

const browser = await chromium.launch()
const summary = {
  base,
  generatedAt: new Date().toISOString(),
  axe: [],
  metrics: [],
  shell: {},
  drawer: {},
  keyboard: {},
}

function isExternal(url) {
  try {
    const u = new URL(url)
    return !['127.0.0.1', 'localhost'].includes(u.hostname)
  } catch {
    return false
  }
}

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
    const url = `${base}${p.path}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForTimeout(400)
    await page.addScriptTag({ content: axeSource })
    const axe = await page.evaluate(async () => {
      return await axe.run(document, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      })
    })
    const blocking = axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    const axeFile = path.join(axeDir, `${p.slug}-${vp.name}.json`)
    await writeFile(axeFile, JSON.stringify(axe, null, 2))

    const metrics = await page.evaluate(() => {
      const header = document.querySelector('header')
      const footer = document.querySelector('footer')
      const headerLinks = Array.from(header?.querySelectorAll('a, button') || [])
        .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      const footerLinks = Array.from(footer?.querySelectorAll('a') || [])
        .map(el => el.getAttribute('href') || '')
      const allNavLinks = Array.from(document.querySelectorAll('header a, footer a, nav a'))
        .map(el => el.getAttribute('href') || '')
      return {
        title: document.title,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        h1Count: document.querySelectorAll('h1').length,
        landmarks: {
          header: !!document.querySelector('header'),
          nav: !!document.querySelector('nav'),
          main: !!document.querySelector('main'),
          footer: !!document.querySelector('footer'),
        },
        headerLinks,
        hiddenProductLinks: allNavLinks.filter(h =>
          h.includes('/products/suggestions') || h.includes('/products/email-company') ||
          h.includes('/docs/suggest') || h.includes('suggest-address'),
        ),
        footerLinks,
      }
    })

    summary.metrics.push({
      path: p.path,
      viewport: vp.name,
      ...metrics,
    })
    summary.axe.push({
      path: p.path,
      viewport: vp.name,
      file: path.relative('.', axeFile),
      violations: axe.violations.length,
      seriousCritical: blocking.length,
      blocking: blocking.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
    })

    if (p.shot && (vp.name === '375' || vp.name === '768' || vp.name === '1440')) {
      const shotFile = path.join(shotDir, `${p.slug}-${vp.name}.png`)
      await page.screenshot({ path: shotFile, fullPage: !p.viewportShot })
    }
    await page.close()
  }

  if (vp.width === 1440) {
    const page = await context.newPage()
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(300)
    summary.shell.desktop = await page.evaluate(() => {
      const header = document.querySelector('header')
      const nav = header?.querySelector('nav')
      const items = Array.from(nav?.querySelectorAll('a') || []).map(a => ({
        text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
        href: a.getAttribute('href'),
      }))
      const buttons = Array.from(header?.querySelectorAll('button') || []).map(b => ({
        text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
        visible: b.offsetParent !== null,
      }))
      return {
        navItems: items,
        headerButtons: buttons,
        burgerVisible: !!document.querySelector('.hd__burger')?.offsetParent,
      }
    })
    await page.close()
  }

  if (vp.width === 375) {
    const page = await context.newPage()
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__, { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
    const burger = page.locator('.hd__burger')
    const burgerVisible = await burger.isVisible()
    await burger.click()
    const opened = await page.waitForSelector('#mobile-menu', { timeout: 2000 }).then(() => true).catch(() => false)
    if (!opened) {
      await burger.click()
      await page.waitForSelector('#mobile-menu', { timeout: 3000 }).catch(() => {})
    }
    await page.waitForTimeout(150)
    const drawerOpen = await page.evaluate(() => {
      const dialog = document.querySelector('#mobile-menu')
      const links = Array.from(dialog?.querySelectorAll('a') || []).map(a => ({
        text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
        href: a.getAttribute('href'),
      }))
      return {
        present: !!dialog,
        role: dialog?.getAttribute('role'),
        ariaModal: dialog?.getAttribute('aria-modal'),
        ariaExpanded: document.querySelector('.hd__burger')?.getAttribute('aria-expanded'),
        focusInside: !!dialog && dialog.contains(document.activeElement),
        links,
        hiddenLinks: links.filter(l =>
          (l.href || '').includes('/products/suggestions') ||
          (l.href || '').includes('/docs/suggest') ||
          (l.href || '').includes('suggest-address'),
        ),
      }
    })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    const drawerClosed = await page.evaluate(() => ({
      present: !!document.querySelector('#mobile-menu'),
      ariaExpanded: document.querySelector('.hd__burger')?.getAttribute('aria-expanded'),
      focusOnBurger: document.activeElement === document.querySelector('.hd__burger'),
    }))
    summary.drawer = { burgerVisible, ...drawerOpen, closed: drawerClosed }
    await page.close()
  }
}

// keyboard-first flow on desktop: skip-link -> logo focus ring
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await context.route('**/*', (route) => isExternal(route.request().url()) ? route.abort() : route.continue())
  const page = await context.newPage()
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(300)
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => {
    const el = document.activeElement
    const style = el ? getComputedStyle(el) : null
    return {
      tag: el?.tagName,
      text: (el?.textContent || '').trim(),
      outlineStyle: style?.outlineStyle,
      outlineWidth: style?.outlineWidth,
    }
  })
  await page.keyboard.press('Tab')
  const second = await page.evaluate(() => {
    const el = document.activeElement
    const style = el ? getComputedStyle(el) : null
    return {
      tag: el?.tagName,
      text: (el?.textContent || '').trim(),
      href: el?.getAttribute?.('href'),
      outlineStyle: style?.outlineStyle,
      outlineWidth: style?.outlineWidth,
    }
  })
  summary.keyboard = { firstTab: first, secondTab: second }
  await page.close()
  await context.close()
}

await browser.close()

const blockers = summary.axe.filter(a => a.seriousCritical > 0)
await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(summary, null, 2))

console.log(`Axe checks: ${summary.axe.length}, serious/critical: ${blockers.length}`)
for (const b of blockers) {
  console.log(`BLOCKER ${b.path} @${b.viewport}: ${b.blocking.map(x => `${x.impact}:${x.id}(${x.nodes})`).join(', ')}`)
}
console.log(`Overflow pages: ${summary.metrics.filter(m => m.horizontalOverflow).map(m => `${m.path}@${m.viewport}`).join(', ') || 'none'}`)
console.log(`Hidden product links in nav/footer: ${summary.metrics.reduce((n, m) => n + m.hiddenProductLinks.length, 0)}`)
console.log(`Drawer: ${JSON.stringify(summary.drawer)}`)
console.log(`Keyboard: ${JSON.stringify(summary.keyboard)}`)
if (blockers.length) process.exitCode = 1
