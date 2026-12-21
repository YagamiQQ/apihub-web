import { chromium, firefox, webkit } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const base = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || 'design/out/release'
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out, { recursive: true })
const results = []
async function check(name, run) {
  try {
    results.push({ name, passed: true, result: await run() })
  } catch (e) {
    results.push({ name, passed: false, error: e.message.slice(0, 500) })
    console.error(name, e.message.slice(0, 300))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}

for (const [path, status, target] of [
  ['/docs/find-party', 302, '/faq'], ['/products/find-party', 302, '/faq'],
  ['/docs', 404], ['/docs/nonexistent', 404], ['/design-system', 404],
  ['/products/auto', 410], ['/products/clean', 410], ['/products/suggestions', 410],
  ['/products/email-company', 410], ['/admin/catalog', 302, '/login'],
  ['/products/party-check', 302, '/#ls-title'],
  ['/products/party-check?inn=1643003031', 302, '/party/1643003031'],
  ['/products/party-check?ogrn=1001601570080', 302, '/party/1001601570080'],
  ['/party/invalid', 404],
  ['/admin/status', 302, '/login'],
]) {
  await check(path, async () => {
    const r = await fetch(base + path, { redirect: 'manual' })
    assert.equal(r.status, status)
    if (target) assert.equal(r.headers.get('location'), target)
    assert.doesNotMatch(await r.text(), /API не найден/i)
    return { status, target }
  })
}

for (const engine of [chromium, firefox, webkit]) {
  const name = engine.name()
  if (process.env.ENGINE && process.env.ENGINE !== name) continue
  const browser = await engine.launch()
  try {
    for (const width of name === 'chromium' ? [390, 1440, 320, 768, 1024] : [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: width <= 390 ? 844 : 900 }, hasTouch: width <= 390 })
      const prefix = `${name}-${width}`
      const errors = []
      page.setDefaultTimeout(5000)
      page.on('pageerror', e => errors.push(e.message))
      const snapshot = async id => {
        const key = `${prefix}-${id}`
        const data = await page.evaluate(() => ({
          title: document.title,
          width: document.documentElement.scrollWidth,
          h1: document.querySelector('h1')?.innerText,
          controls: [...document.querySelectorAll('a,button,input,textarea,select,summary,[role=button],[role=tab]')].map(el => ({
            tag: el.localName, id: el.id, visible: !!el.getClientRects().length, disabled: !!el.disabled,
            label: el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.innerText?.trim().slice(0, 80),
          })),
        }))
        await writeFile(`${out}/${key}.json`, JSON.stringify(data, null, 2))
        await page.screenshot({ path: `${out}/${key}.png`, animations: 'disabled' })
        assert.ok(data.width <= width + 1, `overflow ${data.width} > ${width}`)
        assert.doesNotMatch(await page.locator('body').innerText(), /API не найден|JSON API|Документация API|Получить ключ/)
        assert.equal(await page.locator('a[href^="/docs"],a[href^="/products"]').count(), 0)
        return { width: data.width, title: data.title, controls: data.controls.length }
      }
      const go = async path => {
        const r = await page.goto(base + path, { waitUntil: 'domcontentloaded' })
        assert.equal(r.status(), 200)
        await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
        await page.waitForLoadState('load')
        await page.waitForTimeout(100)
        await page.emulateMedia({ reducedMotion: 'reduce' })
      }
      const audit = async id => {
        await page.addScriptTag({ path: axe })
        const issues = await page.evaluate(async () => {
          const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
          return { violations: r.violations, incomplete: r.incomplete }
        })
        await writeFile(`${out}/${prefix}-${id}-axe.json`, JSON.stringify(issues, null, 2))
        assert.deepEqual(issues.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => v.id), [])
        return issues.incomplete.map(i => i.id)
      }
      const main = [390, 1440].includes(width)
      for (const [id, path] of Object.entries({
        home: '/', card: '/party/1643003031', companies: '/companies?q=1643003031',
        ...main && { faq: '/faq', pricing: '/pricing', legal: '/legal', status: '/status', monitoring: '/monitoring', reset: '/reset-password' },
      })) {
        await check(`${prefix}-${id}`, async () => {
          await go(path)
          if (id === 'status') {
            await page.locator('.availability').waitFor()
            assert.equal(await page.locator('.status-grid, a[href="/admin/status"]').count(), 0)
            const html = (await page.content()).replaceAll(`${new URL(base).origin}/_nuxt/`, '/_nuxt/')
            assert.doesNotMatch(html, /worker_unreachable|127\.0\.0\.1|localhost:|Bearer /)
            const health = await (await page.request.get(`${base}/api/monitoring/health`)).json()
            assert.ok(Object.keys(health).every(k => ['status', 'updated', 'checked', 'monitoringUnavailable'].includes(k)))
            assert.ok([null, 'UP', 'DOWN', 'DEGRADED'].includes(health.status))
            assert.ok(Number.isFinite(Date.parse(health.updated)))
            if (health.status) assert.ok(Number.isFinite(Date.parse(health.checked)))
          }
          if (id === 'companies') await page.locator('.csc').first().waitFor({ timeout: 21000 })
          if (id === 'card') {
            await page.locator('.rp-report').waitFor()
            const text = await page.locator('.pr-hero').innerText()
            assert.match(text, /04\.04\.2000/)
            assert.match(text, /20\.09\.2002/)
            assert.ok((await page.locator('link[rel=canonical]').getAttribute('href')).endsWith('/party/1001601570080'))
          }
          if (id === 'faq') {
            for (const button of await page.locator('.faq__q').all()) {
              await button.focus()
              for (const [key, state] of [['Enter', 'true'], ['Space', 'false']]) {
                await button.press(key)
                assert.equal(await button.getAttribute('aria-expanded'), state)
              }
            }
          }
          if (id === 'legal') {
            for (const link of await page.locator('.legal__nav a').all()) {
              await link.click()
              assert.equal(await page.locator(await link.getAttribute('href')).count(), 1)
            }
          }
          return snapshot(id)
        })
        if (main && name === 'chromium') await check(`${prefix}-${id}-axe`, () => audit(id))
      }
      if (main) {
        await check(`${prefix}-auth`, async () => {
          await go('/party/1643003031')
          const trigger = page.locator('[data-track-toggle]')
          await trigger.focus()
          await trigger.press('Enter')
          const dialog = page.locator('dialog[open]')
          await dialog.waitFor()
          assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)))
          await page.locator('.forgot-link').click()
          await page.locator('#forgot-email').waitFor()
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
          assert.ok(await trigger.evaluate(el => el === document.activeElement))
        })
        if (name === 'chromium') {
          await page.route('**/api/v1/account/me', r => r.fulfill({ json: { id: 1, email: 'test@example.invalid', balance: 123, emailVerified: true } }))
          await page.route('**/api/v1/account/transactions*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/operations*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/documents*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/orders*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/billing-profile*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/suggest-subscription*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/party/monitoring*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/party/lists', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/party/corrections**', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/reports*', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/account/notifications', r => r.fulfill({ status: 403, json: {} }))
          await page.route('**/api/v1/operator/me', r => r.fulfill({ json: { permissions: [] } }))
          await page.context().addCookies([{ url: base, name: 'accessToken', value: 'fixture' }])
          for (const tab of ['companies', 'reports', 'billing', 'profile']) {
            await check(`${prefix}-fixture-${tab}`, async () => {
              await go(`/account?tab=${tab}`)
              await page.locator('.hd__link--account').waitFor({ state: 'attached' })
              if (tab === 'billing') {
                await page.getByText('Нет доступа к операциям.').waitFor()
                assert.match(await page.locator('main').innerText(), /Баланс: 123/)
              }
              assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex,nofollow')
              return snapshot(`fixture-${tab}`)
            })
            await check(`${prefix}-fixture-${tab}-axe`, () => audit(`fixture-${tab}`))
          }
        }
      }
      await check(`${prefix}-pageerrors`, () => assert.deepEqual(errors, []))
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
console.log(`${results.filter(r => r.passed).length}/${results.length} passed`)
