import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || '/tmp/rc-return'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const results = []
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } })
    const requests = []
    await page.route('**/api/v1/party/selection?*', route => {
      requests.push(new URL(route.request().url()).searchParams.get('revenue_year'))
      const items = Array.from({ length: 20 }, (_, i) => ({
        inn: i === 9 ? '1643003031' : String(1100000000 + i), name: `Компания ${i}`, type: 'LEGAL',
        revenue_year: '2023', revenue: i === 2 ? null : 0, profit: -1500, status: 'ACTIVE',
      }))
      return route.fulfill({ json: { success: true, data: {
        items, total: items.length, available: true, counts_mode: 'at_least', sort_degraded: true, sort_applied: 'region',
      } } })
    })
    const url = `${base}/companies?revenue_year=2023`
    await page.goto(url)
    const rows = page.locator('.cs-list__item')
    await rows.nth(9).waitFor()
    assert.match(await page.locator('.cs-results').innerText(), /не менее 20/)
    await page.getByText('Фактическая сортировка: по коду региона', { exact: false }).waitFor()
    if (width === 390) {
      await page.locator('.cs-filters-btn').click()
      await page.locator('#cs-mobile-filters [id$="legend-bfo"]').click()
      const year = page.locator('#cs-mobile-filters select[aria-label="Год бухгалтерской отчётности"]')
      await year.selectOption('2022')
      await year.press('Escape')
      await page.getByText('Изменения фильтров отменены.').waitFor()
      assert.equal(page.url(), url)
    }
    await page.locator('.cs-select__all input').check()
    await rows.first().locator('input').uncheck()
    await rows.nth(9).scrollIntoViewIfNeeded()
    const top = await page.evaluate(() => scrollY)
    assert.ok(top > 0)
    await rows.nth(9).locator('a').click()
    await page.waitForURL('**/party/**')
    await page.goBack()
    await rows.nth(9).waitFor()
    await page.waitForFunction(y => Math.abs(scrollY - y) < 3, top, { timeout: 5000 })
    assert.equal(page.url(), url)
    assert.equal(await page.locator('.cs-pick input:checked').count(), 19)
    assert.equal(await rows.first().locator('input').isChecked(), false)
    assert.ok(requests.length && requests.every(year => year === '2023'))
    await page.locator('.cs-select__btn--primary').click()
    assert.equal(await page.locator('.cs-compare thead th').count(), 20)
    await page.locator('.cs-select').getByText('Снять выбор').click()
    for (const i of [1, 2, 3]) await rows.nth(i).locator('input').check()
    await page.locator('.cs-select__btn--primary').click()
    const values = label => page.locator('.cs-compare__table tr').filter({ hasText: label }).locator('td').allInnerTexts()
    assert.deepEqual(await values('Год отчётности'), ['2023', '2023', '2023'])
    assert.deepEqual(await values('Выручка'), ['0', 'Нет данных', '0'])
    assert.deepEqual((await values('Прибыль')).map(v => v.replace(/\s/g,'')), ['-1500','-1500','-1500'])
    results.push({ width, top, requests, selected: 19 })
    await page.close()
  }
  await writeFile(`${out}/return.json`, JSON.stringify(results, null, 2))
  console.log(results)
} finally { await browser.close() }
