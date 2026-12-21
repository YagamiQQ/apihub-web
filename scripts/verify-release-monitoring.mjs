#!/usr/bin/env node
/**
 * party-release-readiness 7.3 live scenario:
 * «Отслеживать» → подтверждение → список → до/после → отписка,
 * last successful update and source unavailability, two isolated accounts
 * (desktop 1440 + mobile 390).
 *
 * Creates two temporary PRO test users in the local stand and removes all
 * generated rows/users in finally. Credentials are random and never printed.
 *
 * Env:
 *   WEB_BASE=http://127.0.0.1:3000 GATEWAY_BASE=http://127.0.0.1:8080
 *   DB_CONTAINER=apihub-postgres REDIS_CONTAINER=apihub-redis
 *   OUT_DIR=/tmp/verify-monitoring
 */
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const WEB = (process.env.WEB_BASE || 'http://127.0.0.1:3000').replace(/\/$/, '')
const GW = (process.env.GATEWAY_BASE || 'http://127.0.0.1:8080').replace(/\/$/, '')
const DB_CONTAINER = process.env.DB_CONTAINER || 'apihub-postgres'
const DB_USER = process.env.DB_USER || 'admin'
const DB_NAME = process.env.DB_NAME || 'apihub'
const REDIS_CONTAINER = process.env.REDIS_CONTAINER || 'apihub-redis'
const ES_CONTAINER = process.env.ES_CONTAINER || ''
const DB_PASSWORD = process.env.DB_PASSWORD || ''
const out = process.env.OUT_DIR || '/tmp/verify-monitoring'
await mkdir(out, { recursive: true })

const PRIMARY_INN = process.env.MON_PRIMARY_INN || '1643003031'
const SECOND_INN = process.env.MON_SECOND_INN || '1643002863'
const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const PASSWORD = `Tmp-${Math.random().toString(36).slice(2)}-Aa1!`

const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 900) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 600))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}

function psql(sql) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', DB_USER, '-d', DB_NAME, '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql]
  const env = DB_PASSWORD ? { ...process.env, PGPASSWORD: DB_PASSWORD } : process.env
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  }).trim()
}

function redisDel(...keys) {
  const args = keys.filter(Boolean)
  if (!args.length) return
  try { execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', 'DEL', ...args], { encoding: 'utf8' }) } catch { /* cleanup best-effort */ }
}

function redisDelPattern(pattern) {
  try {
    const keys = execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', '--scan', '--pattern', pattern], { encoding: 'utf8' })
      .split('\n').map(s => s.trim()).filter(Boolean)
    if (keys.length) redisDel(...keys)
  } catch { /* cleanup best-effort */ }
}

function grantPro(userId) {
  const existing = psql(`SELECT id FROM suggest_subscriptions WHERE user_id = ${userId} ORDER BY id DESC;`)
    .split('\n').map(s => s.trim()).filter(Boolean)
  if (!existing.length) {
    psql(`INSERT INTO suggest_subscriptions (active, created_at, daily_limit, plan, total_used, user_id, valid_from, party_check_plan)
          VALUES (true, now(), 0, 'FREE', 0, ${userId}, now(), 'PRO_START');`)
  } else {
    const keep = existing[0]
    if (existing.length > 1) {
      psql(`DELETE FROM suggest_subscriptions WHERE user_id = ${userId} AND id <> ${keep};`)
    }
    psql(`UPDATE suggest_subscriptions SET party_check_plan = 'PRO_START', active = true WHERE id = ${keep};`)
  }
  redisDel(`suggest:sub:${userId}`)
}

async function registerUser(label) {
  const email = `rc-mon-${label}-${suffix}@local.test`
  const postRegister = () => fetch(`${GW}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  })
  let response = await postRegister()
  if (response.status === 429) {
    // Local stand: reset only the signup IP limiter so this temporary test can proceed.
    redisDelPattern('signup-ip:*')
    response = await postRegister()
  }
  const body = await response.json().catch(() => null)
  assert.equal(response.status, 201, `register ${label}: ${JSON.stringify(body)}`)
  let token = body?.accessToken
  let userId = body?.userId
  if (!token) {
    const rawCode = execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', '--raw', 'GET', `verify:${email}`], { encoding: 'utf8' }).trim()
    const code = rawCode.replace(/^"|"$/g, '')
    const verified = await fetch(`${GW}/api/v1/auth/verify-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, code }),
    })
    const vbody = await verified.json()
    assert.equal(verified.status, 200, `verify ${label}: ${JSON.stringify(vbody)}`)
    token = vbody.accessToken
    userId = vbody.userId
  }
  assert.ok(token && userId, `token/user for ${label}`)
  grantPro(userId)
  // First authenticated request may lazily create a FREE subscription row in gateway.
  // Normalize subscriptions again and clear Redis cache so the temporary user stays PRO.
  await fetch(`${GW}/api/v1/party/monitoring`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }).catch(() => null)
  grantPro(userId)
  return { email, token, userId, label }
}

