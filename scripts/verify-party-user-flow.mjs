#!/usr/bin/env node
/**
 * Интеграционная проверка пользовательского сценария карточки на живом стеке:
 * web (Nuxt) → gateway → party → PostgreSQL/ES.
 *
 * Запуск:
 *   npm run verify:party-user-flow
 *
 * Переменные окружения:
 *   WEB_BASE=http://localhost:3000
 *   GATEWAY_BASE=http://apihub-gateway:8080 (по умолчанию http://localhost:8080)
 *   BROWSER_SAMPLE=8            — сколько компаний прогонять в браузере
 *   MAX_BROWSER_CARD_MS=1500    — порог клик→карточка в браузере
 *   MAX_API_CARD_MS=1500        — порог gateway→карточка (первый/тёплый ответ)
 */
import { chromium } from 'playwright'

const WEB_BASE = (process.env.WEB_BASE || 'http://localhost:3000').replace(/\/$/, '')
const GATEWAY_BASE = (process.env.GATEWAY_BASE || 'http://localhost:8080').replace(/\/$/, '')
const BROWSER_SAMPLE = Math.max(1, Number(process.env.BROWSER_SAMPLE || 8))
const MAX_BROWSER_CARD_MS = Number(process.env.MAX_BROWSER_CARD_MS || 1500)
const MAX_API_CARD_MS = Number(process.env.MAX_API_CARD_MS || 1500)

const failures = []
const checks = { value: 0 }

function assert(cond, message) {
  checks.value++
  if (!cond) failures.push(message)
}

function percentile(values, p) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, idx)]
}

function round(n) {
  return Math.round(n * 10) / 10
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function fetchJson(url, timeoutMs = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    let json = null
    try {
      json = await response.json()
    } catch {
      json = null
    }
    return { status: response.status, json }
  } finally {
    clearTimeout(timer)
  }
}

async function loadCompanies() {
  const { status, json } = await fetchJson(
    `${GATEWAY_BASE}/api/v1/party/selection?limit=100&offset=0`,
  )
  assert(status === 200, `selection: expected HTTP 200, got ${status}`)
  const items = json?.data?.items
  assert(Array.isArray(items), 'selection: data.items must be array')
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('selection returned no companies')
  }
  assert(json?.data?.total === 100, `selection: expected total=100, got ${json?.data?.total}`)
  return items
}

function identifierOf(company) {
  return String(company.inn || company.ogrn || '')
}

async function checkAllCards(companies) {
  const timings = []
  for (const company of companies) {
    const id = identifierOf(company)
    assert(Boolean(id), 'selection item has neither inn nor ogrn')
    const param = company.inn ? 'inn' : 'ogrn'
    const url = `${GATEWAY_BASE}/api/v1/party/check?${param}=${encodeURIComponent(id)}`
    const started = performance.now()
    let { status, json } = await fetchJson(url)
    // Gateway имеет IP rate limit 30 req/sec; при 429 ждём окно и повторяем,
    // чтобы интеграционный прогон проверял карточки, а не лимитер.
    if (status === 429) {
      await sleep(1100)
      const retry = await fetchJson(url)
      status = retry.status
      json = retry.json
    }
    const elapsed = performance.now() - started
    timings.push(elapsed)
    assert(status === 200, `gateway card ${id}: expected HTTP 200, got ${status}`)
    assert(json?.success === true, `gateway card ${id}: success must be true`)
    const data = json?.data
    if (company.inn) {
      assert(data?.inn === id, `gateway card ${id}: response inn mismatch (${data?.inn})`)
    } else {
      assert(data?.ogrn === id, `gateway card ${id}: response ogrn mismatch (${data?.ogrn})`)
    }
    assert(Boolean(data?.identity?.name?.short_with_opf), `gateway card ${id}: identity name missing`)
    assert(elapsed <= MAX_API_CARD_MS,
      `gateway card ${id}: ${round(elapsed)} ms > ${MAX_API_CARD_MS} ms`)
    await sleep(50)
  }
  return {
    count: timings.length,
    min: round(Math.min(...timings)),
    p50: round(percentile(timings, 50)),
    p95: round(percentile(timings, 95)),
    max: round(Math.max(...timings)),
  }
}

