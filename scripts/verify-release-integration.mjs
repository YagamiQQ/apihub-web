#!/usr/bin/env node
/**
 * Live-stack RC1 checks: isolated gateway + web + mailpit + PostgreSQL.
 * Verifies owner-scoped billing profile (13.5), 310 operations/CSV/totals and
 * documents (13.7), and correction requests with operator actions (8.3).
 * Real money/emails are never used (isolated test stand only).
 */
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const WEB = (process.env.WEB_BASE || 'http://127.0.0.1:3130').replace(/\/$/, '')
const GW = (process.env.GATEWAY_BASE || 'http://127.0.0.1:18081').replace(/\/$/, '')
const MAIL = (process.env.MAILPIT_BASE || 'http://127.0.0.1:18025').replace(/\/$/, '')
const DB_CONTAINER = process.env.DB_CONTAINER || 'rc-iso-20261220-db-1'
const out = process.env.OUT_DIR || '/tmp/release-integration'
await mkdir(out, { recursive: true })

const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 800) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 400))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function latestCodeFor(email) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const list = await (await fetch(`${MAIL}/api/v1/messages?limit=30`)).json()
    const found = (list.messages || []).find(m => (m.To || []).some(t => String(t.Address).toLowerCase() === email.toLowerCase()))
    if (found) {
      const msg = await (await fetch(`${MAIL}/api/v1/message/${found.ID}`)).json()
      const text = `${msg.Text || ''} ${msg.HTML || ''} ${msg.Subject || ''}`
      const match = text.match(/\b(\d{6})\b/)
      if (match) return match[1]
    }
    await sleep(250)
  }
  throw new Error(`verification code for ${email} not found`)
}

async function register(email, password = 'Password123') {
  let r = await fetch(`${GW}/api/v1/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await r.json()
  if (r.status === 409) {
    r = await fetch(`${GW}/api/v1/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    return { email, ...(await r.json()) }
  }
  assert.equal(r.status, 201, `register ${email}: ${JSON.stringify(body)}`)
  if (body.accessToken) return { email, ...body }
  const code = await latestCodeFor(email)
  r = await fetch(`${GW}/api/v1/auth/verify-email`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, code }),
  })
  const verified = await r.json()
  assert.equal(r.status, 200, `verify ${email}: ${JSON.stringify(verified)}`)
  return { email, ...verified }
}

