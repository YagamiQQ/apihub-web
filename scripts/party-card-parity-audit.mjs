#!/usr/bin/env node
/**
 * party-card-parity audit:
 * - все вкладки карточки /party/7721581040 (live-подобный mock) на 1440/1024/390;
 * - demo ?demo=1;
 * - граф связей: раскладка без наложений, клики по персоне/адресу/компании,
 *   drawer (Escape/overlay/фокус-трап/возврат фокуса/мобильный bottom-sheet), фильтр;
 * - overflow, консоль, axe (serious/critical).
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3101 OUT_DIR=.../evidence node scripts/party-card-parity-audit.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')
const base = (process.env.WEB_BASE || 'http://127.0.0.1:3101').replace(/\/$/, '')
const outDir = process.env.OUT_DIR || '/tmp/party-card-parity-evidence'
const shotDir = path.join(outDir, 'screenshots')
await mkdir(shotDir, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '1024', width: 1024, height: 900 },
  { name: '390', width: 390, height: 844 },
]

const TABS = [
  'summary', 'arbitration', 'finance', 'relations', 'trademarks', 'founders',
  'reliability', 'sanctions', 'taxes', 'procurement', 'fssp', 'inspections',
  'licenses', 'branches', 'history', 'requisites', 'activities',
]

async function runAxe(page) {
  await page.addScriptTag({ content: axeSource })
  return await page.evaluate(async () => {
    const res = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    })
    return res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help }))
  })
}

const report = { generatedAt: new Date().toISOString(), base, tabs: {}, interactions: {}, demo: null, errors: [] }
const browser = await chromium.launch()

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', e => consoleErrors.push(String(e)))

  for (const tab of TABS) {
    await page.goto(`${base}/party/7721581040?tab=${tab}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.rp-tabpanel', { timeout: 15000 })
    await page.waitForTimeout(350)
    const shot = path.join(shotDir, `${vp.name}-${tab}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    const metrics = await page.evaluate(() => {
      const panel = document.querySelector('.rp-tabpanel')
      const text = (panel?.textContent || '').replace(/\s+/g, ' ').trim()
      const buttons = Array.from(document.querySelectorAll('.rp-tabpanel a, .rp-tabpanel button'))
        .map(el => ({ text: (el.textContent || '').replace(/\s+/g, ' ').trim(), tag: el.tagName, href: el.getAttribute('href') }))
      const visibleNoData = Array.from(document.querySelectorAll('.pc-nodata'))
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
        .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      const headings = Array.from(document.querySelectorAll('.rp-tabpanel h2, .rp-tabpanel h3'))
        .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        textLength: text.length,
        headings,
        noData: visibleNoData,
        buttonsCount: buttons.length,
        masked: document.querySelectorAll('.pmf__row--masked').length,
        publicFields: document.querySelectorAll('.pmf__row--public').length,
      }
    })
    let axe = []
    if (vp.name === '1440' && ['summary', 'relations', 'taxes', 'requisites', 'founders', 'activities', 'reliability', 'finance'].includes(tab)) {
      axe = await runAxe(page)
    }
    report.tabs[`${vp.name}-${tab}`] = { ...metrics, axe: axe.filter(v => ['serious', 'critical'].includes(v.impact)) }
  }

  report.interactions[`console-${vp.name}`] = consoleErrors
  await context.close()
}

/* ===== Интеракции связей (1440 и 390) ===== */
for (const vp of [VIEWPORTS[0], VIEWPORTS[2]]) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
  const page = await context.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e)))

  await page.goto(`${base}/party/7721581040?tab=relations`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.prg__node', { timeout: 15000 })
  await page.waitForTimeout(500)

  const nodeBoxes = await page.locator('.prg__node').evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect()
    return { key: el.getAttribute('data-entity-key'), role: el.getAttribute('role'), tabindex: el.getAttribute('tabindex'), x: r.x, y: r.y, w: r.width, h: r.height }
  }))
  const overlaps = []
  for (let i = 0; i < nodeBoxes.length; i++) {
    for (let j = i + 1; j < nodeBoxes.length; j++) {
      const a = nodeBoxes[i], b = nodeBoxes[j]
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
      if (ix > 2 && iy > 2) overlaps.push([a.key, b.key])
    }
  }
  await page.screenshot({ path: path.join(shotDir, `${vp.name}-relations.png`), fullPage: true })

  // клик по персоне
  const personNode = page.locator('.prg__node[data-entity-key="person:innfl:710601313966"]')
  await (vp.name === '390' ? personNode.locator('.prg__node-dot') : personNode).click()
  await page.waitForSelector('.ped-item', { timeout: 8000 })
  await page.waitForTimeout(300)
  const personTitle = await page.locator('.ped-panel__title').textContent()
  const personCompanies = await page.locator('.ped-item__name').allTextContents()
  await page.screenshot({ path: path.join(shotDir, `${vp.name}-drawer-person.png`) })
  // focus trap / Escape / возврат фокуса
  await page.keyboard.press('Tab')
  const focusInside = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="entity-drawer"]')))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const closedByEscape = (await page.locator('[data-testid="entity-drawer"]').count()) === 0
  const focusReturned = await page.evaluate(() => document.activeElement?.getAttribute('data-entity-key') || '')

  // клик по адресу
  const addrNode = page.locator('.prg__node[data-entity-key^="address:"]')
  await (vp.name === '390' ? addrNode.locator('.prg__node-dot') : addrNode).click()
  await page.waitForSelector('.ped-item', { timeout: 8000 })
  await page.waitForTimeout(300)
  const addressTitle = await page.locator('.ped-panel__title').textContent()
  const addressCompanies = await page.locator('.ped-item__name').allTextContents()
  await page.screenshot({ path: path.join(shotDir, `${vp.name}-drawer-address.png`) })
  // закрытие кликом вне (на мобильном bottom sheet overlay сверху)
  await page.mouse.click(vp.width / 2, 8)
  await page.waitForTimeout(350)
  const closedByOverlay = (await page.locator('[data-testid="entity-drawer"]').count()) === 0

  // фильтр «Учредитель»: узлы не наложены
  await page.selectOption('[data-testid="relations-kind-filter"]', { label: 'Учредитель' })
  await page.waitForTimeout(400)
  const founderBoxes = await page.locator('.prg__node').evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect()
    return { key: el.getAttribute('data-entity-key'), x: r.x, y: r.y, w: r.width, h: r.height }
  }))
  const founderOverlaps = []
  for (let i = 0; i < founderBoxes.length; i++) {
    for (let j = i + 1; j < founderBoxes.length; j++) {
      const a = founderBoxes[i], b = founderBoxes[j]
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
      if (ix > 2 && iy > 2) founderOverlaps.push([a.key, b.key])
    }
  }
  const founderRows = await page.locator('.prl-table tbody tr').count()
  await page.screenshot({ path: path.join(shotDir, `${vp.name}-relations-founder.png`), fullPage: true })

  report.interactions[`relations-${vp.name}`] = {
    nodeBoxes, overlaps, personTitle, personCompanies, focusInside, closedByEscape, focusReturned,
    addressTitle, addressCompanies, closedByOverlay, founderBoxes, founderOverlaps, founderRows, errors,
  }
  await context.close()
}

/* ===== demo ?demo=1 ===== */
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`${base}/party/7017097811?demo=1`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.rp-tabpanel', { timeout: 15000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(shotDir, '1440-demo-summary.png'), fullPage: true })
  const tabs = await page.locator('[role="tab"]').count()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  report.demo = {
    tabs,
    overflow,
    errors,
    title: await page.locator('h1').first().textContent(),
  }
  await context.close()
}

await browser.close()
report.errors = Object.entries(report.interactions)
  .filter(([k, v]) => k.startsWith('console-') && Array.isArray(v) && v.length)
  .map(([k, v]) => ({ key: k, errors: v }))
await writeFile(path.join(outDir, 'audit-report.json'), JSON.stringify(report, null, 2))
console.log('WROTE', path.join(outDir, 'audit-report.json'))
console.log('SUMMARY', JSON.stringify({
  tabIssues: Object.entries(report.tabs).filter(([, v]) => v.overflow || v.noData.length || v.axe.length).map(([k, v]) => ({ k, overflow: v.overflow, noData: v.noData, axe: v.axe })),
  errors: report.errors,
  interactions: report.interactions,
  demo: report.demo,
}, null, 2))
