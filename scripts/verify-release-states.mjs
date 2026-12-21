import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const base = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || '/tmp/rc-states'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const results = []
const viewport = { width: 390, height: 844 }
try {
  const page = await browser.newPage({ viewport, hasTouch: true })
  page.setDefaultTimeout(10000)
  let status = 200
  await page.route('**/api/v1/party/selection**', r => r.fulfill({ status, json: status === 200
    ? { data: { available: true, items: [], total: 0 } } : { message: 'INTERNAL_ERROR_SENTINEL' } }))
  for (const [code, expected] of [[200,'Ничего не найдено'],[400,'Проверьте значения'],[401,'Сеанс завершён'],
    [402,'Лимит подбора'],[403,'нет доступа'],[404,'не найден'],[429,'Слишком много'],[503,'Источник временно']]) {
    status = code
    await page.goto(`${base}/companies`)
    await page.getByText(expected).first().waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(), /INTERNAL_ERROR_SENTINEL/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width)
    await page.screenshot({ path: `${out}/selection-${code}.png`, animations: 'disabled', fullPage: true })
    await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
    const axe = await page.evaluate(async () => {
      const { violations, incomplete } = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return {
        violations: violations.map(({ id, impact }) => ({ id, impact })),
        incomplete: incomplete.map(({ id, nodes }) => ({ id, targets: nodes.map(n => n.target) })),
      }
    })
    assert.deepEqual(axe.violations.filter(v => ['serious', 'critical'].includes(v.impact)), [])
    results.push({ code, expected, axe })
  }
  const item = { inn: '1643003031', ogrn: '1001601570080', name: 'АО Пример', type: 'LEGAL', status: 'ACTIVE' }
  await page.route('**/api/v1/party/search**', r => r.fulfill({ json: { success: true, data: { items: [item], total: 1 } } }))
  await page.goto(base)
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  const input = page.locator('#ls-query')
  await input.fill('Пример')
  await page.locator('.ls-suggest__item').first().waitFor()
  await input.press('ArrowDown')
  await input.fill('Другая')
  assert.equal(await page.locator('.ls-suggest__item').count(), 0)
  await input.press('Escape')
  await input.fill('Пример')
  await page.locator('.ls-suggest__item').first().waitFor()
  await input.press('ArrowDown')
  await input.press('Enter')
  await page.waitForURL('**/party/**')
  await page.goBack()
  await page.waitForFunction(inn => document.querySelector('#ls-query')?.value === inn, item.inn)
  results.push({ actions: ['UI-407', 'UI-410'], home: 'stale cleared, keyboard selection, back' })
  await page.close()

  for (const id of [1, 2]) {
    const p = await browser.newPage({ viewport, hasTouch: true })
    p.setDefaultTimeout(10000)
    await p.context().addCookies([{ url: base, name: 'accessToken', value: `fixture-${id}` }])
    await p.route('**/api/v1/account/me', r => r.fulfill({ json: { id, email: `test${id}@example.invalid`, emailVerified: true } }))
    const company = `АО Пример ${id}`
    let deletes = 0
    const sub = { id:`s${id}`, inn:item.inn, name:company, active:true, status:'ACTIVE', paused:false,
      supported_event_types:['ADDRESS_CHANGED','MANAGER_CHANGED'], event_types:[], limit:2,
      last_successful_at:'2026-12-20T10:00:00Z', source_available:false, source_error:'INTERNAL_ERROR_SENTINEL' }
    const patches = []
    await p.route('**/api/v1/party/monitoring**', r => {
      const request = r.request()
      assert.equal(request.headers().authorization, `Bearer fixture-${id}`)
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON()
        patches.push(body)
        if (typeof body.paused === 'boolean') Object.assign(sub,{ paused:body.paused, status:body.paused ? 'PAUSED':'ACTIVE' })
        if (body.eventTypes) sub.event_types = body.eventTypes
        return r.fulfill({ json:{ success:true, data:sub } })
      }
      if (request.method() === 'DELETE') {
        deletes++
        return r.fulfill({ json: { success: true } })
      }
      if (request.url().endsWith('/check')) return r.fulfill({ status: 402, json: {} })
      if (request.url().endsWith('/events')) return r.fulfill({ json: { data: [{ title: `Событие ${id}`, type: 'ADDRESS_CHANGED', version:'1234567890123' }] } })
      return r.fulfill({ json: { data: [sub] } })
    })
    await p.goto(`${base}/monitoring`)
    await p.getByText(company, { exact: true }).first().waitFor()
    assert.doesNotMatch(await p.locator('body').innerText(),/INTERNAL_ERROR_SENTINEL/)
    await p.getByRole('button',{name:'Поставить на паузу'}).tap()
    await p.getByRole('button',{name:'Возобновить'}).tap()
    await p.getByRole('button',{name:'Типы событий',exact:true}).tap()
    await p.locator('.mon-card input[type=checkbox]').first().uncheck()
    await p.getByRole('button',{name:'Сохранить типы'}).tap()
    await p.getByText('Типы событий сохранены.').waitFor()
    assert.equal(patches.length,3)
    assert.deepEqual(patches.slice(0,2),[{paused:true},{paused:false}])
    assert.equal(patches[2].eventTypes.length,1)
    await p.getByRole('button', { name: 'События', exact: true }).tap()
    await p.getByText(`Событие ${id}`, { exact: true }).waitFor()
    await p.getByText('Версия записи: 1234567890123').waitFor()
    await p.screenshot({path:`${out}/monitor-${id}.png`,fullPage:true})
    await p.getByRole('button', { name: 'Проверить сейчас' }).tap()
    await p.getByText(/Лимит проверок исчерпан/).waitFor()
    await p.getByRole('button', { name: 'Отписаться' }).tap()
    await p.locator('.mon-card').waitFor({ state: 'detached' })
    assert.equal(deletes, 1)
    results.push({ actions: ['UI-456', 'UI-457', 'UI-459'], account: id, events: true, limit: 402, deletes, patches })
    await p.close()
  }
} finally {
  await writeFile(`${out}/states.json`, JSON.stringify(results, null, 2))
  await browser.close()
}
console.log(`${results.length} states passed`)
