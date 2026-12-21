#!/usr/bin/env node
/**
 * Live 4.7 / 12.7 / 13.3 checks for workspace UI:
 * selection → save (filters/version/fields) → export (CSV/XLSX/PDF) → download,
 * owner-only access, cancel/retry, saved lists (search/sort/rename/conflict/remove/run/delete),
 * import with line errors, error mapping. Credentials are taken from env only:
 *   WEB_BASE=http://127.0.0.1:3000 TEST_EMAIL=... TEST_PASSWORD=... node scripts/verify-release-workspace-47.mjs
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const web = (process.env.WEB_BASE || 'http://127.0.0.1:3000').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-workspace-47'
const email = process.env.TEST_EMAIL
const password = process.env.TEST_PASSWORD
const query = process.env.LIVE_QUERY || 'ГЕОРГ'
if (!email || !password) {
  console.error('TEST_EMAIL and TEST_PASSWORD are required (do not commit credentials)')
  process.exit(2)
}
await mkdir(out, { recursive: true })

const results = []
async function check(name, fn) {
  try {
    const value = await fn()
    results.push({ name, passed: true, value })
    console.log('PASS', name)
  } catch (e) {
    if (process.env.DEBUG) {
      console.error('DEBUG url', page.url())
      console.error('DEBUG body', (await page.locator('body').innerText().catch(() => '')).slice(0, 900))
    }
    console.error('FAIL', name, String(e?.message || e).slice(0, 500))
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 800) })
    process.exitCode = 1
  } finally {
    await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
    // Free plan allows 10 requests/second; separate live checks to avoid bursts.
    await new Promise(resolve => setTimeout(resolve, 1300))
  }
}

const loginRes = await fetch(`${web}/api/v1/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
})
assert.equal(loginRes.status, 200, `login: ${loginRes.status}`)
const login = await loginRes.json()
const token = login.accessToken
assert.ok(token, 'accessToken required')

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (opts.auth !== false) headers.Authorization = `Bearer ${token}`
  if (opts.body !== undefined && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const r = await fetch(`${web}/api/v1/${path}`, {
    method: opts.method || 'GET', headers,
    body: opts.body === undefined ? undefined : (opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body)),
  })
  const text = await r.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* binary/text */ }
  return { status: r.status, json, text, headers: r.headers }
}

const createdLists = []
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true })
await context.addCookies([{ url: web, name: 'accessToken', value: token }])
const page = await context.newPage()
page.setDefaultTimeout(12000)
const pageErrors = []
page.on('pageerror', e => pageErrors.push(e.message))
if (process.env.DEBUG) {
  page.on('response', async r => { if (r.status() >= 400) console.error('HTTP', r.status(), r.url()); if (r.url().includes('/party/lists')) console.error('LISTS', r.status(), r.request().method(), (await r.text().catch(() => '')).slice(0, 160)) })
  page.on('console', m => { if (m.type() === 'error') console.error('console', m.text()) })
}
const dialogs = []
page.on('dialog', d => { dialogs.push(d.message()); d.accept() })

const suffix = Date.now().toString(36)
const listName = `RC 4.7 ${suffix}`
let savedList
let selected = []
let excluded = ''
let itemsTotal = 0
async function ensureOpen(details) {
  if (!(await details.evaluate(el => el.hasAttribute('open')))) await details.locator('summary').first().click()
}

  async function startExport(details) {
    const before = new Set(((await api(`party/exports?t=${Date.now()}`)).json?.data || []).map(j => j.id))
    const created = page.waitForResponse(r => r.url().includes('/api/v1/party/exports') && r.request().method() === 'POST' && !r.url().includes('/lists/'))
    await details.getByRole('button', { name: /Выгрузить выбранные · 0 ₽/ }).click()
    const response = await created
    assert.ok([200, 201, 202].includes(response.status()), `create export: ${response.status()}`)
    const after = (await api(`party/exports?t=${Date.now()}`)).json?.data || []
    const job = after.find(j => !before.has(j.id))
    assert.ok(job, 'new export job expected')
    return job
  }
