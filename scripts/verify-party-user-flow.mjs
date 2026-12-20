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

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
]
const CONTROL = { inn: '1643003031', ogrn: '1001601570080', regDate: '2000-04-04', ogrnDate: '2002-09-20' }
const LIQUIDATED = '0103006188'

function assert(cond, message) {
  checks.value++
  if (!cond) failures.push(message)
}

function assertNoApiNotFound(status, text, label) {
  assert(!(status === 200 && /API не найден/i.test(text || '')),
    `${label}: HTTP 200 with "API не найден" must fail the check`)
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

async function fetchText(url, timeoutMs = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    })
    return { status: response.status, text: await response.text() }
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
  assert(json?.data?.total >= items.length,
    `selection: total ${json?.data?.total} must be >= items ${items.length}`)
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

function sortedYears(data) {
  return (data?.finance?.years || []).map(y => y?.year).filter(y => y != null).sort((a, b) => a - b)
}

function subjectSignature(data) {
  return JSON.stringify({
    name: data?.identity?.name?.short_with_opf || data?.identity?.name?.full_with_opf || '',
    ogrn: data?.identity?.ogrn || data?.ogrn || '',
    financeYears: sortedYears(data),
    taxes: data?.taxes ?? null,
    headcount: data?.headcount ?? null,
    risks: data?.risks ?? null,
    riskLevel: data?.risk_level ?? null,
  })
}

function publicField(data, key) {
  const fields = data?.sections?.egrul?.public_fields
  return Array.isArray(fields) ? fields.find(field => field.key === key)?.value : undefined
}

async function verifyCriticalScenarios() {
  const out = {}

  // A1: один субъект по ИНН и ОГРН даёт одинаковые финансы, налоги, ССЧ и риски.
  const byInn = await fetchJson(`${GATEWAY_BASE}/api/v1/party/check?inn=${CONTROL.inn}`)
  const byOgrn = await fetchJson(`${GATEWAY_BASE}/api/v1/party/check?ogrn=${CONTROL.ogrn}`)
  assert(byInn.status === 200, `A1: check by inn expected 200, got ${byInn.status}`)
  assert(byOgrn.status === 200, `A1: check by ogrn expected 200, got ${byOgrn.status}`)
  const innData = byInn.json?.data
  const ogrnData = byOgrn.json?.data
  const innSignature = subjectSignature(innData)
  const ogrnSignature = subjectSignature(ogrnData)
  assert(innSignature === ogrnSignature,
    `A1: check by INN and OGRN diverge: ${innSignature} !== ${ogrnSignature}`)
  out.A1 = {
    innFinanceYears: sortedYears(innData).length,
    ogrnFinanceYears: sortedYears(ogrnData).length,
    innRisk: innData?.risk_level,
    ogrnRisk: ogrnData?.risk_level,
  }

  // A2: дата регистрации и дата ОГРН — разные поля и значения; поиск/подбор не подменяют дату.
  const regDate = publicField(innData, 'registration_date')
  const ogrnDate = publicField(innData, 'ogrn_date')
  assert(regDate === CONTROL.regDate, `A2: registration_date expected ${CONTROL.regDate}, got ${regDate}`)
  assert(ogrnDate === CONTROL.ogrnDate, `A2: ogrn_date expected ${CONTROL.ogrnDate}, got ${ogrnDate}`)
  assert(regDate && ogrnDate && regDate !== ogrnDate, 'A2: registration_date and ogrn_date must be distinct')
  const searchResp = await fetchJson(
    `${GATEWAY_BASE}/api/v1/party/selection?q=${CONTROL.inn}&limit=10&offset=0`,
  )
  assert(searchResp.status === 200, `A2: selection by inn expected 200, got ${searchResp.status}`)
  const selected = (searchResp.json?.data?.items || []).find(item => item.inn === CONTROL.inn)
  assert(Boolean(selected), `A2: selection does not contain control ${CONTROL.inn}`)
  if (selected) {
    assert(selected.registration_date === CONTROL.regDate,
      `A2: selection registration_date expected ${CONTROL.regDate}, got ${selected.registration_date}`)
  }
  out.A2 = { regDate, ogrnDate, selectionRegDate: selected?.registration_date }

  // A3: известное прекращение и основание статуса не теряются; завершённое производство не в BANKRUPT.
  const liquidated = await fetchJson(`${GATEWAY_BASE}/api/v1/party/check?inn=${LIQUIDATED}`)
  assert(liquidated.status === 200, `A3: liquidated check expected 200, got ${liquidated.status}`)
  const liquidatedStatus = liquidated.json?.data?.status
  assert(liquidatedStatus?.active === false, 'A3: liquidated company must have active=false')
  assert(Boolean(liquidatedStatus?.code || liquidatedStatus?.reason || liquidatedStatus?.label),
    `A3: liquidated status must carry code/reason, got ${JSON.stringify(liquidatedStatus)}`)
  const bankrupt = await fetchJson(
    `${GATEWAY_BASE}/api/v1/party/selection?status=BANKRUPT&limit=50&offset=0`,
  )
  assert(bankrupt.status === 200, `A3: selection status=BANKRUPT expected 200, got ${bankrupt.status}`)
  const bankruptItems = bankrupt.json?.data?.items || []
  const wronglyBankrupt = bankruptItems.filter(item => /прекращени/i.test(String(item.status || '')))
  assert(wronglyBankrupt.length === 0,
    `A3: BANKRUPT includes ${wronglyBankrupt.length} terminated procedures, e.g. ${wronglyBankrupt[0]?.inn}`)
  out.A3 = { liquidatedStatus, bankruptCount: bankruptItems.length }

  // A7: полные коды ОКВЭД принимаются подбором; неподдерживаемые фильтры поиска не игнорируются молча.
  const okved = await fetchJson(
    `${GATEWAY_BASE}/api/v1/party/selection?okved=29.10.5&limit=5&offset=0`,
  )
  assert(okved.status === 200, `A7: selection okved=29.10.5 expected 200, got ${okved.status}`)
  if (okved.status === 200) {
    const applied = okved.json?.data?.applied_filters?.okved
    assert(String(applied || '').includes('29.10.5'),
      `A7: applied_filters must contain 29.10.5, got ${JSON.stringify(applied)}`)
  }
  const filteredSearch = await fetchJson(
    `${GATEWAY_BASE}/api/v1/party/search?q=${CONTROL.inn}&region=77&status=LIQUIDATED`,
  )
  if (filteredSearch.status === 200) {
    const items = filteredSearch.json?.data?.items || []
    const mismatched = items.find(item =>
      (item.inn === CONTROL.inn && item.region && String(item.region) !== '77')
      || /Действующ/i.test(String(item.status || '')))
    assert(!mismatched,
      `A7: search silently ignored region/status filter for ${CONTROL.inn}: ${JSON.stringify(mismatched)}`)
  } else {
    assert(filteredSearch.status === 400,
      `A7: search with region/status must return 400 or filtered 200, got ${filteredSearch.status}`)
  }
  out.A7 = { okvedStatus: okved.status, filteredSearchStatus: filteredSearch.status }

  return out
}

