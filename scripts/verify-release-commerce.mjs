// Run from the repository root against an existing Nuxt build. No live gateway.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

const host = '127.0.0.1'
const out = process.env.OUT_DIR || 'design/out/commerce'
const rows = Array.from({ length: 123 }, (_, i) => ({
  ogrn: String(1000000000000 + i), name: `Фикстура ${i}`, type: 'LEGAL',
}))
const token = 'commerce-fixture'
const calls = [], errors = [], orders = new Map(), batches = []
let job, snapshot, duplicate = true
const gateway = createServer(async (req, res) => {
  const { pathname, searchParams: q } = new URL(req.url, 'http://localhost')
  const path = pathname.replace(/^\/api\/v1\//, '')
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  const csv = text => {
    res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="fixture.csv"',
      'X-Export-Expires-At': new Date(Date.now() + 60000).toISOString() })
    res.end(text)
  }
  let raw = ''
  for await (const chunk of req) raw += chunk
  const method = req.method
  calls.push(`${method} ${path}`)
  if (path === 'party/selection') {
    const offset = Number(q.get('offset')), limit = Number(q.get('limit'))
    const items = rows.slice(offset, offset + limit)
    if (limit === 100) {
      batches.push(offset)
      if (duplicate && offset === 100) items[0] = rows[0]
    }
    return send({ data: { total: rows.length, items, offset, limit } })
  }
  if (req.headers.authorization !== `Bearer ${token}`) return send({}, 401)
  if (path === 'account/me') return send({ id: 1, email: 'fixture@example.invalid', emailVerified: true })
  if (path === 'account/suggest-subscription') return send({ plan: 'FREE', checkProPlan: 'PRO_START', checkProLimit: 100, checkProUsed: 1, checkProRemaining: 99 })
  if (path === 'party/lists') return send({ data: [] })
  if (path === 'party/exports' && method === 'POST') {
    snapshot = JSON.parse(raw)
    job = { ...snapshot, id: 'test', criteria_version: 'fixture-v1', selected_count: snapshot.selected_keys.length, status: 'QUEUED' }
    return send({ data: job })
  }
  if (path === 'party/exports/test') return send({ data: { ...job, status: 'COMPLETED' } })
  if (path === 'party/exports/test/download') return csv(snapshot.selected_keys.join('\n'))
  if (path === 'party/exports/test/cancel') return send({ data: { ...job, status: 'CANCELLED' } })
  if (path === 'party/exports/test/retry') return send({ data: { ...job, status: 'COMPLETED' } })
  if (path === 'account/billing-profile') return send({ configured: true })
  if (path === 'plans/quote') return send({ ...Object.fromEntries(q), checks: Number(q.get('checks')),
    currency: 'RUB', total_price: q.get('sku') === 'payg' ? 15 : 990 })
  if (path === 'account/orders' && method === 'POST') {
    const body = JSON.parse(raw)
    const orderId = `fixture-${body.sku}`
    const order = { ...body, orderId, status: 'INVOICE_ISSUED', totalAmount: body.sku === 'payg' ? 15 : 990,
      documents: [{ type: 'INVOICE', documentId: orderId, filename: 'invoice.csv' }] }
    orders.set(orderId, order)
    return send(order)
  }
  if (path.startsWith('account/orders/') && orders.has(path.split('/').at(-1))) return send(orders.get(path.split('/').at(-1)))
  if (path.startsWith('account/documents/')) return csv('fixture invoice')
  if (method !== 'GET') errors.push(`${method} ${path}`)
  send({}, 404)
})

