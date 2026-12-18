// Start analytical-fixtures.mjs first. Run after npm run build.
import { chromium } from 'playwright'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { checkHomeHistory } from './check-home-history.mjs'

const out = process.env.OUT_DIR || 'design/dashboard'
await mkdir(out, { recursive: true })
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const endpoints = ['http://127.0.0.1:3291', 'http://127.0.0.1:3292']
const servers = endpoints.map((base, i) => spawn(process.execPath, ['.output/server/index.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: new URL(base).port, NUXT_GATEWAY_BASE: `http://127.0.0.1:${4091 + i}` },
  stdio: ['ignore', 'pipe', 'inherit'],
}))
const ready = Promise.all(servers.map(s => once(s.stdout, 'data')))
const browser = await chromium.launch()
const results = []
const report = '/party/7721581040'
const screens = {
  home: ['/', '#ls-query'], selection: ['/companies', '.csc'], pricing: ['/pricing', '.tier'],
  company: [report, '.overview-chart'], free: [report, '.pr-hero__btn--pro'], finance: [report + '?tab=finance', '.compare rect'],
  relations: [report + '?tab=relations', '.prg__node'], partial: ['/party/7017097836', '.pr-hero'],
}
try {
  await ready
  for (const width of [375, 1440, 768, 1024, 1280]) {
    for (const [screen, [path, selector]] of Object.entries(screens)) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
      page.setDefaultTimeout(6000)
      const errors = []
      const scripts = []
      const capture = r => {
        if (r.request().resourceType() === 'script' && r.ok()) scripts.push(r.url())
      }
      page.on('response', capture)
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      const response = await page.goto(endpoints[Number(screen === 'free')] + path)
      const html = await response.text()
      const ornament = html.match(/<div class="engraving"[^>]*>[\s\S]*?<\/div>/)?.[0]
      if (screen === 'home') assert.ok(ornament && gzipSync(ornament).length < 5120)
      if (path.startsWith('/party/')) assert.match(html, /id="pr-company-title"/)
      await page.waitForSelector(selector)
      await page.evaluate(() => document.fonts.ready)
      const stats = await page.evaluate(() => {
        const resources = performance.getEntriesByType('resource')
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          external: resources.filter(r => new URL(r.name).origin !== location.origin).map(r => r.name),
          jsBytes: resources.filter(r => /\.m?js(\?|$)/.test(r.name)).reduce((n,r) => n + r.decodedBodySize, 0),
          motions: document.getAnimations().filter(a => a.effect.getTiming().duration > 5).length,
        }
      })
      page.off('response', capture)
      const jsGzip = (await Promise.all(scripts.map(async url => {
        const response = await fetch(url)
        assert.ok(response.ok)
        return gzipSync(await response.arrayBuffer()).length
      }))).reduce((a,b) => a+b, 0)
      await page.addScriptTag({ path: axe })
      const violations = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] } })
        return violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target) }))
      })
      if (screen === 'free') {
        const expand = page.getByText('Читать полностью', { exact: true })
        if (await expand.count()) await expand.first().click()
        assert.doesNotMatch(await page.locator('.rp-ai').innerText(), /прибыль —/i)
        assert.equal(await page.locator('.pfc,.compare').count(), 0)
        assert.doesNotMatch(await page.locator('body').innerText(), /273\s?627\s?000|А40-123456\/2024/)
      }
      if (screen === 'pricing') assert.equal(await page.locator('.tier').count(), 4)
      if (screen === 'company') {
        await page.evaluate(() => scrollTo({ top: 640, behavior: 'instant' }))
        await page.waitForFunction(() => Math.abs(document.querySelector('.ptab').getBoundingClientRect().top - document.querySelector('.hd').getBoundingClientRect().bottom) < 3)
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
      }
      const evidence = width === 375 || width === 1440
      if (evidence) {
        if (screen === 'finance' || screen === 'relations') await page.locator(screen === 'finance' ? '.compare' : '.prg').first().evaluate(el => el.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: `${out}/${screen}-${width}.png` })
      }
      if (screen === 'finance') {
        await page.locator('.compare .period').last().focus()
        await page.keyboard.press('ArrowLeft')
        await page.waitForSelector('.compare .details')
        assert.match(await page.locator('.compare .details').innerText(), /2024/)
        assert.match(await page.locator('.compare .details').innerText(), /204\s250\s000/)
        if (evidence) await page.screenshot({ path: `${out}/cursor-${width}.png` })
        await page.keyboard.press('Escape')
        assert.equal(await page.locator('.compare .details').count(), 0)
        await page.locator('.compare .range button').last().click()
        assert.equal(await page.locator('.compare .period').count(),3)
        await page.locator('.compare .series button').first().click()
        assert.equal(await page.locator('.compare .series [aria-pressed=false]').count(),1)
      }
      if (screen === 'company' && evidence) {
        await page.getByRole('button',{name:'Суды и риски',exact:true}).click()
        await page.waitForSelector('[data-tile="arbitr"]')
        await page.waitForSelector('[data-tile="fssp"]')
        await page.locator('.summary-groups button').first().click()
        await page.waitForSelector('[data-tile="company"]')
        for (const id of ['finance', 'relations']) {
          await page.locator(`#tab-${id}`).click()
          await page.waitForSelector(`#panel-${id}`)
          await page.waitForURL(url => url.searchParams.get('tab') === id)
        }
        await page.locator('.hd-lookup input').fill('7017097811')
        await page.locator('.hd-lookup button').click()
        await page.waitForURL('**/party/7017097811*')
      }
      if (screen === 'home' && evidence) {
        await page.locator('.sample-toggle').click()
        await page.locator('.metric-switch').click()
        assert.match(await page.locator('.ls-mock-finance__value').innerText(), /35/)
        if (width === 375) {
          await page.locator('.hd__burger').click()
          await page.waitForSelector('.hd-drawer__panel')
          await page.keyboard.press('Escape')
          await page.waitForSelector('.hd-drawer__panel', { state: 'hidden' })
        }
        await page.locator('#ls-query').fill('ДЕЙТА')
        await page.waitForSelector('.ls-suggest__item')
        await page.locator('.ls-suggest__item').first().click({ trial: true })
        await page.locator('.ls-submit').click({ trial: true })
      }
      if (screen === 'pricing' && evidence) {
        await page.getByRole('button', { name: 'За месяц', exact: true }).click()
        assert.deepEqual((await page.locator('.estimate-output strong').allInnerTexts()).map(v=>v.replace(/\D/g,'')),['990','2990','1500'])
        await page.getByRole('button',{name:'500',exact:true}).click()
        assert.match(await page.locator('.tier--highlight .tier__price').innerText(), /2\s?990/)
        await page.getByRole('button',{name:'1',exact:true}).click()
        assert.match(await page.locator('.tier--highlight .tier__price').innerText(), /15/)
        assert.equal(await page.locator('.tier__btn--primary').filter({ hasText: 'Оформить на месяц' }).count(), 2)
      }
      if (screen === 'selection' && evidence) {
        const urls = () => page.locator('.csc').evaluateAll(nodes => nodes.map(n => n.href))
        const before = await urls()
        await page.locator('.view-mode button').last().click()
        await page.waitForSelector('.csc__head')
        assert.deepEqual(await urls(), before)
      }
      if (['home','relations','finance'].includes(screen) && evidence) {
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        const target = { home: '.ls-title', relations: '.prg__edge', finance: '.compare rect' }[screen]
        assert.notEqual(await page.locator(target).first().evaluate(el => getComputedStyle(el).animationName), 'none')
      }
      if (screen === 'home' && evidence) {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await checkHomeHistory(page, endpoints[0], width === 1440)
        await page.screenshot({path:`${out}/home-return-${width}.png`,fullPage:true})
      }
      results.push({ screen, width, ...stats, jsGzip, ornamentGzip: ornament && gzipSync(ornament).length, htmlGzip: gzipSync(html).length, errors, violations })
      await page.close()
    }
  }
} finally {
  await browser.close()
  servers.forEach(s => s.kill())
  await writeFile(`${out}/metrics.json`, JSON.stringify(results, null, 2))
}
const failed = results.filter(r => r.overflow || r.external.length || r.motions || r.errors.length || r.violations.some(v => ['serious','critical'].includes(v.impact)))
console.log(`${results.length} screens; ${failed.length} failures`, JSON.stringify(failed.slice(0, 4)).slice(0, 1500))
if (failed.length) process.exitCode = 1