async function cardSnapshot(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.rp-report')
    const text = (root?.innerText || '').replace(/\s+/g, ' ').trim()
    const fixedOverlays = Array.from(document.querySelectorAll('.psp--visible, .rp-sticky-paywall--visible'))
      .filter(el => getComputedStyle(el).position === 'fixed')
      .map(el => {
        const r = el.getBoundingClientRect()
        return { cls: String(el.className), top: r.top, bottom: r.bottom, height: r.height }
      })
      .filter(r => r.top < window.innerHeight - 1 && r.bottom > 1)
    return {
      text,
      h1: (root?.querySelector('h1')?.innerText || '').replace(/\s+/g, ' ').trim(),
      title: document.title,
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      fixedOverlays,
      apiNotFound: /API не найден/i.test(document.body?.innerText || ''),
    }
  })
}

async function verifyRouteHtml(path, label) {
  const { status, text } = await fetchText(`${WEB_BASE}${path}`)
  assertNoApiNotFound(status, text, `${label} ${path}`)
  return { status, text }
}

async function runViewportFlow(browser, viewport, sample, companies, pageErrors) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(`${viewport.name}: ${error}`))
  const browserStats = []

  for (let i = 0; i < sample.length; i++) {
    const company = sample[i]
    const id = identifierOf(company)
    const query = await findQueryFor(company, false)
    assert(Boolean(query), `suggest ${viewport.name}: no query found for ${id}`)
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
    assert(urlMs <= 500, `suggest ${viewport.name} ${id}: URL change took ${round(urlMs)} ms > 500 ms`)
    await page.waitForSelector('.rp-report', { timeout: 12000 })
    const totalMs = performance.now() - started
    browserStats.push({ viewport: viewport.name, id, clickToUrlMs: round(urlMs), clickToCardMs: round(totalMs) })
    assert(totalMs <= MAX_BROWSER_CARD_MS,
      `browser card ${viewport.name} ${id}: ${round(totalMs)} ms > ${MAX_BROWSER_CARD_MS} ms`)
    const clientState = await cardSnapshot(page)
    assert(clientState.text.includes(id), `browser card ${viewport.name} ${id}: card does not contain identifier`)
    assert(!clientState.overflow, `A10 ${viewport.name}: horizontal overflow on card ${id}`)
    assert(!clientState.apiNotFound, `A12 ${viewport.name}: card ${id} shows "API не найден"`)
    assert(clientState.fixedOverlays.length === 0,
      `A10 ${viewport.name}: fixed overlay covers card ${id}: ${JSON.stringify(clientState.fixedOverlays)}`)

    // Сравнение SSR-загрузки и клиентского перехода по подписям и значениям.
    const ssrHtml = await verifyRouteHtml(`/party/${id}`, `card SSR ${viewport.name}`)
    assert(ssrHtml.status === 200, `card SSR ${viewport.name} ${id}: expected 200, got ${ssrHtml.status}`)
    const directPage = await context.newPage()
    directPage.on('pageerror', error => pageErrors.push(`${viewport.name} ssr: ${error}`))
    await directPage.goto(`${WEB_BASE}/party/${id}`, { waitUntil: 'networkidle' })
    await directPage.waitForSelector('.rp-report', { timeout: 12000 })
    const ssrState = await cardSnapshot(directPage)
    await directPage.close()
    assert(ssrState.h1 === clientState.h1,
      `SSR/client ${viewport.name} ${id}: h1 differs "${ssrState.h1}" != "${clientState.h1}"`)
    assert(ssrState.title === clientState.title,
      `SSR/client ${viewport.name} ${id}: title differs`)
    assert(ssrState.canonical === clientState.canonical,
      `SSR/client ${viewport.name} ${id}: canonical differs`)
    for (const needle of [id].filter(Boolean)) {
      assert(clientState.text.includes(String(needle).replace(/\s+/g, ' ').trim()),
        `SSR/client ${viewport.name} ${id}: card lost value "${needle}"`)
      assert(ssrState.text.includes(String(needle).replace(/\s+/g, ' ').trim()),
        `SSR/client ${viewport.name} ${id}: SSR lost value "${needle}"`)
    }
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
    assert(skeletonVisible, `skeleton ${viewport.name} ${skeletonId}: not visible after click`)
    await page.waitForSelector('.rp-report', { timeout: 12000 })
    const elapsed = performance.now() - started
    assert(elapsed >= 300, `skeleton ${skeletonId}: delayed response finished too early (${round(elapsed)} ms)`)
    await page.unroute('**/api/party-card**', delayed)
    console.log(`[flow] ${viewport.name} skeleton ok (${skeletonId}), delayed total=${round(elapsed)} ms`)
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
    console.log(`[flow] ${viewport.name} keyboard ok (${keyboardId}), total=${round(performance.now() - started)} ms`)
  }

  // A10/A12: заголовок/канонический адрес для карточки по ОГРН и отсутствие закрытых API-страниц.
  await page.goto(`${WEB_BASE}/party/${CONTROL.ogrn}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.rp-report', { timeout: 12000 })
  const ogrnCard = await cardSnapshot(page)
  assert(!ogrnCard.title.includes(`ИНН ${CONTROL.ogrn}`),
    `A10 ${viewport.name}: OGRN card title mislabels OGRN as INN: ${ogrnCard.title}`)
  assert(ogrnCard.canonical.endsWith(`/party/${CONTROL.ogrn}`),
    `A10 ${viewport.name}: canonical must point to single registration URL, got ${ogrnCard.canonical}`)
  assert(!ogrnCard.apiNotFound, `A12 ${viewport.name}: OGRN card shows "API не найден"`)

  // A2/A3: контрольная карточка показывает обе даты раздельно и известный статус прекращения.
  await page.goto(`${WEB_BASE}/party/${CONTROL.inn}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.rp-report', { timeout: 12000 })
  const controlCard = await cardSnapshot(page)
  const hasRegDate = [CONTROL.regDate, '04.04.2000'].some(v => controlCard.text.includes(v))
  const hasOgrnDate = [CONTROL.ogrnDate, '20.09.2002'].some(v => controlCard.text.includes(v))
  assert(hasRegDate && hasOgrnDate,
    `A2 ${viewport.name}: card must show registration ${CONTROL.regDate} and OGRN date ${CONTROL.ogrnDate} separately`)
  await page.goto(`${WEB_BASE}/party/${LIQUIDATED}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.rp-report', { timeout: 12000 })
  const liquidatedCard = await cardSnapshot(page)
  assert(!/Статус не указан/i.test(liquidatedCard.text),
    `A3 ${viewport.name}: liquidated card hides status as "Статус не указан"`)

  await context.close()
  return browserStats
}

async function main() {
  const companies = await loadCompanies()
  console.log(`[flow] companies=${companies.length}`)
  const apiStats = await checkAllCards(companies)
  const opaqueStats = await verifyOpaqueServerOutput(companies)
  console.log(`[flow] gateway cards: ${JSON.stringify(apiStats)}`)
  console.log(`[flow] opaque output: ${JSON.stringify(opaqueStats)}`)
  const critical = await verifyCriticalScenarios()
  console.log(`[flow] critical scenarios: ${JSON.stringify(critical)}`)

  // A12: любой HTTP 200 с "API не найден" в пользовательских страницах — провал.
  for (const path of ['/', '/companies', '/pricing', '/faq', '/legal', '/status', '/docs/find-party', '/products/find-party']) {
    await verifyRouteHtml(path, 'A12')
  }

  const browser = await chromium.launch({ headless: true })
  const pageErrors = []
  const browserStats = []
  const sample = companies.slice(0, Math.min(BROWSER_SAMPLE, companies.length))
  for (const viewport of VIEWPORTS) {
    const stats = await runViewportFlow(browser, viewport, sample, companies, pageErrors)
    browserStats.push(...stats)
  }
  assert(pageErrors.length === 0, `browser JS errors: ${pageErrors.join('; ')}`)

  await browser.close()

  const clickToCard = browserStats.map(s => s.clickToCardMs)
  const summary = {
    companies: companies.length,
    gatewayCardMs: apiStats,
    opaqueOutput: opaqueStats,
    criticalScenarios: critical,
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