async function verifyOpaqueServerOutput(companies) {
  const company = companies[0]
  const id = identifierOf(company)
  const param = company.inn ? 'inn' : 'ogrn'
  const bffUrl = `${WEB_BASE}/api/party-card?${param}=${encodeURIComponent(id)}`
  const res = await fetch(bffUrl)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  assert(res.status === 200, `bff party-card: expected HTTP 200, got ${res.status}`)
  assert(json?.ok === true, 'bff party-card: ok must be true')
  assert(typeof json?.env === 'string' && json.env.startsWith('v1.'), 'bff party-card: env must be opaque v1 envelope')
  assert(json?.data === undefined && json?.report === undefined, 'bff party-card: raw data/report object must not be returned')
  assert(!text.includes('masked_fields') && !text.includes('"sections"') && !text.includes('"identity"'),
    'bff party-card: response leaks structured company object')
  assert(!text.includes('Аслалиев') && !text.includes('Новация'), 'bff party-card: response leaks plaintext company fields')

  const pageRes = await fetch(`${WEB_BASE}/party/${encodeURIComponent(id)}`)
  const html = await pageRes.text()
  assert(pageRes.status === 200, `ssr card: expected HTTP 200, got ${pageRes.status}`)
  const match = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  const payload = match ? match[1] : ''
  assert(Boolean(payload), 'ssr card: __NUXT_DATA__ payload missing')
  assert(payload.includes('v1.'), 'ssr card: payload must contain opaque envelope')
  assert(!payload.includes('masked_fields') && !payload.includes('"sections"') && !payload.includes('"identity"'),
    'ssr card: __NUXT_DATA__ leaks structured company object')
  assert(!html.includes('class="rp-skeleton'), 'ssr card: rendered skeleton instead of card')
  return { bffBytes: Buffer.byteLength(text, 'utf8'), payloadBytes: Buffer.byteLength(payload, 'utf8') }
}

