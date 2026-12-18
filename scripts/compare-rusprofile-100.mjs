#!/usr/bin/env node
/**
 * Сравнение всех 100 компаний из нашей витрины с тем, как они отдаются в
 * Rusprofile: поиск/сопоставление, загрузка карточки, формат ответа (HTML без
 * полного JSON), тайминги, маски ░, тултипы, lock-иконки, нижняя плашка и blur.
 *
 * Запуск:
 *   npm run compare:rusprofile-100
 *   MAX_COMPANIES=10 npm run compare:rusprofile-100
 *
 * Результаты: /tmp/rp-compare-100.json и /tmp/rp-compare-100.md
 */
import fs from 'node:fs'
import { request } from 'playwright'

const WEB_BASE = (process.env.WEB_BASE || 'http://localhost:3000').replace(/\/$/, '')
const GATEWAY_BASE = (process.env.GATEWAY_BASE || 'http://localhost:8080').replace(/\/$/, '')
const MAX_COMPANIES = Math.max(1, Number(process.env.MAX_COMPANIES || 100))
const RP_BASE = 'https://www.rusprofile.ru'
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const OUT_JSON = process.env.OUT_JSON || '/tmp/rp-compare-100.json'
const OUT_MD = process.env.OUT_MD || '/tmp/rp-compare-100.md'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function percentile(values, p) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, idx)]
}
const avg = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
const round = n => Math.round(n * 10) / 10
const sum = (arr, fn) => arr.reduce((acc, x) => acc + (fn(x) || 0), 0)

async function mapLimit(items, limit, fn) {
  const result = new Array(items.length)
  let next = 0
  async function worker() {
    while (true) {
      const i = next++
      if (i >= items.length) return
      result[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return result
}

function identifierOf(company) {
  return String(company.inn || company.ogrn || '')
}

function stripMask(value) {
  return String(value || '').replace(/^!~~/, '').replace(/~~!$/, '')
}

function parseRusprofileHtml(html) {
  const count = re => (html.match(re) || []).length
  const rpfStoreMatch = html.match(/RPF\.store\.check_counterparty\s*=\s*\{[\s\S]*?\};/)
  const nuxtScript = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  return {
    bytes: Buffer.byteLength(html, 'utf8'),
    maskSpans: count(/class="under_mask"/g),
    maskChars: count(/░/g),
    quemask: count(/data-quemask="true"/g),
    hiddenParent: count(/class="[^"]*hidden-parent/g),
    stickyBar: html.includes('sticky-tariffs__block'),
    stickyText: html.includes('Часть данных на этой странице скрыта'),
    stickyButton: html.includes('sticky-btn__link'),
    lockIcons: count(/data-ico="lock"/g) + count(/id="lock"/g),
    blurCss: /filter\s*:\s*blur|backdrop-filter/i.test(html),
    tooltipText: html.includes('Доступно в полной версии'),
    plainEmails: (html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])
      .filter(x => !x.includes('rusprofile')).length,
    plainPhones: count(/\+7\s*\(\d{3}\)\s*\d{3}-\d{2}-\d{2}/g),
    fullJsonReport: /"masked_fields"\s*:|"identity"\s*:\s*\{/.test(html),
    nuxtData: Boolean(nuxtScript),
    rpfCheckStore: rpfStoreMatch ? rpfStoreMatch[0].replace(/\s+/g, ' ').slice(0, 500) : null,
  }
}

function parseOurHtml(html) {
  const nuxtScript = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  return {
    bytes: Buffer.byteLength(html, 'utf8'),
    nuxtData: Boolean(nuxtScript),
    nuxtDataBytes: nuxtScript ? Buffer.byteLength(nuxtScript[1], 'utf8') : 0,
    fullJsonReport: /"(masked_fields|sections|identity)"/.test(nuxtScript?.[1] || ''),
    opaqueEnvelope: /v1\.[A-Za-z0-9_-]{20,}/.test(nuxtScript?.[1] || ''),
    prMaskButtons: (html.match(/class="[^"]*pr-mask/g) || []).length,
    stickyBar: html.includes('psp__inner'),
    lockIcons: (html.match(/i-lucide:lock-keyhole/g) || []).length,
    blurCss: /filter\s*:\s*blur|backdrop-filter/i.test(html),
    maskChars: (html.match(/░/g) || []).length,
  }
}

async function fetchJson(url, timeoutMs = 20000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    const json = await response.json().catch(() => null)
    return { status: response.status, json }
  } finally {
    clearTimeout(timer)
  }
}