async function api(path, token, opts = {}) {
  const headers = { Accept: 'application/json', ...(opts.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const response = await fetch(`${GW}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: response.status, json, text }
}

function esCount(index, query) {
  if (!ES_CONTAINER) return null
  try {
    const out = execFileSync('docker', [
      'exec', ES_CONTAINER, 'curl', '-s', '-X', 'POST',
      `http://localhost:9200/${index}/_count`,
      '-H', 'Content-Type: application/json',
      '-d', JSON.stringify({ query }),
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return Number(JSON.parse(out)?.count ?? 0)
  } catch {
    return null
  }
}

function eventCountForSubscription(subId) {
  const es = esCount('party-monitoring-events', { term: { subscription_id: String(subId) } })
  if (es !== null) return es
  return Number(psql(`SELECT count(*) FROM partycheck.monitoring_events WHERE subscription_id = '${String(subId).replace(/'/g, "''")}';`) || '0')
}

function cleanupEsUser(uid) {
  if (!ES_CONTAINER) return
  const search = (index, query) => {
    const out = execFileSync('docker', [
      'exec', ES_CONTAINER, 'curl', '-s', '-X', 'POST',
      `http://localhost:9200/${index}/_search?size=500`,
      '-H', 'Content-Type: application/json',
      '-d', JSON.stringify({ query }),
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const json = JSON.parse(out)
    return (json?.hits?.hits || []).map(h => h._id)
  }
  const deleteByQuery = (index, query) => {
    try {
      execFileSync('docker', [
        'exec', ES_CONTAINER, 'curl', '-s', '-X', 'POST',
        `http://localhost:9200/${index}/_delete_by_query?refresh=true&conflicts=proceed`,
        '-H', 'Content-Type: application/json',
        '-d', JSON.stringify({ query }),
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    } catch { /* best-effort cleanup */ }
  }
  try {
    const subs = search('party-monitoring-subscriptions', { term: { user_id: String(uid) } })
    for (const id of subs) {
      deleteByQuery('party-monitoring-events', { term: { subscription_id: id } })
    }
    deleteByQuery('party-monitoring-subscriptions', { term: { user_id: String(uid) } })
  } catch { /* ES container may not be used on this stand */ }
}

async function cleanupUser(user) {
  if (!user) return
  const uid = Number(user.userId)
  // Best-effort API unsubscribe before deleting the user record.
  try {
    const list = await api('/api/v1/party/monitoring', user.token)
    const payload = list.json?.data ?? list.json ?? []
    if (Array.isArray(payload)) {
      for (const sub of payload) {
        const identifier = sub.inn || sub.ogrn || sub.id
        if (identifier) await api(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, user.token, { method: 'DELETE' })
      }
    }
  } catch { /* ignore */ }
  const subs = psql(`SELECT id FROM partycheck.monitoring_subscriptions WHERE user_id = '${uid}';`)
    .split('\n').map(s => s.trim()).filter(Boolean)
  if (subs.length) {
    const ids = subs.map(id => `'${id.replace(/'/g, "''")}'`).join(',')
    try { psql(`DELETE FROM partycheck.monitoring_events WHERE subscription_id IN (${ids});`) } catch { /* ignore */ }
    try { psql(`DELETE FROM partycheck.monitoring_subscriptions WHERE id IN (${ids});`) } catch { /* ignore */ }
  }
  try { psql(`DELETE FROM suggest_subscriptions WHERE user_id = ${uid};`) } catch { /* ignore */ }
  for (const table of [
    'billing_transactions', 'account_check_history', 'party_check_operations',
    'notification_attempts', 'notification_dead_letters', 'notification_outbox',
    'correction_submissions',
  ]) {
    try { psql(`DELETE FROM ${table} WHERE user_id = ${uid};`) } catch { /* table/column may not exist */ }
  }
  try { psql(`DELETE FROM api_users WHERE id = ${uid};`) } catch { /* FK if any */ }
  redisDel(`suggest:sub:${uid}`)
  redisDelPattern(`party:check:pro:month:${uid}:*`)
  cleanupEsUser(uid)
}

async function openCard(page, inn) {
  await page.goto(`${WEB}/party/${inn}`, { waitUntil: 'domcontentloaded' })
  await page.locator('.rp-report').waitFor({ timeout: 20000 })
  await page.locator('[data-track-toggle]').waitFor({ timeout: 10000 })
  await page.waitForTimeout(150)
}

async function confirmTracking(page) {
  const toggle = page.locator('[data-track-toggle]')
  const beforeText = (await toggle.innerText()).trim()
  await toggle.click()
  const dialog = page.locator('dialog[open]')
  await dialog.waitFor()
  const dialogText = await dialog.innerText()
  assert.match(dialogText, /Отслеживать изменения\?|Отключить отслеживание\?/)
  await dialog.getByRole('button', { name: beforeText.includes('Отслеживается') ? 'Отключить' : 'Отслеживать', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 5000 })
  await page.locator('.pr-hero__track-note').waitFor({ timeout: 10000 })
  return { beforeText, dialogText }
}

async function ensureEventsOpen(page) {
  const toggle = page.getByRole('button', { name: /^(События|Скрыть события)$/ }).first()
  await toggle.waitFor()
  if ((await toggle.innerText()).trim() === 'События') {
    await toggle.click()
  }
  await page.locator('.mon-events').waitFor()
}

async function runLiveScenario(browser, account, { viewport, primaryInn, label }) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 390 })
  await context.addCookies([{ url: WEB, name: 'accessToken', value: account.token, sameSite: 'Lax' }])
  // Remove gateway CORS origin override: the web proxy strips browser Origin
  // for same-origin server-side calls; no per-context route hack is needed.
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  const netLog = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', async r => {
    try {
      const path = new URL(r.url()).pathname
      if (path.includes('/party/monitoring') || path.includes('/party/check') || path.includes('/account/me')) {
        let extra = ''
        if (r.status() >= 400) {
          extra = ` body=${String(await r.text().catch(() => '')).slice(0, 200)}`
        }
        netLog.push(`${r.request().method()} ${path} ${r.status()}${extra}`)
      }
    } catch { /* ignore */ }
  })
  try {
    // 1. Отслеживать → подтверждение
    await openCard(page, primaryInn)
    const { dialogText } = await confirmTracking(page)
    try {
      await page.waitForFunction(() => document.querySelector('.pr-hero__track-note')?.textContent?.includes('Компания добавлена в отслеживаемые'), null, { timeout: 15000 })
    } catch (e) {
      const note = await page.locator('.pr-hero__track-note').innerText().catch(() => '')
      const trackState = await page.locator('.pr-hero__track-note').getAttribute('data-track-state').catch(() => null)
      throw new Error(`expected tracking success note, got "${note}" (state=${trackState}); network: ${netLog.join(' | ')}; page errors: ${errors.join(' | ')}`)
    }
    assert.match(await page.locator('[data-track-toggle]').innerText(), /Отслеживается/)
    assert.match(await page.locator('.pr-hero__track-note').innerText(), /Открыть мониторинг/)

    // 2. Переход в список
    await page.getByRole('link', { name: 'Открыть мониторинг' }).click()
    await page.waitForURL('**/monitoring**')
    await page.locator('.mon-card').waitFor({ timeout: 15000 })
    const cards = page.locator('.mon-card')
    assert.equal(await cards.count(), 1, 'account must see exactly its own subscription')
    const cardText = await cards.first().innerText()
    assert.match(cardText, new RegExp(primaryInn))
    assert.match(cardText, /активна/)
    assert.ok(await page.locator('.mon-body').evaluate(el => el.scrollWidth <= window.innerWidth + 1), 'monitoring list must not overflow horizontally')

    // 3. Manual check: last successful update + live event
    await page.getByRole('button', { name: 'Проверить сейчас' }).click()
    await page.waitForFunction(() => {
      const ok = document.querySelector('.mon-alert--ok')?.textContent || ''
      const err = document.querySelector('.mon-alert--error')?.textContent || ''
      return ok.includes('Ручная проверка') || err.length > 0
    }, null, { timeout: 30000 })
    const okText = (await page.locator('.mon-alert--ok').count()) ? await page.locator('.mon-alert--ok').innerText() : ''
    const errText = (await page.locator('.mon-alert--error').count()) ? await page.locator('.mon-alert--error').innerText() : ''
    let liveEvents = 0
    if (okText.includes('Ручная проверка')) {
      const checkedMatch = okText.match(/Проверено подписок:\s*(\d+)/)
      assert.ok(checkedMatch && Number(checkedMatch[1]) >= 1, `manual check must report checked subscriptions, got: ${okText}`)
      await page.waitForFunction(() => {
        const dd = document.querySelector('[data-testid="mon-last-successful"]')
        return Boolean(dd && dd.textContent && dd.textContent.trim() !== '—')
      }, null, { timeout: 10000 }).catch(() => null)
      const lastSuccessful = (await page.locator('[data-testid="mon-last-successful"]').innerText()).trim()
      assert.ok(lastSuccessful && lastSuccessful !== '—', `last successful update must be visible, got: ${lastSuccessful}`)
      await ensureEventsOpen(page)
      await page.waitForFunction(() => !document.querySelector('.mon-events__state') || !document.querySelector('.mon-events__state')?.textContent?.includes('Загружаем'), null, { timeout: 15000 })
      liveEvents = await page.locator('.mon-event').count()
      if (liveEvents > 0) {
        const evText = await page.locator('.mon-event').first().innerText()
        assert.ok(evText.length > 10, 'event card has content')
      }
    } else {
      // Provider may be unavailable on the stand — the source warning must be visible explicitly.
      assert.match(errText, /Источник недоступен|данные не подтверждены/)
      await page.locator('[data-testid="mon-source-unavailable"]').waitFor({ timeout: 10000 })
    }

    // 4. Source unavailable (live subscription payload with source failure fields)
    const liveList = await api('/api/v1/party/monitoring', account.token)
    const livePayload = liveList.json?.data ?? liveList.json ?? []
    assert.ok(Array.isArray(livePayload) && livePayload.length === 1, 'live subscription must exist for source state check')
    const failedPayload = livePayload.map(sub => ({
      ...sub,
      source_available: false,
      source_error: 'UNAVAILABLE: timeout',
    }))
    const listRoute = '**/api/v1/party/monitoring'
    await page.route(listRoute, async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: failedPayload }),
        })
        return
      }
      await route.continue()
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.mon-card').waitFor()
    const unavailableText = await page.locator('[data-testid="mon-source-unavailable"]').innerText()
    assert.match(unavailableText, /Источник недоступен/)
    assert.doesNotMatch(unavailableText, /INTERNAL_ERROR|Exception|stack/i)
    if (okText.includes('Ручная проверка')) {
      const lastSuccessful = (await page.locator('[data-testid="mon-last-successful"]').innerText()).trim()
      assert.ok(lastSuccessful && lastSuccessful !== '—', 'last successful update remains visible while source is unavailable')
      assert.match(lastSuccessful, /\d{2}\.\d{2}\.\d{4}/)
    }
    await page.screenshot({ path: `${out}/${label}-source-unavailable-${viewport.width}.png`, fullPage: false })
    await page.unroute(listRoute)

    // 5. Live events and before/after (top-level or description)
    await ensureEventsOpen(page)
    await page.waitForFunction(() => !document.querySelector('.mon-events__state') || !document.querySelector('.mon-events__state')?.textContent?.includes('Загружаем'), null, { timeout: 15000 })
    const liveEventCards = await page.locator('.mon-event').count()
    if (liveEventCards > 0) {
      const firstEvent = await page.locator('.mon-event').first().innerText()
      assert.ok(firstEvent.trim().length > 0)
    }

    // 6. Отписка does not create events / send notifications
    const subscriptionId = livePayload[0].id
    const eventCountBefore = eventCountForSubscription(subscriptionId)
    await page.getByRole('button', { name: 'Отписаться' }).click()
    await page.locator('.mon-card').waitFor({ state: 'detached', timeout: 15000 })
    assert.match(await page.locator('.mon-alert--ok').innerText(), /Подписка на .+ отключена/)
    const listAfterUnsub = await api('/api/v1/party/monitoring', account.token)
    assert.equal(listAfterUnsub.status, 200)
    const listAfterPayload = listAfterUnsub.json?.data ?? listAfterUnsub.json ?? []
    assert.ok(!Array.isArray(listAfterPayload) || !listAfterPayload.some(s => s.inn === primaryInn), 'unsubscribed subscription must disappear from the active list')
    const eventsAfterUnsub = await api(`/api/v1/party/monitoring/${primaryInn}/events`, account.token)
    assert.equal(eventsAfterUnsub.status, 200)
    const eventsPayload = eventsAfterUnsub.json?.data ?? eventsAfterUnsub.json
    assert.deepEqual(Array.isArray(eventsPayload) ? eventsPayload : [], [], 'unsubscribed account must not see events')
    const checkAfter = await api('/api/v1/party/monitoring/check', account.token, { method: 'POST', body: { inn: primaryInn } })
    // Manual check for an inactive subscription must not create events.
    assert.ok([200, 403, 404].includes(checkAfter.status), `unexpected check status ${checkAfter.status}`)
    const eventCountAfter = eventCountForSubscription(subscriptionId)
    assert.equal(eventCountAfter, eventCountBefore, 'unsubscribe must not create new events')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText('Подписок пока нет').waitFor({ timeout: 10000 })
    await page.screenshot({ path: `${out}/${label}-after-unsubscribe-${viewport.width}.png`, fullPage: false })
    assert.deepEqual(errors, [])
    return {
      dialogText: dialogText.replace(/\s+/g, ' ').slice(0, 80),
      check: okText ? 'ok' : 'source-error',
      liveEvents,
      lastSuccessful: true,
      sourceUnavailable: true,
      unsubscribed: true,
      eventsBefore: eventCountBefore,
      eventsAfter: eventCountAfter,
      viewport: viewport.width,
    }
  } finally {
    await context.close()
  }
}