try {
  await check('selection: select all filtered, exclude one, compare and show composition change', async () => {
    await api('party/lists').then(async r => {
      for (const l of r.json?.data || []) {
        if (String(l.name).startsWith('RC 4.7 ') || String(l.name).startsWith('RC import ')) {
          await api(`party/lists/${l.id}?confirm=true`, { method: 'DELETE' })
        }
      }
    })
    await page.goto(`${web}/companies?q=${encodeURIComponent(query)}`)
    const rows = page.locator('.cs-list__item')
    await rows.first().waitFor()
    itemsTotal = await rows.count()
    assert.ok(itemsTotal >= 3 && itemsTotal <= 10, `expected 3–10 rows, got ${itemsTotal}`)
    const selection = await api(`party/selection?limit=20&q=${encodeURIComponent(query)}`)
    const ids = (selection.json?.data?.items || []).map(row => String(row.ogrn || row.inn))
    assert.equal(ids.length, itemsTotal)
    await page.getByRole('button', { name: 'Выбрать все по фильтрам' }).click()
    await page.getByText(`Выбраны все компании: ${itemsTotal}.`).waitFor()
    assert.equal(await page.locator('.cs-pick input:checked').count(), itemsTotal)
    await page.locator('.cs-pick input').last().uncheck()
    assert.equal(await page.locator('.cs-pick input:checked').count(), itemsTotal - 1)
    selected = ids.slice(0, -1)
    excluded = ids[ids.length - 1]
    await page.getByRole('button', { name: 'Сравнить', exact: true }).click()
    const compare = page.locator('#cs-comparison')
    await compare.locator('table').first().waitFor()
    await compare.getByText(`По данным текущей страницы · ${itemsTotal - 1} из ${itemsTotal - 1}`).waitFor()
    await page.getByText(/Сохранить в список или выгрузить/).click()
    await page.getByLabel('Название списка', { exact: true }).fill(listName)
    await page.getByRole('button', { name: 'Сохранить список' }).click()
    await page.getByText(/Сохранено:/).waitFor()
    const lists = await api('party/lists')
    savedList = (lists.json?.data || []).find(l => l.name === listName)
    assert.ok(savedList, 'saved list must exist')
    createdLists.push(savedList.id)
    assert.deepEqual([...savedList.selected_keys].sort(), [...selected].sort())
    assert.equal(savedList.filters.q, query)
    assert.ok(savedList.criteria_version?.startsWith('selection-v1/'))
    return { total: itemsTotal, selected: selected.length, excluded, version: savedList.version }
  })

  await check('export CSV: snapshot filters/version/fields/sort/limit, owner-only download and expiry headers', async () => {
    const details = page.locator('details').filter({ has: page.getByText(/Сохранить в список или выгрузить/) })
    const job = await startExport(details)
    await page.getByText(/Снимок выгрузки:/).waitFor()
    const snapshotText = await page.getByText(/Снимок выгрузки:/).innerText()
    assert.match(snapshotText, /правила selection-v1\//)
    assert.match(snapshotText, /полей: 4/)
    assert.match(snapshotText, /сортировка:/)
    assert.match(snapshotText, /лимит:/)
    await page.getByRole('button', { name: 'Скачать файл' }).waitFor()
    assert.equal(job.name, listName)
    assert.deepEqual([...job.selected_keys].sort(), [...selected].sort())
    assert.equal(job.filters.q, query)
    assert.ok(job.criteria_version?.startsWith('selection-v1/'))
    assert.ok(Array.isArray(job.fields) && job.fields.length > 0)
    assert.ok(job.sort)
    assert.ok(Number.isInteger(job.limit))
    const detail = await api(`party/exports/${job.id}`)
    assert.equal(detail.status, 200)
    assert.ok(detail.json?.data?.expires_at, 'expires_at must be set')
    assert.ok(Date.parse(detail.json.data.expires_at) > Date.now())
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Скачать файл' }).click(),
    ])
    const filename = download.suggestedFilename()
    assert.match(filename, /\.csv$/i)
    const csv = await readFile(await download.path(), 'utf8')
    for (const id of selected) assert.ok(csv.includes(id), `CSV missing ${id}`)
    assert.ok(!csv.includes(excluded), 'CSV must not contain excluded ID')
    assert.match(csv, /selection_export/)
    assert.match(csv, /criteria_version/)
    assert.match(csv, /selection-v1\//)
    const downloadedText = await page.getByText(/Файл скачан:/).innerText()
    assert.match(downloadedText, /\.csv/i)
    const unauth = await fetch(`${web}/api/v1/party/exports/${job.id}/download`)
    assert.ok([401, 403, 404].includes(unauth.status), `anonymous download: ${unauth.status}`)
    await writeFile(`${out}/export.csv`, csv)
    return { job: job.id, filename, bytes: Buffer.byteLength(csv), selected: selected.length }
  })

  async function prepareSelectionExport(format) {
    await page.goto(`${web}/companies?q=${encodeURIComponent(query)}`)
    await page.locator('.cs-list__item').first().waitFor()
    await page.getByRole('button', { name: 'Выбрать все по фильтрам' }).click()
    await page.getByText(`Выбраны все компании: ${itemsTotal}.`).waitFor()
    await page.locator('.cs-pick input').last().uncheck()
    await page.getByText(/Сохранить в список или выгрузить/).click()
    const details = page.locator('details').filter({ has: page.getByText(/Сохранить в список или выгрузить/) })
    if (format) await details.locator('select[aria-label="Формат выгрузки"]').selectOption(format)
    return details
  }
  await check('export XLSX/PDF via UI', async () => {
    let details = await prepareSelectionExport('xlsx')
    const xlsxJob = await startExport(details)
    await details.getByRole('button', { name: 'Скачать файл' }).waitFor({ timeout: 25000 })
    const [xlsx] = await Promise.all([
      page.waitForEvent('download'),
      details.getByRole('button', { name: 'Скачать файл' }).click(),
    ])
    assert.match(xlsx.suggestedFilename(), new RegExp(`${xlsxJob.id}\\.xlsx$`, 'i'))
    const xlsxBytes = await readFile(await xlsx.path())
    assert.equal(xlsxBytes.subarray(0, 2).toString(), 'PK')
    details = await prepareSelectionExport('pdf')
    const pdfJob = await startExport(details)
    await details.getByRole('button', { name: 'Скачать файл' }).waitFor({ timeout: 25000 })
    const [pdf] = await Promise.all([
      page.waitForEvent('download'),
      details.getByRole('button', { name: 'Скачать файл' }).click(),
    ])
    assert.match(pdf.suggestedFilename(), new RegExp(`${pdfJob.id}\\.pdf$`, 'i'))
    const pdfBytes = await readFile(await pdf.path())
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-')
    return { xlsx: xlsxJob.id, pdf: pdfJob.id }
  })

  await check('export cancel and retry, 410 expiry mapping', async () => {
    const details = await prepareSelectionExport('csv')
    const job = await startExport(details)
    await details.getByRole('button', { name: 'Отменить выгрузку' }).click()
    await details.getByRole('button', { name: 'Повторить выгрузку' }).waitFor()
    const cancelled = await api(`party/exports/${job.id}`)
    assert.equal(cancelled.json?.data?.status, 'CANCELLED')
    const retried = page.waitForResponse(r => r.url().includes(`/party/exports/${job.id}/retry`) && r.request().method() === 'POST')
    await details.getByRole('button', { name: 'Повторить выгрузку' }).click()
    assert.ok([200, 201, 202].includes((await retried).status()))
    await details.getByRole('button', { name: 'Скачать файл' }).waitFor({ timeout: 25000 })
    await page.route('**/api/v1/party/exports/*/download', route => route.fulfill({
      status: 410, contentType: 'application/json',
      body: JSON.stringify({ success: false, error: { code: '-3349', message: 'export_expired' } }),
    }))
    try {
      await details.getByRole('button', { name: 'Скачать файл' }).click()
      await page.getByRole('alert').filter({ hasText: 'Срок хранения истёк' }).waitFor()
    } finally {
      await page.unroute('**/api/v1/party/exports/*/download')
    }
  })

  await check('account lists: filters/version metadata, filter/sort, link to search, stale version reload', async () => {
    await page.goto(`${web}/account`)
    await page.getByRole('searchbox', { name: 'Поиск по спискам' }).fill(listName)
    const details = page.locator('details').filter({ hasText: listName }).first()
    await ensureOpen(details)
    await details.getByText(/Правила подбора: selection-v1\//).waitFor()
    await details.getByText(/Сохранённые условия:/).waitFor()
    const link = details.getByRole('link', { name: 'Открыть поиск с условиями' })
    const linkHref = decodeURIComponent(await link.getAttribute('href'))
    assert.match(linkHref, /\/companies\?/)
    assert.match(linkHref, new RegExp(`q=${query}`))
    assert.match(linkHref, /sort=name/)
    // external change makes the open list version stale
    const current = (await api(`party/lists/${savedList.id}`)).json.data
    const externalName = `${listName}-ext`
    const ext = await api(`party/lists/${savedList.id}`, { method: 'PUT', body: { name: externalName, expected_version: current.version } })
    assert.equal(ext.status, 200)
    savedList = ext.json.data
    await details.getByLabel('Название списка', { exact: true }).fill(`${listName}-ui`)
    await details.getByRole('button', { name: 'Переименовать' }).click()
    await page.getByRole('alert').filter({ hasText: 'Данные изменились' }).waitFor()
    await page.getByText(new RegExp(`${externalName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ·`)).first().waitFor()
    const refreshed = page.locator('details').filter({ hasText: externalName }).first()
    await ensureOpen(refreshed)
    await refreshed.getByLabel('Название списка', { exact: true }).fill(listName)
    await refreshed.getByRole('button', { name: 'Переименовать' }).click()
    await page.getByText(new RegExp(`${listName} ·`)).first().waitFor()
    const renamed = (await api(`party/lists/${savedList.id}`)).json.data
    assert.equal(renamed.name, listName)
    assert.ok(renamed.version > current.version)
    savedList = renamed
    // sorting controls work on the filtered list
    await page.getByRole('combobox', { name: 'Сортировка списков' }).selectOption('name')
    await page.getByRole('combobox', { name: 'Сортировка списков' }).selectOption('date')
    return { version: savedList.version, href: linkHref }
  })

  await check('account lists: open search with saved filters, remove, rerun delta, export saved list, delete', async () => {
    await page.goto(`${web}/account`)
    await page.getByRole('searchbox', { name: 'Поиск по спискам' }).fill(listName)
    const details = page.locator('details').filter({ hasText: listName }).first()
    await ensureOpen(details)
    await details.getByRole('link', { name: 'Открыть поиск с условиями' }).click()
    await page.waitForURL('**/companies?*')
    const url = new URL(page.url())
    assert.equal(url.searchParams.get('q'), query)
    await page.locator('.cs-list__item').first().waitFor()
    assert.equal(await page.locator('.cs-list__item').count(), itemsTotal)
    await page.waitForTimeout(1200)

    await page.goto(`${web}/account`)
    await page.getByRole('searchbox', { name: 'Поиск по спискам' }).waitFor()
    await page.getByRole('searchbox', { name: 'Поиск по спискам' }).fill(listName)
    const item = page.locator('details').filter({ hasText: listName }).first()
    await ensureOpen(item)
    const removedKey = savedList.selected_keys[0]
    const removeResponse = page.waitForResponse(r => r.url().includes(`/party/lists/${savedList.id}/items/`) && r.request().method() === 'DELETE')
    await item.getByRole('button', { name: `Убрать ${removedKey}`, exact: true }).click()
    assert.equal((await removeResponse).status(), 200)
    await page.getByText(new RegExp(`${listName} · ${savedList.selected_keys.length - 1}`)).first().waitFor()
    const itemAfter = page.locator('details').filter({ hasText: listName }).first()
    const afterSummary = await itemAfter.locator('summary').first().innerText()
    assert.match(afterSummary, new RegExp(`· v${savedList.version + 1}$`), `summary after remove: ${afterSummary}`)
    const afterRemove = (await api(`party/lists/${savedList.id}`)).json.data
    assert.ok(!afterRemove.selected_keys.includes(removedKey))
    savedList = afterRemove
    await page.waitForTimeout(800)

    const item2 = page.locator('details').filter({ hasText: listName }).first()
    const runResponse = page.waitForResponse(r => r.url().includes(`/party/lists/${savedList.id}/run`) && r.request().method() === 'GET')
    await item2.getByRole('button', { name: 'Повторить поиск' }).click()
    assert.equal((await runResponse).status(), 200)
    await page.waitForTimeout(100)
    await item2.getByText(/Сохранённый состав не менялся/).waitFor()
    assert.match(await item2.innerText(), /Появились в выдаче/)
    assert.ok((await item2.innerText()).includes(removedKey))

    // saved-list export from account
    const exportDetails = item2.locator('details').last()
    assert.match(await exportDetails.locator('summary').first().innerText(), /Выгрузить список/)
    await exportDetails.locator('summary').first().click()
    await startExport(exportDetails)
    await exportDetails.getByRole('button', { name: 'Скачать файл' }).waitFor({ timeout: 25000 })
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      exportDetails.getByRole('button', { name: 'Скачать файл' }).click(),
    ])
    const csv = await readFile(await download.path(), 'utf8')
    for (const key of savedList.selected_keys) assert.ok(csv.includes(key))
    assert.ok(!csv.includes(removedKey))

    // delete with confirmation and empty state
    dialogs.length = 0
    await item2.getByRole('button', { name: 'Удалить список' }).click()
    await page.getByText(new RegExp(`${listName} ·`)).waitFor({ state: 'detached' })
    assert.ok(dialogs.some(message => /Удалить список/.test(message)), `confirmation dialog expected: ${dialogs.join(' | ')}`)
    createdLists.splice(createdLists.indexOf(savedList.id), 1)
    assert.equal((await api(`party/lists/${savedList.id}`)).status, 404)
    await page.getByText(/Пока нет списков/).waitFor()
    assert.ok(await page.getByRole('link', { name: 'Выберите компании в подборе' }).getAttribute('href') === '/companies')
  })

  await check('import: line errors, duplicates, save accepted rows as list', async () => {
    await page.goto(`${web}/account`)
    await page.getByText('Импорт ИНН и ОГРН').click()
    const importName = `RC import ${suffix}`
    const content = ['ИНН', '7707083893', '1027700132195', '7707083893', 'bad'].join('\n')
    await page.locator('input[type=file]').setInputFiles({ name: 'rc-47.csv', mimeType: 'text/csv', buffer: Buffer.from(content) })
    await page.getByRole('button', { name: 'Проверить файл' }).click()
    await page.getByText(/Принято: 2 · Повторов: 1 · Ошибок: 1/).waitFor()
    const rowsText = await page.getByRole('list', { name: 'Результаты по строкам' }).innerText()
    assert.match(rowsText, /Ошибка/)
    assert.match(rowsText, /Повтор/)
    await page.getByLabel('Название нового списка').fill(importName)
    await page.getByRole('button', { name: 'Сохранить как список' }).click()
    await page.getByText(/RC import /).first().waitFor()
    const lists = (await api('party/lists')).json.data
    const imported = lists.find(l => l.name === importName)
    assert.ok(imported, 'import list must exist')
    createdLists.push(imported.id)
    assert.deepEqual([...imported.selected_keys].sort(), ['1027700132195', '7707083893'].sort())
    await api(`party/lists/${imported.id}?confirm=true`, { method: 'DELETE' })
    createdLists.pop()
  })

  await check('error mapping 402/403/409/429/503 and 401 session loss', async () => {
    const errCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await errCtx.addCookies([{ url: web, name: 'accessToken', value: token }])
    const p = await errCtx.newPage()
    p.setDefaultTimeout(10000)
    let next = null
    await p.route('**/api/v1/party/lists', async route => {
      if (route.request().method() !== 'POST') return route.continue()
      if (!next) return route.continue()
      await route.fulfill({ status: next.status, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: next.code, message: 'stub' } }) })
    })
    await p.goto(`${web}/companies?q=${encodeURIComponent(query)}`)
    await p.locator('.cs-list__item').first().waitFor()
    await p.locator('.cs-pick input').nth(0).check()
    await p.locator('.cs-pick input').nth(1).check()
    await p.getByText(/Сохранить в список или выгрузить/).click()
    await p.getByLabel('Название списка', { exact: true }).fill(`err-${suffix}`)
    const cases = [
      { status: 402, code: '-3313', text: 'Проверьте тариф и доступный остаток.' },
      { status: 403, code: '-3300', text: 'Недостаточно прав для этого действия.' },
      { status: 409, code: '-3342', text: 'Данные изменились. Обновите список и проверьте состав.' },
      { status: 429, code: '-3305', text: 'Слишком много запросов. Повторите позже.' },
      { status: 503, code: 'SERVICE', text: 'Сервис недоступен. Повторите попытку.' },
    ]
    for (const c of cases) {
      next = c
      await p.getByRole('button', { name: 'Сохранить список' }).click()
      await p.getByRole('alert').filter({ hasText: c.text }).waitFor()
    }
    next = null
    await p.unroute('**/api/v1/party/lists')
    await p.route('**/api/v1/party/exports', route => route.fulfill({
      status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'SERVICE', message: 'stub' } }),
    }))
    await p.getByRole('button', { name: /Выгрузить выбранные · 0 ₽/ }).click()
    await p.getByRole('alert').filter({ hasText: 'Сервис недоступен. Повторите попытку.' }).waitFor()
    await p.unroute('**/api/v1/party/exports')
    await p.route('**/api/v1/party/lists', route => route.fulfill({
      status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: '-3340', message: 'workspace_unauthorized' } }),
    }))
    await p.getByRole('button', { name: 'Сохранить список' }).click()
    await p.waitForURL('**/login**', { timeout: 10000 })
    await errCtx.close()
  })
} finally {
  for (const id of createdLists) await api(`party/lists/${id}?confirm=true`, { method: 'DELETE' }).catch(() => {})
  await browser.close()
}
if (pageErrors.length) {
  results.push({ name: 'page errors', passed: false, error: pageErrors.slice(0, 5).join(' | ') })
  process.exitCode = 1
}
await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
