#!/usr/bin/env node
/** 11.5 visual stand verification (dev server, because /design-system is 404 in production). */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const base = (process.env.STAND_BASE || 'http://127.0.0.1:3140').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-stand'
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const results = []
try {
  const result = await (async () => {
    const checks = []
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      const resp = await page.goto(`${base}/design-system`, { waitUntil: 'domcontentloaded' })
      assert.equal(resp.status(), 200, `/design-system expected 200 in dev, got ${resp.status()}`)
      await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
      await page.waitForLoadState('load')
      await page.waitForFunction(() => document.querySelectorAll('.ds-btn').length >= 11, null, { timeout: 15000 })
      await page.waitForTimeout(150)
      await page.addStyleTag({ content: '#nuxt-devtools-container, #nuxt-devtools-anchor, #vue-tracer-overlay, nuxt-devtools-inspect-panel, nuxt-devtools { display: none !important; }' })
      const info = await page.evaluate(() => {
        const text = document.body.innerText
        const required = ['Обычная', 'Hover', 'Focus', 'Active', 'Disabled', 'Загрузка', 'Ошибка',
          'Поля', 'Теги и алерты', 'Вкладки', 'Таблица', 'Диалог', 'Локальные отклонения']
        const states = ['normal', 'hover', 'focus', 'active', 'loading', 'disabled', 'error']
        const present = {
          buttons: document.querySelectorAll('.ds-components button.ds-btn, .ds-btn').length,
          fields: document.querySelectorAll('.ds-field input').length,
          alerts: document.querySelectorAll('.ds-alert').length,
          tabs: document.querySelectorAll('.ds-tab').length,
          tables: document.querySelectorAll('table').length,
          dialogs: document.querySelectorAll('[role="dialog"].ds-dialog').length,
        }
        return {
          missingTexts: required.filter(x => !text.includes(x)),
          statesMissing: states.filter(s => !document.querySelector(`.ds-btn--${s}`) && s !== 'normal'),
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          present,
        }
      })
      assert.deepEqual(info.missingTexts, [], `stand missing texts at ${viewport.width}`)
      assert.deepEqual(info.statesMissing, [], `stand missing states at ${viewport.width}`)
      // Hover/Focus/Active/Loading/Disabled/Error are all explicitly represented; normal is base .ds-btn.
      assert.ok(info.present.buttons >= 11)
      assert.equal(info.present.fields, 4)
      assert.equal(info.present.alerts, 4)
      assert.equal(info.present.tabs, 3)
      assert.ok(info.present.tables >= 1)
      assert.equal(info.present.dialogs, 1)
      assert.equal(info.overflow, false)
      await page.addScriptTag({ path: axePath })
      const axe = await page.evaluate(async () => window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }))
      const serious = axe.violations.filter(v => ['serious', 'critical'].includes(v.impact))
      assert.deepEqual(serious.map(v => v.id), [], `stand axe serious at ${viewport.width}`)
      if (viewport.width === 1440) {
        const hoverStyle = await page.locator('.ds-btn--hover').evaluate(el => { const s = getComputedStyle(el); return { bg: s.backgroundColor, border: s.borderColor } })
        const baseStyle = await page.locator('.ds-btn').first().evaluate(el => { const s = getComputedStyle(el); return { bg: s.backgroundColor, border: s.borderColor } })
        const focusStyle = await page.locator('.ds-btn--focus').evaluate(el => { const s = getComputedStyle(el); return { outline: s.outlineStyle, width: s.outlineWidth } })
        assert.notDeepEqual(hoverStyle, baseStyle, 'hover state must differ from normal')
        assert.notEqual(focusStyle.outline, 'none', 'focus state must show outline')
      }
      await page.screenshot({ path: `${out}/design-system-${viewport.width}.png`, fullPage: false })
      assert.deepEqual(errors, [])
      checks.push({ width: viewport.width, ...info, axeIncomplete: axe.incomplete.map(i => i.id) })
      await ctx.close()
    }
    return { checks }
  })()
  results.push({ name: '11.5-visual-stand-states', passed: true, value: result })
  console.log('OK 11.5-visual-stand-states', JSON.stringify(result))
} catch (e) {
  results.push({ name: '11.5-visual-stand-states', passed: false, error: String(e?.message || e).slice(0, 700) })
  console.error('FAIL 11.5-visual-stand-states', String(e?.message || e).slice(0, 500))
  process.exitCode = 1
} finally {
  await browser.close()
}
await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