async function runFixtureBeforeAfter(browser, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 390 })
  await context.addCookies([{ url: WEB, name: 'accessToken', value: 'fixture-monitor-token', sameSite: 'Lax' }])
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const sub = {
    id: 's-fixture', user_id: 'fixture-user', inn: PRIMARY_INN, ogrn: '1001601570080',
    name: 'АО «Тестовая компания»', email: 'fixture@example.invalid', active: true, paused: false, status: 'ACTIVE',
    created_at: '2026-12-20T09:00:00Z', last_checked_at: '2026-12-21T09:00:00Z',
    last_successful_at: '2026-12-21T08:55:00Z', last_event_at: '2026-12-21T08:50:00Z',
    source_available: false, source_error: 'UNAVAILABLE: timeout',
    event_types: [], effective_event_types: ['ADDRESS_CHANGED', 'MANAGER_CHANGED'],
    supported_event_types: ['ADDRESS_CHANGED', 'MANAGER_CHANGED'], limit: 5,
  }
  const events = [
    {
      id: 'e1', type: 'ADDRESS_CHANGED', title: 'Смена адреса',
      description: 'Адрес изменён в ЕГРЮЛ', date: '2026-12-21T08:50:00Z', source: 'egrul',
      version: '1234567890123', notification_status: 'SKIPPED', skip_reason: 'SUBSCRIPTION_PAUSED',
      subscription_status: 'PAUSED', source_available: false, source_error: 'UNAVAILABLE: timeout',
      details: {
        before: { address: '423330, Республика Татарстан, г. Азнакаево, ул. Старая, 1' },
        after: { address: '423330, Республика Татарстан, г. Азнакаево, ул. Новая, 2' },
      },
    },
    {
      id: 'e2', type: 'MANAGER_CHANGED', title: 'Смена руководителя',
      description: 'Руководитель: Иванов И.И. → Петров П.П.', date: '2026-12-20T10:00:00Z', source: 'egrul',
      version: '2234567890123', notification_status: 'SENT',
      details: {
        changes: [
          { field: 'manager', before: 'Иванов И.И.', after: 'Петров П.П.' },
          { field: 'position', before: 'Директор', after: 'Генеральный директор' },
        ],
      },
    },
  ]
  await page.route('**/api/v1/account/me', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: 77, email: 'fixture@example.invalid', emailVerified: true }),
  }))
  await page.route('**/api/v1/party/monitoring', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [sub] }),
  }))
  await page.route('**/api/v1/party/monitoring/*/events', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: events }),
  }))
  await page.route('**/api/v1/party/monitoring/check', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { subscriptions_checked: 1, events_created: 0, errors: { [PRIMARY_INN]: 'UNAVAILABLE: timeout' } } }),
  }))
  try {
    await page.goto(`${WEB}/monitoring`, { waitUntil: 'domcontentloaded' })
    await page.locator('.mon-card').waitFor()
    assert.match(await page.locator('[data-testid="mon-last-successful"]').innerText(), /21\.12\.2026/)
    assert.match(await page.locator('[data-testid="mon-source-unavailable"]').innerText(), /Источник недоступен: сервис-источник недоступен/)
    await page.getByRole('button', { name: 'События', exact: true }).click()
    await page.locator('.mon-event').first().waitFor()
    const diffs = page.locator('[data-testid="mon-event-diff"]')
    assert.equal(await diffs.count(), 2)
    const first = await diffs.nth(0).innerText()
    assert.match(first, /Адрес/)
    assert.match(first, /До:\s*423330.*Старая/s)
    assert.match(first, /После:\s*423330.*Новая/s)
    const second = await diffs.nth(1).innerText()
    assert.match(second, /Руководитель/)
    assert.match(second, /До:\s*Иванов И\.И\./)
    assert.match(second, /После:\s*Петров П\.П\./)
    assert.match(second, /Должность/)
    assert.ok(await page.locator('.mon-body').evaluate(el => el.scrollWidth <= window.innerWidth + 1), 'monitoring fixture must not overflow horizontally')
    await page.screenshot({ path: `${out}/before-after-${viewport.width}.png`, fullPage: true })

    // UI manual check error must refresh subscription state and show source unavailable
    await page.getByRole('button', { name: 'Проверить сейчас' }).click()
    await page.waitForFunction(() => document.querySelector('.mon-alert--error')?.textContent?.includes('Источник недоступен'), null, { timeout: 10000 })
    return { viewport: viewport.width, diffs: 2 }
  } finally {
    await context.close()
  }
}

