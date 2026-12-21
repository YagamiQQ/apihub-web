import { chromium, firefox } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const base = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || 'design/out/search'
await mkdir(out, { recursive: true })
const results = []
for (const engine of [chromium, firefox]) {
  const browser = await engine.launch()
  try {
    for (const width of [320, 390, 720, 768, 1024, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 720 ? 450 : 844 },
        deviceScaleFactor: width === 720 ? 2 : 1, reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(6000)
      const sample = { engine: engine.name(), width }
      const item = { name: 'АО Пример', inn: '1643003031', ogrn: '1001601570080', type: 'LEGAL' }
      let release
      const pending = new Promise(resolve => { release = resolve })
      await page.route('**/api/v1/party/search**', async r => {
        const q = new URL(r.request().url()).searchParams.get('q')
        if (q === 'Старая') await pending
        if (q === 'Ошибка') return r.fulfill({ status: 503, json: { error: { message: 'INTERNAL_SENTINEL' } } })
        const items = [{ ...item, inn: q === 'Без ИНН' ? null : item.inn, name: q === 'Старая' ? 'Старая' : item.name }]
        await r.fulfill({ json: { success: true, data: { items, total: 1 } } })
      })
      await page.goto(base, { waitUntil: 'networkidle' })
      await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
      const input = page.locator('#ls-query')
      await input.focus()
      await input.press('ArrowUp')
      const last = page.locator('#ls-pop-7[aria-selected=true]')
      await last.waitFor()
      assert.equal(await input.getAttribute('aria-activedescendant'), 'ls-pop-7')
      assert.ok(await last.evaluate(el => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }), 'selected option obscured')
      if (width === 390 && engine === chromium) {
        await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
        const audit = await page.evaluate(async () => {
          const { violations, incomplete } = await window.axe.run('.ls-form')
          return { violations: violations.map(v => v.id), incomplete: incomplete.map(v => v.id) }
        })
        sample.form = audit
        assert.deepEqual(audit.violations, [])
      }
      await input.press('Escape')
      const old = req => new URL(req.url()).searchParams.get('q') === 'Старая'
      const started = page.waitForRequest(old)
      const aborted = page.waitForEvent('requestfailed', { predicate: old })
      await input.fill('Старая')
      await started
      await input.fill('Пример')
      await page.locator('#ls-opt-0').waitFor()
      release()
      sample.abort = (await aborted).failure().errorText
      assert.match(await page.locator('#ls-options').innerText(), /АО Пример/)
      await input.press('ArrowDown')
      await input.fill('0101000078')
      assert.equal(await page.locator('[role=option]').count(), 0)
      await input.press('Enter')
      await page.getByText(/нет совпадений/).first().waitFor()
      assert.equal(new URL(page.url()).pathname, '/')
      await input.fill('Ошибка')
      await input.press('Enter')
      await page.getByText('Сервис временно недоступен').first().waitFor()
      assert.doesNotMatch(await page.locator('body').innerText(), /INTERNAL_SENTINEL/)
      sample.unmatchedAndError = true
      await input.fill('Без ИНН')
      await input.press('Enter')
      await page.locator(`.ls-card[href="/party/${item.ogrn}"]`).waitFor()
      assert.doesNotMatch(await page.locator('.ls-card').innerText(), /Не входит в МСП/)
      sample.ogrnOnly = true
      await input.fill('Пример')
      await page.locator('#ls-opt-0').waitFor()
      await input.press('ArrowDown')
      await input.press('Enter')
      await page.waitForURL('**/party/**')
      sample.card = new URL(page.url()).pathname
      await page.goBack()
      await page.waitForFunction(inn => document.querySelector('#ls-query')?.value === inn, item.inn)
      sample.back = await input.inputValue()
      results.push(sample)
      await writeFile(`${out}/search.json`, JSON.stringify(results, null, 2))
      await page.close()
    }
  } finally { await browser.close() }
}