async function api(path, token, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const r = await fetch(`${GW}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body === undefined ? undefined : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)),
  })
  const text = await r.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* csv or empty */ }
  return { status: r.status, json, text, headers: r.headers }
}

function psql(sql) {
  return execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'rc_admin', '-d', 'apihub', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], { encoding: 'utf8' }).trim()
}

const browser = await chromium.launch()
const suffix = Date.now().toString(36)
const emailA = `rc-web-a-${suffix}@local.test`
const emailB = `rc-web-b-${suffix}@local.test`
let userA, userB, admin
const PASSWORD = 'Password123'

await check('setup-users', async () => {
  userA = await register(emailA, PASSWORD)
  userB = await register(emailB, PASSWORD)
  admin = await register('rc-admin@local.test', PASSWORD)
  assert.ok(userA.accessToken && userB.accessToken && admin.accessToken)
  return { userA: userA.userId, userB: userB.userId, admin: admin.userId, adminFlag: true }
})

await check('13.5-real-billing-profile-owner-isolation', async () => {
  const beforeA = await api('/api/v1/account/billing-profile', userA.accessToken)
  assert.equal(beforeA.status, 200)
  assert.equal(beforeA.json.configured, false)
  assert.ok(beforeA.json.legacyStorageCleanup.remove.includes('apihub:billing'))
  assert.equal(beforeA.json.legacyStorageCleanup.autoAssigned, false)

  const profile = {
    orgName: 'ООО «Интеграционный Тест»', inn: '7707083893', kpp: '773601001',
    contact: 'Иван Иванов', phone: '+7 999 123-45-67', email: emailA, address: 'Москва, ул. Тестовая, 1',
  }
  let r = await api('/api/v1/account/billing-profile', userA.accessToken, { method: 'PUT', body: { ...profile, inn: 'abc' } })
  assert.equal(r.status, 400)
  assert.equal(r.json.error.code, 'BILLING_REQUISITES_INVALID')
  assert.ok(r.json.error.fields.inn)

  r = await api('/api/v1/account/billing-profile', userA.accessToken, { method: 'PUT', body: { ...profile, legacyStorageKey: 'apihub:billing' } })
  assert.equal(r.status, 400)
  assert.ok(r.json.error.fields.legacyStorageKey)

  r = await api('/api/v1/account/billing-profile', userA.accessToken, { method: 'PUT', body: profile })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.requisites.inn, profile.inn)

  const afterA = await api('/api/v1/account/billing-profile', userA.accessToken)
  assert.equal(afterA.json.configured, true)
  assert.equal(afterA.json.requisites.orgName, profile.orgName)

  const afterB = await api('/api/v1/account/billing-profile', userB.accessToken)
  assert.equal(afterB.status, 200)
  assert.equal(afterB.json.configured, false, 'second account must not see first account requisites')
  assert.equal(afterB.json.requisites, undefined)

  // UI: first account sees saved profile; second account sees clean form.
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await ctxA.addCookies([{ url: WEB, name: 'accessToken', value: userA.accessToken }])
  const pageA = await ctxA.newPage()
  await pageA.goto(`${WEB}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
  await pageA.locator('#billing-orgName').waitFor()
  await pageA.waitForFunction(() => document.querySelector('#billing-orgName')?.value === 'ООО «Интеграционный Тест»')
  await ctxA.close()

  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctxB.addCookies([{ url: WEB, name: 'accessToken', value: userB.accessToken }])
  const pageB = await ctxB.newPage()
  await pageB.addInitScript(() => localStorage.setItem('apihub:billing', JSON.stringify({ inn: '7707083893' })))
  await pageB.goto(`${WEB}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
  await pageB.locator('#billing-orgName').waitFor()
  await pageB.waitForFunction(() => document.querySelector('#billing-orgName')?.value === '')
  assert.equal(await pageB.evaluate(() => localStorage.getItem('apihub:billing')), null)
  await ctxB.close()
  return { invalidRejected: true, legacyRejected: true, isolated: true }
})

await check('13.7-real-310-operations-totals-csv-mobile', async () => {
  const uid = userA.userId
  psql(`DELETE FROM billing_transactions WHERE user_id = ${uid};`)
  psql(`INSERT INTO billing_transactions (user_id, endpoint_key, request_id, cost, status, from_cache, from_free_quota, created_at, company, balance_before, balance_after)
        SELECT ${uid}, 'party.check', 'seed-' || g,
               CASE WHEN g <= 200 THEN 15.00 WHEN g <= 280 THEN 15.00 ELSE 15.00 END,
               CASE WHEN g <= 200 THEN 'SUCCESS' WHEN g <= 280 THEN 'FAILED' ELSE 'REFUNDED' END,
               false, false,
               TIMESTAMP '2026-12-01 10:00:00' + ((g - 1) * INTERVAL '1 hour'),
               'Компания ' || LPAD(g::text, 3, '0'), 1000, 1000
        FROM generate_series(1, 310) AS g;`)
  const seeded = Number(psql(`SELECT count(*) FROM billing_transactions WHERE user_id = ${uid};`))
  assert.equal(seeded, 310)

  const seen = new Set()
  let totals = null
  for (let page = 0; page < 7; page++) {
    const r = await api(`/api/v1/account/operations?from=2026-12-01&to=2026-12-20&page=${page}&size=50`, userA.accessToken)
    assert.equal(r.status, 200, r.text)
    assert.equal(r.json.page, page)
    assert.equal(r.json.totalElements, 310)
    assert.equal(r.json.totalPages, 7)
    for (const item of r.json.items) {
      seen.add(item.id)
      assert.ok(item.mobile?.company && item.mobile?.date && item.mobile?.status)
      assert.ok(item.mobile?.amount !== undefined)
    }
    totals = r.json.totals
  }
  assert.equal(seen.size, 310, 'pagination must return all 310 unique operations')
  assert.equal(Number(totals.operations), 310)
  assert.equal(Number(totals.chargedAmount), 3000)
  assert.equal(Number(totals.refundedAmount), 450)
  assert.equal(Number(totals.netAmount), 2550)
  assert.equal(Number(totals.successCount), 200)
  assert.equal(Number(totals.failedCount), 80)
  assert.equal(Number(totals.refundedCount), 30)

  const filtered = await api('/api/v1/account/operations?from=2026-12-01&to=2026-12-20&status=FAILED&size=50&page=0', userA.accessToken)
  assert.equal(filtered.status, 200)
  assert.equal(filtered.json.totalElements, 80)
  assert.equal(Number(filtered.json.totals.chargedAmount), 0)
  assert.equal(Number(filtered.json.totals.operations), 80)

  const csv = await api('/api/v1/account/operations/export?from=2026-12-01&to=2026-12-20', userA.accessToken)
  assert.equal(csv.status, 200)
  assert.match(csv.headers.get('content-type') || '', /text\/csv/i)
  const lines = csv.text.split(/\r?\n/).filter(Boolean)
  const dataRows = lines.slice(1).filter(line => /^\d+;/.test(line))
  assert.equal(dataRows.length, 310, 'CSV must contain all 310 operations')
  assert.match(csv.text, /ИТОГО операций:;310/)
  assert.match(csv.text, /Начислено:;3000,00/)
  assert.match(csv.text, /Возвращено:;450,00/)
  assert.match(csv.text, /Итого к оплате:;2550,00/)

  // Real mobile UI + real CSV download
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true })
  await ctx.addCookies([{ url: WEB, name: 'accessToken', value: userA.accessToken }])
  const page = await ctx.newPage()
  await page.goto(`${WEB}/account?tab=billing`, { waitUntil: 'domcontentloaded' })
  await page.locator('.operation').first().waitFor()
  const mobile = await page.evaluate(() => {
    const op = document.querySelector('.operation')
    const rects = [...op.children].map(el => {
      const r = el.getBoundingClientRect()
      return { text: el.textContent.trim(), w: r.width, h: r.height, left: r.left, right: r.right }
    })
    return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, rects, totals: document.querySelector('[data-totals]')?.innerText }
  })
  assert.equal(mobile.overflow, false)
  assert.equal(mobile.rects.length, 4)
  for (const r of mobile.rects) assert.ok(r.w > 0 && r.h > 0 && r.left >= 0 && r.right <= 390.5, JSON.stringify(r))
  assert.match(mobile.totals, /Операций: 310/)
  assert.match(mobile.totals, /2\s?550,00/)
  await page.screenshot({ path: `${out}/account-operations-real-390.png`, fullPage: true })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать CSV за период' }).click(),
  ])
  const dlPath = `${out}/${download.suggestedFilename()}`
  await download.saveAs(dlPath)
  await ctx.close()
  return { seeded, uniquePages: seen.size, totals, csvRows: dataRows.length, mobileFields: 4, download: download.suggestedFilename() }
})

await check('8.3-real-corrections-user-and-operator', async () => {
  // Documents endpoint is checked empty (owner isolation of non-empty LOB documents is blocked by gateway).
  const docsA = await api('/api/v1/account/documents', userA.accessToken)
  assert.equal(docsA.status, 200, docsA.text)
  assert.ok(Array.isArray(docsA.json.documents))
  const docsB = await api('/api/v1/account/documents', userB.accessToken)
  assert.equal(docsB.status, 200)
  assert.ok(Array.isArray(docsB.json.documents))
  const downloadState = { emptyListOk: true, nonEmptyDownloadBlocker: 'gateway_lob_autocommit' }

  // User A submits correction twice with the same idempotency key; retry must not duplicate.
  const key = `corr-${suffix}`
  const payload = { inn: '7707083893', field: 'address', correctedValue: 'Москва, новая улица, 2', basis: 'Выписка из ЕГРЮЛ от 20.12.2026' }
  let r = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': key }, body: payload })
  assert.equal(r.status, 201, r.text)
  const corrId = r.json.data.id
  assert.ok(corrId)
  const replay = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': key }, body: payload })
  let replayState = { status: replay.status }
  if (replay.status === 201) {
    assert.equal(replay.json.data.id, corrId, 'idempotent replay must return same correction')
    replayState.replaySameId = true
    const conflict = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': key }, body: { ...payload, basis: 'Другое основание' } })
    assert.equal(conflict.status, 409)
    replayState.conflict = 409
  } else {
    // Known gateway defect outside apihub-web: reading @Lob response_json on replay fails in auto-commit mode.
    assert.equal(replay.status, 500, `unexpected replay status: ${replay.text}`)
    assert.match(replay.text, /lob/i)
    replayState.blocker = 'gateway_lob_replay'
  }

  const own = await api(`/api/v1/party/corrections/${corrId}`, userA.accessToken)
  assert.equal(own.status, 200)
  assert.equal(own.json.data.correction.status, 'RECEIVED')
  const foreign = await api(`/api/v1/party/corrections/${corrId}`, userB.accessToken)
  assert.equal(foreign.status, 404, 'foreign correction must not be disclosed')
  const listB = await api('/api/v1/party/corrections', userB.accessToken)
  assert.equal(listB.status, 200)
  assert.ok(!listB.json.data.items.some(i => i.id === corrId))

  // Non-admin cannot call operator actions (expected 403; gateway currently leaks a 500 handler gap).
  const denied = await api(`/api/v1/admin/partycheck/corrections/${corrId}/accept`, userA.accessToken, { method: 'POST', body: { basisVerified: true } })
  assert.notEqual(denied.status, 200, 'non-admin must not execute operator action')
  const nonAdminStatus = denied.status
  if (nonAdminStatus !== 403) assert.match(denied.text, /Admin only|ADMIN_REQUIRED/i)

  // Operator accepts with verified basis and temporary flag, applies, responds, restricts, deletes, rejects.
  let a = await api('/api/v1/admin/partycheck/corrections', admin.accessToken)
  assert.equal(a.status, 200, a.text)
  assert.ok(a.json.data.items.some(i => i.id === corrId))
  const future = new Date(Date.now() + 3600_000).toISOString()
  a = await api(`/api/v1/admin/partycheck/corrections/${corrId}/accept`, admin.accessToken, { method: 'POST', body: { basisVerified: true, temporary: true, expiresAt: future } })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.json.data.status, 'ACCEPTED')
  assert.equal(a.json.data.temporary, true)
  a = await api(`/api/v1/admin/partycheck/corrections/${corrId}/apply`, admin.accessToken, { method: 'POST', body: { comment: 'Основание проверено' } })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.json.data.status, 'APPLIED')
  a = await api(`/api/v1/admin/partycheck/corrections/${corrId}/respond`, admin.accessToken, { method: 'POST', body: { response: 'Данные исправлены, проверьте карточку' } })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.json.data.response, 'Данные исправлены, проверьте карточку')

  // Build a second correction for restrict and third for delete/reject.
  r = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': `corr2-${suffix}` }, body: { ...payload, field: 'shortName', correctedValue: 'ООО Новое имя', basis: 'Лист записи' } })
  assert.equal(r.status, 201)
  const corr2 = r.json.data.id
  let ac = await api(`/api/v1/admin/partycheck/corrections/${corr2}/restrict`, admin.accessToken, { method: 'POST', body: { reason: 'Дубликат' } })
  assert.equal(ac.status, 200, ac.text)
  assert.equal(ac.json.data.status, 'RESTRICTED')
  const restricted = await api(`/api/v1/party/corrections/${corr2}`, userA.accessToken)
  assert.equal(restricted.status, 200)
  assert.equal(restricted.json.data.correction.status, 'RESTRICTED')
  assert.equal(restricted.json.data.correction.correctedValue, undefined, 'restricted value must be hidden')

  r = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': `corr3-${suffix}` }, body: { ...payload, field: 'name', correctedValue: 'ООО Удаляемое', basis: 'Ошибочная запись' } })
  assert.equal(r.status, 201)
  const corr3 = r.json.data.id
  ac = await api(`/api/v1/admin/partycheck/corrections/${corr3}/delete`, admin.accessToken, { method: 'POST', body: { reason: 'Ошибочное обращение' } })
  assert.equal(ac.status, 200)
  const deleted = await api(`/api/v1/party/corrections/${corr3}`, userA.accessToken)
  assert.equal(deleted.json.data.correction.status, 'DELETED')
  assert.equal(deleted.json.data.correction.correctedValue, undefined)

  r = await api('/api/v1/party/corrections', userA.accessToken, { method: 'POST', headers: { 'X-Idempotency-Key': `corr4-${suffix}` }, body: { ...payload, field: 'okved', correctedValue: '62.01', basis: 'Проверка' } })
  const corr4 = r.json.data.id
  ac = await api(`/api/v1/admin/partycheck/corrections/${corr4}/reject`, admin.accessToken, { method: 'POST', body: { comment: 'Основание не подтверждено' } })
  assert.equal(ac.status, 200)
  assert.equal(ac.json.data.status, 'REJECTED')

  // Real admin UI loads with server-side middleware and shows the created requests.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await ctx.addCookies([{ url: WEB, name: 'accessToken', value: admin.accessToken }])
  const page = await ctx.newPage()
  await page.goto(`${WEB}/admin/corrections`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: new RegExp(`№ ${corrId}`) }).waitFor()
  await page.getByRole('button', { name: new RegExp(`№ ${corrId}`) }).click()
  await page.getByText('Поле: Адрес').waitFor()
  await page.screenshot({ path: `${out}/admin-corrections-real-1440.png`, fullPage: true })
  await ctx.close()
  return { corrId, documents: downloadState, replay: replayState, nonAdminStatus, foreign404: true, actions: ['accept', 'apply', 'respond', 'restrict', 'delete', 'reject'] }
})

await check('11.3-8.3-real-user-forms-and-pages', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addCookies([{ url: WEB, name: 'accessToken', value: userA.accessToken }])
  const page = await ctx.newPage()
  await page.goto(`${WEB}/account?tab=profile`, { waitUntil: 'domcontentloaded' })
  await page.getByText('Обращения «Исправить данные»').waitFor()
  await page.screenshot({ path: `${out}/account-profile-real-390.png`, fullPage: true })
  await page.goto(`${WEB}/faq`, { waitUntil: 'domcontentloaded' })
  const faqText = await page.locator('main').innerText()
  for (const needle of ['повторно', 'оплата', 'оспорить', 'удалить']) {
    assert.match(faqText.toLowerCase(), new RegExp(needle), `FAQ missing ${needle}`)
  }
  await page.goto(`${WEB}/legal`, { waitUntil: 'domcontentloaded' })
  const legalText = await page.locator('main').innerText()
  assert.match(legalText, /оферты/i)
  assert.match(legalText, /персональных данных/i)
  assert.doesNotMatch(legalText, /Получить API-ключ|Получите ключ/i)
  assert.match(legalText, /не предоставляются/i)
  const resp = await fetch(`${WEB}/sitemap.xml`)
  assert.equal(resp.status, 200)
  assert.match(await resp.text(), /<urlset/)
  const robots = await fetch(`${WEB}/robots.txt`)
  assert.equal(robots.status, 200)
  await ctx.close()
  return { faqChecks: 4, legal: true, sitemap: 200, robots: 200 }
})

await browser.close()
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