async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  return server.address().port
}
const portProbe = createServer()
const port = await listen(portProbe)
portProbe.close()
const base = `http://${host}:${port}`
const gatewayBase = `http://${host}:${await listen(gateway)}`
const nuxt = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: { NITRO_HOST: host, NITRO_PORT: String(port), NUXT_GATEWAY_BASE: gatewayBase },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([once(nuxt.stdout, 'data'), once(nuxt, 'exit').then(() => { throw Error('Nuxt exited') })])
  browser = await chromium.launch()
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort())
  await ctx.addCookies([{ name: 'accessToken', value: token, url: base }])
  const page = await ctx.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  const button = name => page.getByRole('button', { name, exact: true })
  const download = async name => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()])
    return readFile(await file.path(), 'utf8')
  }
  const checks = {}
  const posts = () => calls.filter(c => c === 'POST account/orders').length
  for (const [sku, checksCount, amount] of [['payg', 1, 15], ['start', 100, 990]]) {
    const before = posts()
    await page.goto(`${base}/pricing?fixture=${sku}`)
    await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
    if (sku === 'payg') await button('Проверить за 15 ₽').click()
    else {
      await button('За месяц').click()
      await page.getByRole('button', { name: /Оформить на месяц.*PRO Start/ }).click()
    }
    const confirm = button('Оформить заказ и выставить счёт')
    await confirm.waitFor()
    const summary = await page.locator('dialog[open] .order-summary').innerText()
    assert.match(summary, sku === 'payg' ? /Разовая проверка/ : /PRO Start/)
    assert.ok(summary.includes(`${amount},00`))
    assert.equal(posts(), before)
    await confirm.dblclick()
    await page.getByText(/Заказ оформлен/).waitFor()
    const id = `fixture-${sku}`, order = orders.get(id)
    assert.ok(order.idempotencyKey)
    assert.equal(order.checks, checksCount)
    assert.equal(order.period, 'MONTHLY')
    assert.equal(await download('Скачать счёт CSV'), 'fixture invoice')
    assert.equal(await page.locator('dialog[open] a[href="/account?tab=billing"]').count(), 1)
    await page.reload()
    await page.getByText(/Статус заказа: Счёт выставлен/).waitFor()
    assert.equal(posts(), before + 1)
    assert.equal(calls.filter(c => c === `GET account/orders/${id}`).length, 1)
    checks[sku] = { checksCount, amount, posts: 1, reloadReads: 1, invoice: true }
    console.log('PASS', sku)
  }
  await page.clock.install()
  await page.goto(`${base}/companies?q=Фикстура&sort=date_desc`)
  const picks = page.locator('.cs-pick input')
  await picks.first().check()
  await button('Выбрать все по фильтрам').click()
  await page.getByText(/Не удалось подтвердить полный состав/).waitFor()
  assert.equal(await page.locator('.cs-pick input:checked').count(), 1)
  duplicate = false
  await button('Выбрать все по фильтрам').click()
  await page.getByText(/Выбраны все компании: 123/).waitFor()
  await picks.first().uncheck()
  await button('Страница 2').click()
  await page.getByRole('checkbox', { name: /Фикстура 20$/ }).uncheck()
  await page.getByRole('heading', { name: 'Выгрузка выборки' }).waitFor()
  await page.getByText(/Доступно для выгрузки:\s*121/).waitFor()
  await page.getByRole('checkbox', { name: 'Выручка', exact: true }).check()
  await button('Выгрузить выборку').click()
  const expected = rows.filter((_, i) => i !== 0 && i !== 20).map(row => row.ogrn)
  const file = await download('Скачать файл')
  assert.deepEqual(batches, [0, 100, 0, 100])
  assert.deepEqual(snapshot.selected_keys, expected)
  assert.deepEqual(file.split('\n'), expected)
  assert.equal(snapshot.filters.q, 'Фикстура')
  assert.equal(snapshot.sort, 'date_desc')
  await page.getByText(/правила fixture-v1.*сортировка: date_desc/).waitFor()
  assert.deepEqual(snapshot.fields, ['inn', 'ogrn', 'name', 'status', 'revenue'])
  await page.getByText(/Файл скачан: fixture.csv.*доступен до/).waitFor()
  await button('Отменить выгрузку').click()
  await button('Повторить выгрузку').waitFor()
  assert.equal(await button('Скачать файл').count(), 0)
  assert.equal(await page.getByText(/Файл скачан:.*доступен до/).count(), 0, 'Revoked file still shown as available')
  await button('Повторить выгрузку').click()
  assert.equal(await download('Скачать файл'), file)
  await page.getByText(/Файл скачан: fixture.csv.*доступен до/).waitFor()
  await page.clock.fastForward(65000)
  await page.getByText(/Срок хранения истёк/).waitFor()
  assert.equal(await button('Скачать файл').count(), 0)
  await button('Повторить выгрузку').waitFor()
  checks.export = { batches, selected: expected.length, excluded: [0, 20], fields: snapshot.fields,
    limit: snapshot.limit, duplicateRejected: true, cancelled: true, revokedExpiryHidden: true,
    version: job.criteria_version, sort: snapshot.sort, sameCsvOnRetry: true, expiredAfterClockAdvance: true }
  assert.deepEqual(errors, [])
  await mkdir(out, { recursive: true })
  await writeFile(`${out}/checks.json`, JSON.stringify({ fixture: true, checks }, null, 2) + '\n')
  console.log('PASS export', checks.export)
} catch (e) {
  console.error(calls, errors)
  throw e
} finally {
  nuxt.kill()
  gateway.close()
  await browser?.close()
}
