import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const baseURL = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || 'layout-evidence'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const results = []
try {
  for (const width of [390, 1440, 320, 768, 1024]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, reducedMotion: 'reduce', hasTouch: width <= 1024 })
    page.setDefaultTimeout(8000)
    const capture = async name => {
      await page.evaluate(() => document.fonts.ready)
      const overflow = await page.locator('main, .cabinet-panel, .csf, .ds-status, .cs-drawer__body, .cs-toolbar, .cabinet-panel section').evaluateAll(nodes =>
        nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => [n.className, n.clientWidth, n.scrollWidth]))
      if ([390, 1440].includes(width)) await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: name === 'billing' })
      results.push({ name, width, overflow })
      if (overflow.length) console.error(name, width, overflow)
    }
    await page.goto('/')
    await page.locator('footer a[href="/status"]').first().click()
    await page.waitForSelector('.availability')
    await capture('status')
    for (const [status, label] of [['UP', 'Источники доступны'], ['DOWN', 'Источники недоступны'], ['DEGRADED', 'Часть источников недоступна']]) {
      await page.route('**/api/monitoring/health', r => r.fulfill({ json: { status, checked: '2026-12-20T09:00:00Z' } }), { times: 1 })
      await page.getByRole('button', { name: 'Обновить' }).click()
      await page.getByText(label, { exact: true }).waitFor()
    }
    await page.goto('/companies')
    await page.waitForSelector('.company-row')
    await capture('selection')
    const mobile = width <= 1024
    const root = page.locator(mobile ? '.cs-drawer' : '.cs-sidebar')
    if (mobile) await page.locator('.cs-filters-btn').click()
    await root.locator('.csf__checkbox').first().check()
    await root.locator('.csf__switch').click()
    assert.equal(await root.locator('.csf__group').count(), 1)
    await root.locator('.csf__switch').click()
    await root.locator('[id$="legend-region"]').click()
    await capture('filters')
    await page.keyboard.press('Escape')
    await root.locator('[id$="legend-okved"]').click()
    const tree = root.locator('dialog[open]')
    await tree.locator('.stree__toggle').first().click()
    await tree.locator('.stree .stree input').first().check()
    assert.equal(await tree.locator('.stree__code').count(), 0)
    await capture('okved')
    await tree.locator('.csf__tree-done').click()
    const action = root.locator('.csf__btn--primary')
    const box = await action.boundingBox()
    assert.ok(box && box.y + box.height <= 845, `Apply below viewport at ${width}: ${JSON.stringify(box)}`)
    await action.click()
    await page.waitForSelector('.cs-chip')
    await page.locator('.cs-chips__reset').click()
    await page.waitForSelector('.cs-chip', { state: 'detached' })
    await page.locator('.view-mode button').last().click()
    await page.waitForSelector('.csc__head')
    await capture('cards')
    await page.context().addCookies([{ url: baseURL, name: 'accessToken', value: 'layout-test' }])
    await page.route('**/api/v1/**', r => r.fulfill({ json: {
      email: 'demo@example.invalid', balance: 123, subscriptions: [], orders: [], items: [], configured: false,
      page: 0, totalPages: 0, totalElements: 0, documents: [], checkProPlan: 'NONE', totals: { operations: 0, chargedAmount: 0, refundedAmount: 0, netAmount: 0 },
    } }))
    for (const tab of ['billing', 'companies', 'reports', 'profile']) {
      await page.goto(`/account?tab=${tab}`)
      await page.getByText('Загружаем профиль…').waitFor({ state: 'hidden' })
      await page.waitForSelector('.cabinet-panel')
      if (tab === 'billing') await page.waitForSelector('fieldset input')
      await capture(tab)
      assert.ok(await page.locator('.cabinet-panel').evaluate(el => parseFloat(getComputedStyle(el).paddingLeft) >= 16))
    }
    await page.close()
  }
} finally {
  await browser.close()
  await writeFile(`${out}/layout.json`, JSON.stringify(results, null, 2))
}
assert.ok(results.every(row => !row.overflow.length))
console.log(`${results.length} layout checks passed`)