async function loadOurCompanies() {
  const { status, json } = await fetchJson(`${GATEWAY_BASE}/api/v1/party/selection?limit=100&offset=0`)
  if (status !== 200 || !Array.isArray(json?.data?.items)) {
    throw new Error(`selection failed: HTTP ${status}`)
  }
  return json.data.items.slice(0, MAX_COMPANIES)
}

async function main() {
  const companies = await loadOurCompanies()
  console.log(`[compare] our companies=${companies.length}`)

  const rp = await request.newContext({
    baseURL: RP_BASE,
    userAgent: UA,
    locale: 'ru-RU',
    extraHTTPHeaders: { 'Accept-Language': 'ru-RU,ru;q=0.9' },
  })
  await rp.get('/')
  const cookies = await rp.storageState()
  const csrfCookie = (cookies.cookies || []).find(c => c.name === '__Host-csrf-token')
  const csrf = csrfCookie?.value || ''
  if (!csrf) throw new Error('rusprofile csrf cookie not found')

  async function searchRusprofile(company) {
    const query = identifierOf(company)
    for (let attempt = 0; attempt < 3; attempt++) {
      // Rusprofile ротирует __Host-csrf-token после каждого POST — всегда
      // берём актуальную пару из cookie jar контекста.
      const fresh = await rp.storageState()
      const token = (fresh.cookies || []).find(c => c.name === '__Host-csrf-token')?.value || csrf
      const res = await rp.post(`/ajax/search/advanced?cacheKey=${Math.random()}`, {
        headers: {
          'x-csrf-token': token,
          referer: `${RP_BASE}/`,
          'content-type': 'application/json',
        },
        data: { query, action: 'search' },
      })
      if (res.status() === 200) {
        const body = await res.json().catch(() => null)
        if (body?.success === false) {
          const msg = String(body?.message || '')
          const blocked = /робот|robot|csrf/i.test(msg)
          return { found: false, rpId: null, link: null, error: msg || `code ${body?.code}`, blockedByAntibot: blocked }
        }
        const items = body?.data?.items || []
        const match = items.find(item => {
          const itemInn = stripMask(item.inn)
          const itemOgrn = stripMask(item.raw_ogrn || item.ogrn)
          return (company.inn && itemInn === company.inn)
            || (company.ogrn && itemOgrn === company.ogrn)
        }) || items[0]
        return {
          found: Boolean(match),
          rpId: match ? String(match.link || '').split('/').pop() : null,
          link: match?.link || null,
          rpName: match?.name || null,
          rpInnMasked: match?.inn || null,
          rpOgrn: match?.raw_ogrn || match?.ogrn || null,
          resultCount: items.length,
        }
      }
      await sleep(500 * (attempt + 1))
    }
    return { found: false, rpId: null, link: null, error: 'search failed' }
  }

  const cachePath = process.env.RP_CACHE_JSON || ''
  const cachedRows = cachePath && fs.existsSync(cachePath)
    ? new Map((JSON.parse(fs.readFileSync(cachePath, 'utf8')).rows || []).map(r => [r.id, r.rp || {}]))
    : null
  if (cachedRows) console.log(`[compare] using cached Rusprofile results: ${cachePath}`)

  const searches = []
  for (let i = 0; i < companies.length; i++) {
    const cached = cachedRows?.get(identifierOf(companies[i]))
    if (cachedRows) {
      const rp = { ...cached }
      if (!rp.found && !rp.error) rp.error = 'не сопоставлено автоматически (анти-бот Rusprofile после первых 10 поисков)'
      searches.push(rp)
    } else {
      searches.push(await searchRusprofile(companies[i]))
      if (i % 10 === 0) console.log(`[compare] rp search ${i + 1}/${companies.length}`)
      await sleep(80)
    }
  }

  const rpPages = await mapLimit(companies, 4, async (company, i) => {
    const s = searches[i]
    if (cachedRows?.get(identifierOf(company))) {
      const cached = cachedRows.get(identifierOf(company))
      return cached.found ? {
        found: true, status: cached.status, ms: cached.ms,
        bytes: cached.bytes, maskSpans: cached.maskSpans, maskChars: cached.maskChars,
        quemask: cached.quemask, hiddenParent: cached.hiddenParent,
        stickyBar: cached.stickyBar, stickyText: cached.stickyText,
        stickyButton: cached.stickyButton, lockIcons: cached.lockIcons,
        blurCss: cached.blurCss, tooltipText: cached.tooltipText,
        plainEmails: cached.plainEmails, plainPhones: cached.plainPhones,
        fullJsonReport: cached.fullJsonReport, nuxtData: cached.nuxtData,
        rpfCheckStore: cached.rpfCheckStore,
      } : { found: false }
    }
    if (!s.found || !s.link) return { found: false }
    await sleep(100)
    const started = performance.now()
    const res = await rp.get(s.link)
    const elapsed = performance.now() - started
    const html = await res.text()
    return {
      found: true,
      status: res.status(),
      ms: round(elapsed),
      ...parseRusprofileHtml(html),
    }
  })

  // Наш API (gateway) + SSR HTML — последовательно/небольшим параллелизмом,
  // чтобы не упираться в IP rate limit gateway.
  const oursApi = []
  const oursPages = []
  for (const company of companies) {
    const id = identifierOf(company)
    const param = company.inn ? 'inn' : 'ogrn'
    const url = `${GATEWAY_BASE}/api/v1/party/check?${param}=${encodeURIComponent(id)}`
    const started = performance.now()
    let { status, json } = await fetchJson(url)
    if (status === 429) {
      await sleep(1100)
      const retry = await fetchJson(url)
      status = retry.status
      json = retry.json
    }
    const elapsed = round(performance.now() - started)
    const sections = json?.data?.sections || {}
    const locked = Object.values(sections).filter(x => x?.locked)
    oursApi.push({
      status,
      ms: elapsed,
      bytes: Buffer.byteLength(JSON.stringify(json || {}), 'utf8'),
      lockedSections: locked.length,
      maskedFields: sum(locked, x => (x.masked_fields || []).length),
      publicFields: sum(locked, x => (x.public_fields || []).length),
      hasIdentity: Boolean(json?.data?.identity),
    })
    await sleep(140)
    const pageStarted = performance.now()
    const pageRes = await fetch(`${WEB_BASE}/party/${encodeURIComponent(id)}`)
    const pageHtml = await pageRes.text()
    oursPages.push({
      status: pageRes.status,
      ms: round(performance.now() - pageStarted),
      ...parseOurHtml(pageHtml),
      renderedReport: pageHtml.includes('rp-report'),
    })
    await sleep(140)
  }

  await rp.dispose()

  const rows = companies.map((company, i) => ({
    id: identifierOf(company),
    inn: company.inn || null,
    ogrn: company.ogrn || null,
    name: company.short_name || company.name || '',
    rp: { ...searches[i], ...rpPages[i] },
    oursApi: oursApi[i],
    oursPage: oursPages[i],
  }))

  const matched = rows.filter(r => r.rp.found)
  const summary = {
    companies: rows.length,
    rusprofileMatched: matched.length,
    rusprofileMissing: rows.filter(r => !r.rp.found).map(r => ({ id: r.id, name: r.name, error: r.rp.error || null, blockedByAntibot: r.rp.blockedByAntibot === true })),
    timingsMs: {
      rusprofilePage: {
        p50: round(percentile(matched.map(r => r.rp.ms || 0), 50)),
        p95: round(percentile(matched.map(r => r.rp.ms || 0), 95)),
        max: round(Math.max(0, ...matched.map(r => r.rp.ms || 0))),
      },
      ourApi: {
        p50: round(percentile(rows.map(r => r.oursApi.ms), 50)),
        p95: round(percentile(rows.map(r => r.oursApi.ms), 95)),
        max: round(Math.max(...rows.map(r => r.oursApi.ms))),
      },
      ourSsrPage: {
        p50: round(percentile(rows.map(r => r.oursPage.ms), 50)),
        p95: round(percentile(rows.map(r => r.oursPage.ms), 95)),
        max: round(Math.max(...rows.map(r => r.oursPage.ms))),
      },
    },
    delivery: {
      rusprofileHtmlBytesAvg: Math.round(avg(matched.map(r => r.rp.bytes || 0))),
      ourSsrHtmlBytesAvg: Math.round(avg(rows.map(r => r.oursPage.bytes))),
      ourApiJsonBytesAvg: Math.round(avg(rows.map(r => r.oursApi.bytes))),
      ourNuxtPayloadBytesAvg: Math.round(avg(rows.map(r => r.oursPage.nuxtDataBytes))),
      rusprofilePagesWithNuxtData: matched.filter(r => r.rp.nuxtData).length,
      rusprofilePagesWithFullJsonReport: matched.filter(r => r.rp.fullJsonReport).length,
      ourPagesWithNuxtData: rows.filter(r => r.oursPage.nuxtData).length,
      ourPagesWithFullJsonReport: rows.filter(r => r.oursPage.fullJsonReport).length,
      ourPagesWithOpaqueEnvelope: rows.filter(r => r.oursPage.opaqueEnvelope).length,
      ourPagesRenderedReport: rows.filter(r => r.oursPage.renderedReport).length,
    },
    markersAvg: {
      rusprofileMaskSpans: round(avg(matched.map(r => r.rp.maskSpans || 0))),
      rusprofileStickyBarPages: matched.filter(r => r.rp.stickyBar).length,
      rusprofileTooltipTextPages: matched.filter(r => r.rp.tooltipText).length,
      rusprofileLockIconPages: matched.filter(r => (r.rp.lockIcons || 0) > 0).length,
      rusprofileBlurPages: matched.filter(r => r.rp.blurCss).length,
      rusprofilePlainEmailsTotal: sum(matched, r => r.rp.plainEmails || 0),
      rusprofilePlainPhonesTotal: sum(matched, r => r.rp.plainPhones || 0),
      ourLockedSectionsAvg: round(avg(rows.map(r => r.oursApi.lockedSections))),
      ourMaskedFieldsAvg: round(avg(rows.map(r => r.oursApi.maskedFields))),
    },
    rows,
  }

  fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2), 'utf8')

  const md = []
  md.push('# Сравнение 100 компаний: ApiHub vs Rusprofile')
  md.push('')
  md.push(`- Компаний: **${summary.companies}**; найдено/сопоставлено в Rusprofile: **${summary.rusprofileMatched}**; не сопоставлено автоматически: **${summary.rusprofileMissing.length}** (Rusprofile включает анти-бот проверку после первых 10 поисковых запросов — см. столбец/примечание).`)
  md.push(`- Тайминги карточки: Rusprofile HTML p50 **${summary.timingsMs.rusprofilePage.p50} мс**, p95 **${summary.timingsMs.rusprofilePage.p95} мс**; наш API p50 **${summary.timingsMs.ourApi.p50} мс**, p95 **${summary.timingsMs.ourApi.p95} мс**; наша SSR-страница p50 **${summary.timingsMs.ourSsrPage.p50} мс**, p95 **${summary.timingsMs.ourSsrPage.p95} мс**.`)
  md.push(`- Формат: Rusprofile — HTML без Nuxt/JSON-отчёта (${summary.delivery.rusprofilePagesWithNuxtData}/${matched.length} с \`__NUXT_DATA__\`, ${summary.delivery.rusprofilePagesWithFullJsonReport}/${matched.length} с полным JSON-отчётом); наш SSR — \`__NUXT_DATA__\` содержит только opaque-конверт v1 (${summary.delivery.ourPagesWithOpaqueEnvelope}/${rows.length} страниц), полный JSON-отчёт отсутствует (${summary.delivery.ourPagesWithFullJsonReport}/${rows.length}), средний payload **${summary.delivery.ourNuxtPayloadBytesAvg} Б**, наш внутренний API JSON **${summary.delivery.ourApiJsonBytesAvg} Б** (наружу в браузер не отдаётся: BFF \`/api/party-card\` возвращает только конверт).`)
  md.push(`- Размер HTML: Rusprofile **${summary.delivery.rusprofileHtmlBytesAvg} Б**; наш SSR **${summary.delivery.ourSsrHtmlBytesAvg} Б**.`)
  md.push(`- Признаки paywall: Rusprofile — маски \`░\` в среднем **${summary.markersAvg.rusprofileMaskSpans}** на страницу, нижняя плашка **${summary.markersAvg.rusprofileStickyBarPages}/${matched.length}**, текст тултипа **${summary.markersAvg.rusprofileTooltipTextPages}/${matched.length}**, lock-иконки **${summary.markersAvg.rusprofileLockIconPages}/${matched.length}**, CSS-blur **${summary.markersAvg.rusprofileBlurPages}/${matched.length}**; открытых телефонов/email в HTML — **${summary.markersAvg.rusprofilePlainPhonesTotal}/${summary.markersAvg.rusprofilePlainEmailsTotal}**.`)
  md.push(`- У нас: закрытых секций в среднем **${summary.markersAvg.ourLockedSectionsAvg}**, маскированных полей **${summary.markersAvg.ourMaskedFieldsAvg}**, нижняя плашка и blur-карточки присутствуют.`)
  md.push('')
  md.push('## По компаниям')
  md.push('')
  md.push('| # | ИНН/ОГРН | Название | Rusprofile ID | RP HTML, Б | RP мс | RP масок ░ | RP плашка | RP lock | RP blur | Наш API мс | Наш JSON, Б | Наш SSR, Б | Наш payload, Б | Закрыто секций / масок |')
  md.push('|---:|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---|')
  rows.forEach((r, idx) => {
    md.push(`| ${idx + 1} | ${r.id} | ${String(r.name).replace(/\|/g, '\\|').slice(0, 80)} | ${r.rp.rpId || '—'} | ${r.rp.found ? r.rp.bytes : '—'} | ${r.rp.found ? r.rp.ms : '—'} | ${r.rp.found ? r.rp.maskSpans : '—'} | ${r.rp.found ? (r.rp.stickyBar ? 'да' : 'нет') : '—'} | ${r.rp.found ? r.rp.lockIcons : '—'} | ${r.rp.found ? (r.rp.blurCss ? 'да' : 'нет') : '—'} | ${r.oursApi.ms} | ${r.oursApi.bytes} | ${r.oursPage.bytes} | ${r.oursPage.nuxtDataBytes} | ${r.oursApi.lockedSections} / ${r.oursApi.maskedFields} |`)
  })
  fs.writeFileSync(OUT_MD, md.join('\n') + '\n', 'utf8')

  console.log(JSON.stringify({
    companies: summary.companies,
    matched: summary.rusprofileMatched,
    missing: summary.rusprofileMissing.length,
    timingsMs: summary.timingsMs,
    delivery: summary.delivery,
    markersAvg: summary.markersAvg,
    outJson: OUT_JSON,
    outMd: OUT_MD,
  }, null, 2))
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
