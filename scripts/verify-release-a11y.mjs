#!/usr/bin/env node
/** 11.6 button/dialog keyboard, focus, accessible names and touch targets. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-a11y'
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out, { recursive: true })
const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 600) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 400))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const waitHydrated = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(100)
}
async function scanControls(page, label) {
  const data = await page.evaluate(() => {
    const visible = el => { if (el.closest('details:not([open])')) return false; if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkVisibilityCSS: true })) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const nodes = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"]')]
      .filter(visible)
      .filter(el => !el.closest('dialog:not([open])'))
    const noName = []
    const small = []
    for (const el of nodes) {
      const tag = el.tagName.toLowerCase()
      if (['input', 'select', 'textarea'].includes(tag)) {
        const type = el.getAttribute('type') || ''
        if (['hidden'].includes(type)) continue
        const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.labels?.[0]?.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || ''
        if (!name.trim()) noName.push(el.outerHTML.slice(0, 120))
        continue
      }
      const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.innerText?.trim() || el.getAttribute('title') || ''
      if (!name.trim()) noName.push(el.outerHTML.slice(0, 140))
      const r = el.getBoundingClientRect()
      if (r.width < 24 || r.height < 24) small.push({ text: (el.innerText || el.getAttribute('aria-label') || tag).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) })
    }
    return { count: nodes.length, noName, small }
  })
  assert.deepEqual(data.noName, [], `${label}: controls without accessible name`)
  assert.deepEqual(data.small, [], `${label}: touch targets under 24px`)
  return data
}
const browser = await chromium.launch()
try {
  await check('11.6-accessible-names-and-targets-public', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    const summary = {}
    for (const [name, path] of Object.entries({
      home: '/', companies: '/companies', card: '/party/1643003031', pricing: '/pricing',
      faq: '/faq', legal: '/legal', status: '/status', monitoring: '/monitoring', reset: '/reset-password',
    })) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await waitHydrated(page)
      if (name === 'companies') await page.locator('.cs-list__item').first().waitFor()
      if (name === 'card') await page.locator('.rp-report').waitFor()
      summary[name] = await scanControls(page, name)
    }
    await ctx.close()
    return Object.fromEntries(Object.entries(summary).map(([k, v]) => [k, { controls: v.count, small: v.small.length }]))
  })

  await check('11.6-auth-dialog-focus-trap-esc-x', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const trigger = page.locator('.hd__actions button', { hasText: 'Войти' })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dialog = page.locator('dialog[open]')
    await dialog.waitFor()
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'focus inside auth dialog')
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab')
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), `Tab ${i} escaped auth dialog`)
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Shift+Tab')
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), `Shift+Tab ${i} escaped auth dialog`)
    }
    assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement), 'focus must return to auth trigger')
    assert.equal(await page.evaluate(() => document.body.style.overflow), '')
    await trigger.click()
    await dialog.waitFor()
    await dialog.getByRole('button', { name: 'Закрыть' }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement), 'focus must return after X')
    await ctx.close()
    return { focusTrap: true, esc: true, x: true, scrollRestored: true, focusReturned: true }
  })

  await check('11.6-paywall-dialog-focus-trap-esc', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    const trigger = page.locator('button.pr-mask').first()
    await trigger.scrollIntoViewIfNeeded()
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dialog = page.locator('.paywall-dialog')
    await dialog.waitFor()
    assert.equal(await dialog.getAttribute('role'), 'dialog')
    assert.equal(await dialog.getAttribute('aria-modal'), 'true')
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'focus inside paywall')
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab')
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), `Tab ${i} escaped paywall`)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement), 'focus returns to paywall trigger')
    assert.equal(await page.evaluate(() => document.body.style.overflow), '')
    await trigger.click()
    await dialog.waitFor()
    await dialog.getByRole('button', { name: /Закрыть окно/ }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
    await ctx.close()
    return { focusTrap: true, esc: true, x: true, focusReturned: true }
  })

  await check('11.6-pricing-order-dialog-focus-esc-x', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'tok-a11y' }])
    const page = await ctx.newPage()
    await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'a@example.invalid', balance: 100, emailVerified: true }))
    await page.route('**/api/v1/plans/quote**', route => json(route, { sku: 'start', period: 'MONTHLY', checks: 100, total_price: 990 }))
    await page.route('**/api/v1/account/billing-profile**', route => json(route, { configured: true }))
    await page.goto(`${base}/pricing`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: 'За месяц' }).click()
    const tier = page.locator('.tier').filter({ has: page.locator('.tier__name', { hasText: /^PRO Start$/ }) })
    const cta = tier.getByRole('button', { name: /Оформить на месяц/ })
    await cta.focus()
    await page.keyboard.press('Enter')
    const dialog = page.locator('dialog[open]')
    await dialog.waitFor()
    await dialog.getByRole('button', { name: 'Оформить заказ и выставить счёт' }).waitFor()
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'focus inside order dialog')
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab')
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), `Tab ${i} escaped order dialog`)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await cta.evaluate(el => el === document.activeElement), 'focus returns to plan CTA')
    await cta.click()
    await page.locator('dialog[open]').waitFor()
    await page.locator('dialog[open] .pr-modal__close').click()
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.ok(await cta.evaluate(el => el === document.activeElement), 'focus returns after order X')
    await ctx.close()
    return { focusTrap: true, esc: true, x: true, focusReturned: true }
  })

  await check('11.6-card-native-dialogs-tracking-correction', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'tok-card' }])
    const page = await ctx.newPage()
    await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'a@example.invalid', balance: 100, emailVerified: true }))
    await page.route('**/api/v1/party/monitoring', route => json(route, { success: true, data: [] }))
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    // tracking confirmation
    const track = page.locator('[data-track-toggle]')
    await track.focus()
    await page.keyboard.press('Enter')
    const trackDialog = page.locator('dialog[open]').filter({ hasText: 'Отслеживать изменения?' })
    await trackDialog.waitFor()
    assert.ok(await trackDialog.evaluate(el => el.contains(document.activeElement)), 'focus inside tracking dialog')
    await page.keyboard.press('Escape')
    await trackDialog.waitFor({ state: 'hidden' })
    assert.ok(await track.evaluate(el => el === document.activeElement), 'focus returns to track trigger')
    // correction dialog
    const fix = page.getByRole('button', { name: 'Исправить данные' })
    await fix.focus()
    await page.keyboard.press('Enter')
    const corrDialog = page.locator('dialog[open]').filter({ hasText: 'Исправить данные' })
    await corrDialog.waitFor()
    assert.ok(await corrDialog.evaluate(el => el.contains(document.activeElement)), 'focus inside correction dialog')
    await page.keyboard.press('Escape')
    await corrDialog.waitFor({ state: 'hidden' })
    assert.ok(await fix.evaluate(el => el === document.activeElement), 'focus returns to correction trigger')
    await ctx.close()
    return { trackingEscFocus: true, correctionEscFocus: true }
  })

  await check('11.6-enter-space-activation-faq-pricing', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await ctx.newPage()
    await page.goto(`${base}/faq`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const q = page.locator('.faq__q').first()
    await q.focus()
    assert.equal(await q.getAttribute('aria-expanded'), 'false')
    await page.keyboard.press('Space')
    assert.equal(await q.getAttribute('aria-expanded'), 'true')
    await page.keyboard.press('Enter')
    assert.equal(await q.getAttribute('aria-expanded'), 'false')
    await page.goto(`${base}/pricing`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const month = page.getByRole('button', { name: 'За месяц' })
    await month.focus()
    await page.keyboard.press('Enter')
    assert.equal(await month.getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Space')
    assert.equal(await month.getAttribute('aria-pressed'), 'true')
    await ctx.close()
    return { faqSpaceEnter: true, pricingKeyboard: true }
  })

  await check('11.6-axe-visible-labels', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    const issues = {}
    for (const [name, path] of Object.entries({ home: '/', card: '/party/1643003031', pricing: '/pricing', faq: '/faq', legal: '/legal', status: '/status' })) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await waitHydrated(page)
      if (name === 'card') await page.locator('.rp-report').waitFor()
      await page.addScriptTag({ path: axePath })
      const v = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'rule', values: ['button-name', 'link-name', 'label', 'color-contrast', 'aria-dialog-name'] } })
        return { violations: r.violations.map(x => ({ id: x.id, impact: x.impact, nodes: x.nodes.length })), incomplete: r.incomplete.map(x => x.id) }
      })
      issues[name] = v
      assert.deepEqual(v.violations.filter(x => ['serious', 'critical'].includes(x.impact)), [], `${name}: axe serious/critical`)
    }
    await ctx.close()
    return issues
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
