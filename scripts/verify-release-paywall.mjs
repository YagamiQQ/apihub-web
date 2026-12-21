#!/usr/bin/env node
/** 12.6 paywall/tariffs/comparison: no technical services, hidden prices or unavailable blocks; CTA/order details. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-paywall'
await mkdir(out, { recursive: true })
const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 700) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 500))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}
const waitHydrated = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(80)
}
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const browser = await chromium.launch()
try {
  await check('12.6-paywall-modal-and-sticky-static', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await ctx.newPage()
    await page.goto(`${base}/party/1643003031`, { waitUntil: 'domcontentloaded' })
    await page.locator('.rp-report').waitFor()
    await waitHydrated(page)
    const trigger = page.locator('button.pr-mask').first()
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    const dialog = page.locator('.paywall-dialog')
    await dialog.waitFor()
    const text = await dialog.innerText()
    assert.match(text, /Доступ к детализации ограничен/)
    assert.match(text, /Сравнить тарифы/)
    assert.doesNotMatch(text, /\bAPI\b|\bSDK\b|ключ|JSON|вызовов|₽/i)
    assert.equal(await dialog.locator('a.paywall-cta').getAttribute('href'), '/pricing#pro')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    const sticky = page.locator('.psp')
    if (await sticky.count()) {
      const style = await sticky.evaluate(el => ({ position: getComputedStyle(el).position, text: el.innerText }))
      assert.equal(style.position, 'static', 'paywall strip must not cover content as fixed overlay')
      assert.match(style.text, /Сравнить тарифы/)
      assert.doesNotMatch(style.text, /\bAPI\b|\bSDK\b|ключ/i)
    }
    await ctx.close()
    return { modalTextChecked: true, stickyStatic: true }
  })

  await check('12.6-pricing-no-technical-services-all-prices-compare', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const page = await ctx.newPage()
    await page.goto(`${base}/pricing`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    const text = await page.locator('main, .pricing-page').first().innerText()
    assert.doesNotMatch(text, /\bAPI\b|\bSDK\b|ключ|ГИР БО|ЕГРИП|санкц|арбитраж/i)
    for (const price of ['0 ₽', '9 900 ₽', '990 ₽ / мес', '29 900 ₽', '2 990 ₽ / мес', '15 ₽']) {
      assert.ok(text.includes(price), `price ${price} must be visible`)
    }
    const rows = await page.locator('.pro-compare__table tbody tr').allInnerTexts()
    assert.equal(rows.length, 7)
    assert.ok(rows.some(r => /Мониторинг изменений/.test(r)))
    assert.doesNotMatch(rows.join(' '), /\bAPI\b|SDK|ключ/i)
    const compareText = rows.join(' | ')
    assert.match(compareText, /Граф связей/)
    assert.match(compareText, /Лицензии из ЕГРЮЛ/)
    assert.match(compareText, /Выгрузка подборок и разделов карточки/)
    // Guest CTA shows plan/period/volume/company/expected and keeps choice after closing login.
    await page.goto(`${base}/pricing?inn=1643003031&company=${encodeURIComponent('АО «Тест»')}`, { waitUntil: 'domcontentloaded' })
    await waitHydrated(page)
    await page.getByRole('button', { name: 'За месяц' }).click()
    const tier = page.locator('.tier').filter({ has: page.locator('.tier__name', { hasText: /^PRO Business$/ }) })
    await tier.getByRole('button', { name: /Оформить на месяц/ }).click()
    await page.locator('dialog[open] #login-email').waitFor()
    const banner = await page.locator('main, .pricing-page').first().innerText()
    assert.match(banner, /PRO Business/)
    assert.match(banner, /Проверок в месяц: 100/)
    assert.match(banner, /АО «Тест»/)
    assert.match(banner, /Ожидаемый результат/)
    assert.doesNotMatch(banner, /Оплата картой недоступна|По счёту|скоро/i)
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.match(await page.locator('main, .pricing-page').first().innerText(), /Проверок в месяц: 100/)
    await ctx.close()
    return { prices: 6, compareRows: 7, guestCtaKeepsSelection: true }
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