async function findQueryFor(company, requireFirst = false) {
  const words = String(company.short_name || company.name || '')
    .replace(/[«»"']/g, ' ')
    .split(/\s+/)
    .map(word => word.replace(/[^A-Za-zА-Яа-яЁё0-9-]/g, ''))
    .filter(word => word.length >= 5)
    .sort((a, b) => b.length - a.length)
  const candidates = [...new Set(words)]
  const innPrefix = String(company.inn || '').slice(0, 9)
  // 9 цифр: UI намеренно не показывает подсказки для полного 10/12-значного
  // числового ввода (там срабатывает прямой submit), поэтому имитируем
  // пользовательский ввод названия или префикса ИНН.
  if (innPrefix.length === 9) candidates.push(innPrefix)
  const id = identifierOf(company)

  for (const q of candidates) {
    const { status, json } = await fetchJson(
      `${GATEWAY_BASE}/api/v1/party/search?q=${encodeURIComponent(q)}&limit=6&autocomplete=true`,
    )
    if (status !== 200 || !json?.success) continue
    const items = Array.isArray(json?.data?.items) ? json.data.items : []
    const idx = items.findIndex(item => identifierOf(item) === id)
    if (idx >= 0 && (!requireFirst || idx === 0)) return q
  }
  return null
}

async function openSuggestion(page, query, id) {
  await page.goto(`${WEB_BASE}/`, { waitUntil: 'networkidle' })
  await page.locator('#ls-query').fill(query)
  const item = page.locator('.ls-suggest__item', { hasText: id }).first()
  await item.waitFor({ state: 'visible', timeout: 8000 })
  return item
}

async function main() {
  const companies = await loadCompanies()
  console.log(`[flow] companies=${companies.length}`)
  const apiStats = await checkAllCards(companies)
  const opaqueStats = await verifyOpaqueServerOutput(companies)
  console.log(`[flow] gateway cards: ${JSON.stringify(apiStats)}`)
  console.log(`[flow] opaque output: ${JSON.stringify(opaqueStats)}`)

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(String(error)))

  const browserStats = []
  const sample = companies.slice(0, Math.min(BROWSER_SAMPLE, companies.length))

  for (let i = 0; i < sample.length; i++) {
    const company = sample[i]
    const id = identifierOf(company)
    const query = await findQueryFor(company, false)
    assert(Boolean(query), `suggest: no query found for ${id}`)
    if (!query) continue

    const item = await openSuggestion(page, query, id)
    const started = performance.now()
    await item.click()
    await page.waitForFunction(
      targetId => window.location.pathname === `/party/${targetId}`,
      id,
      { timeout: 1000 },
    )
    const urlMs = performance.now() - started
    assert(urlMs <= 500, `suggest ${id}: URL change took ${round(urlMs)} ms > 500 ms`)
    await page.waitForSelector('.rp-report', { timeout: 12000 })
    const totalMs = performance.now() - started
    browserStats.push({ id, clickToUrlMs: round(urlMs), clickToCardMs: round(totalMs) })
    assert(totalMs <= MAX_BROWSER_CARD_MS,
      `browser card ${id}: ${round(totalMs)} ms > ${MAX_BROWSER_CARD_MS} ms`)
    assert((await page.locator('.rp-report').innerText()).includes(id),
      `browser card ${id}: card does not contain identifier`)
  }

  // Skeleton Screen: принудительно задерживаем ответ карточки, чтобы успеть
  // проверить его появление сразу после клика (имитация медленной сети).
  const skeletonCompany = sample[0] || companies[0]
  const skeletonId = identifierOf(skeletonCompany)
  const skeletonQuery = await findQueryFor(skeletonCompany, false)
  assert(Boolean(skeletonQuery), `skeleton: no query for ${skeletonId}`)
  if (skeletonQuery) {
    const delayed = async route => {
      await new Promise(resolve => setTimeout(resolve, 400))
      await route.continue()
    }
    await page.route('**/api/party-card**', delayed)
    const item = await openSuggestion(page, skeletonQuery, skeletonId)
    const started = performance.now()
    await item.click()
    await page.waitForFunction(
      targetId => window.location.pathname === `/party/${targetId}`,
      skeletonId,
      { timeout: 1000 },
    )
    await page.waitForTimeout(80)
    const skeletonVisible = await page.locator('.rp-skeleton').isVisible().catch(() => false)
    assert(skeletonVisible, `skeleton ${skeletonId}: not visible after click`)
    await page.waitForSelector('.rp-report', { timeout: 12000 })
    const elapsed = performance.now() - started
    assert(elapsed >= 300, `skeleton ${skeletonId}: delayed response finished too early (${round(elapsed)} ms)`)
    await page.unroute('**/api/party-card**', delayed)
    console.log(`[flow] skeleton ok (${skeletonId}), delayed total=${round(elapsed)} ms`)
  }

  // Клавиатурный выбор: ArrowDown + Enter по первой подсказке.
  const keyboardCompany = companies.find(c => identifierOf(c) !== skeletonId) || skeletonCompany
  const keyboardId = identifierOf(keyboardCompany)
  const keyboardQuery = await findQueryFor(keyboardCompany, true)
  assert(Boolean(keyboardQuery), `keyboard: no first-item query for ${keyboardId}`)
  if (keyboardQuery) {
    await page.goto(`${WEB_BASE}/`, { waitUntil: 'networkidle' })
    await page.locator('#ls-query').fill(keyboardQuery)
    await page.locator('.ls-suggest__item', { hasText: keyboardId }).first()
      .waitFor({ state: 'visible', timeout: 8000 })
    await page.locator('#ls-query').press('ArrowDown')
    const started = performance.now()
    await page.locator('#ls-query').press('Enter')
    await page.waitForFunction(
      targetId => window.location.pathname === `/party/${targetId}`,
      keyboardId,
      { timeout: 1500 },
    )
    await page.waitForSelector('.rp-report', { timeout: 12000 })
    console.log(`[flow] keyboard ok (${keyboardId}), total=${round(performance.now() - started)} ms`)
  }

  assert(pageErrors.length === 0, `browser JS errors: ${pageErrors.join('; ')}`)

  await browser.close()

  const clickToCard = browserStats.map(s => s.clickToCardMs)
  const summary = {
    companies: companies.length,
    gatewayCardMs: apiStats,
    opaqueOutput: opaqueStats,
    browserSample: browserStats.length,
    browserClickToCardMs: {
      min: clickToCard.length ? round(Math.min(...clickToCard)) : 0,
      p50: round(percentile(clickToCard, 50)),
      p95: round(percentile(clickToCard, 95)),
      max: clickToCard.length ? round(Math.max(...clickToCard)) : 0,
    },
    browserSamples: browserStats,
    pageErrors,
    checks: checks.value,
    failures,
  }
  console.log(JSON.stringify(summary, null, 2))
  if (failures.length) {
    console.error(`FAILED: ${failures.length} check(s) failed`)
    process.exit(1)
  }
  console.log('OK')
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