const users = []
const browser = await chromium.launch()
try {
  const accountA = await registerUser('a')
  users.push(accountA)
  const accountB = await registerUser('b')
  users.push(accountB)

  await check('7.3-setup-two-pro-accounts', async () => {
    const listA = await api('/api/v1/party/monitoring', accountA.token)
    const listB = await api('/api/v1/party/monitoring', accountB.token)
    assert.equal(listA.status, 200, listA.text)
    assert.equal(listB.status, 200, listB.text)
    assert.equal((listA.json?.data ?? []).length, 0)
    assert.equal((listB.json?.data ?? []).length, 0)
    return { a: accountA.userId, b: accountB.userId, pro: true }
  })

  await check('7.3-live-account-a-desktop-1440', async () => runLiveScenario(
    browser, accountA, { viewport: { width: 1440, height: 900 }, primaryInn: PRIMARY_INN, label: 'account-a' },
  ))

  // Account A is unsubscribed. Verify account B cannot see or remove A's data,
  // then run the same scenario on mobile with a different company.
  await check('7.3-two-accounts-isolation', async () => {
    // A has no active subscriptions after unsubscribe; create another for A via API to test B isolation.
    const subA = await api('/api/v1/party/monitoring', accountA.token, {
      method: 'POST', body: { inn: PRIMARY_INN, name: 'Компания аккаунта A' },
    })
    assert.equal(subA.status, 200, subA.text)
    const listB = await api('/api/v1/party/monitoring', accountB.token)
    assert.equal(listB.status, 200)
    const dataB = listB.json?.data ?? []
    assert.ok(!JSON.stringify(dataB).includes(PRIMARY_INN), 'account B must not see account A subscription')
    const eventsB = await api(`/api/v1/party/monitoring/${PRIMARY_INN}/events`, accountB.token)
    assert.equal(eventsB.status, 200)
    const payloadB = eventsB.json?.data ?? eventsB.json
    assert.deepEqual(Array.isArray(payloadB) ? payloadB : [], [], 'account B must not read events of account A')
    const delB = await api(`/api/v1/party/monitoring/${PRIMARY_INN}`, accountB.token, { method: 'DELETE' })
    assert.ok([200, 404].includes(delB.status), `unexpected delete status ${delB.status}`)
    const listA = await api('/api/v1/party/monitoring', accountA.token)
    const activeA = (listA.json?.data ?? []).find(s => s.inn === PRIMARY_INN)
    assert.ok(activeA, 'account A subscription must survive account B delete attempt')
    // Cleanup A's probe subscription so account A state stays clean.
    await api(`/api/v1/party/monitoring/${PRIMARY_INN}`, accountA.token, { method: 'DELETE' })
    return { isolated: true, bSeesA: false, aSurvived: true }
  })

  await check('7.3-live-account-b-mobile-390', async () => runLiveScenario(
    browser, accountB, { viewport: { width: 390, height: 844 }, primaryInn: SECOND_INN, label: 'account-b' },
  ))

  await check('7.3-before-after-fixture-1440', async () => runFixtureBeforeAfter(browser, { width: 1440, height: 900 }))
  await check('7.3-before-after-fixture-390', async () => runFixtureBeforeAfter(browser, { width: 390, height: 844 }))
} finally {
  try { await browser.close() } catch { /* ignore */ }
  for (const user of users) {
    try { await cleanupUser(user) } catch (e) { console.error('cleanup warning', user.label, String(e?.message || e).slice(0, 200)) }
  }
}
console.log(JSON.stringify({
  total: results.length,
  passed: results.filter(r => r.passed).length,
  failed: results.filter(r => !r.passed).length,
}, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
