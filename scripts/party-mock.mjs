#!/usr/bin/env node
/**
 * Мок-сервер контракта party-report (B0.2 / C0.1).
 *
 * Запуск: npm run mock:party (PORT=4010 по умолчанию).
 * Только встроенный node:http, без тяжёлых зависимостей.
 *
 * Эндпоинты (см. apihub-platform/.../contract/party-report.openapi.yaml):
 *   GET /api/v1/party/check?inn=...|ogrn=...
 *   GET /api/v1/party/search?q=...
 *   GET /api/v1/party/{id}/export?format=json|csv|xlsx|pdf
 *   GET /api/v1/dictionaries/{name}
 *   GET/POST /api/v1/party/monitoring, DELETE /api/v1/party/monitoring/{id} (stateful mock)
 *   GET /health
 *
 * Сценарии (заголовки или query):
 *   X-Plan / plan: pro (по умолчанию) | free | limit
 *   X-Limit-Exceeded: true → 402
 *   X-Mock-Scenario / scenario: sources-unavailable → 503; search-degraded → degraded search
 *
 * Подключение web к моку (переменные уже поддержаны nuxt.config.ts):
 *   GATEWAY_BASE=http://localhost:4010 API_BASE=http://localhost:4010 npm run dev
 */
import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const FIXTURES_DIR = join(ROOT, 'fixtures', 'party-site-reorg')

const DICTIONARY_NAMES = new Set([
  'okved2', 'okopf', 'okfs', 'okpd2', 'bfo_lines', 'status_codes', 'gar', 'bik',
])

/** Секции, которые остаются доступными в free-тарифе. Остальные locked без data. */
const FREE_SECTIONS = new Set(['egrul', 'msp', 'risks'])

const manifest = JSON.parse(readFileSync(join(FIXTURES_DIR, 'manifest.json'), 'utf8'))

const fixtureCache = new Map()
function loadJson(relPath) {
  if (!fixtureCache.has(relPath)) {
    fixtureCache.set(relPath, JSON.parse(readFileSync(join(FIXTURES_DIR, relPath), 'utf8')))
  }
  return fixtureCache.get(relPath)
}

export function nowIso() {
  return new Date().toISOString()
}

function envelope(data) {
  return { success: true, data, timestamp: nowIso() }
}

function errorEnvelope(code, message, details) {
  return {
    success: false,
    error: { code, message, ...(details === undefined ? {} : { details }) },
    timestamp: nowIso(),
  }
}

/** Проверка контрольной суммы ИНН (10 — ЮЛ, 12 — ИП/ФЛ). */
export function isValidInn(inn) {
  if (!/^\d{10}$|^\d{12}$/.test(inn)) return false
  const digits = inn.split('').map(Number)
  const calc = (weights) => {
    const sum = weights.reduce((acc, w, i) => acc + w * digits[i], 0)
    return (sum % 11) % 10
  }
  if (inn.length === 10) {
    return calc([2, 4, 10, 3, 5, 9, 4, 6, 8]) === digits[9]
  }
  const c11 = calc([7, 2, 4, 10, 3, 5, 9, 4, 6, 8])
  const c12 = calc([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8])
  return c11 === digits[10] && c12 === digits[11]
}

export function isValidOgrn(ogrn) {
  if (!/^\d{13}$|^\d{15}$/.test(ogrn)) return false
  const body = ogrn.slice(0, -1)
  const control = Number(ogrn.slice(-1))
  const mod = ogrn.length === 13 ? 11 : 13
  return Number(BigInt(body) % BigInt(mod)) % 10 === control
}

/** free: PRO-секции -> locked=true, data=null, preview; платные данные не отдаются. */
export function applyFreePlan(report) {
  const copy = structuredClone(report)
  for (const [name, section] of Object.entries(copy.sections || {})) {
    if (FREE_SECTIONS.has(name)) continue
    if (section && section.data !== null && section.data !== undefined) {
      section.locked = true
      section.data = null
      section.preview = `Доступно в тарифе PRO: раздел «${name}» содержит проверяемые факты с источником и датой.`
    }
  }
  if (copy.upgrade) copy.upgrade = { plan: 'PRO', url: '/subscribe' }
  return copy
}

function findEntryByInnOrOgrn(value) {
  return manifest.entries.find((e) => e.inn === value || e.ogrn === value)
}

function parseRequestOptions(req, url) {
  const plan = String(req.headers['x-plan'] || url.searchParams.get('plan') || 'pro').toLowerCase()
  const scenario = String(req.headers['x-mock-scenario'] || url.searchParams.get('scenario') || '').toLowerCase()
  const limitExceeded = String(req.headers['x-limit-exceeded'] || '').toLowerCase() === 'true'
  return { plan, scenario, limitExceeded }
}

function sendJson(res, status, body, extraHeaders = {}) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(text)
}

function sendFile(res, status, contentType, filename, content) {
  const isBuffer = Buffer.isBuffer(content)
  const buffer = isBuffer ? content : Buffer.from(content, 'utf8')
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': buffer.length,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  })
  res.end(buffer)
}

/** Минимальный валидный одностраничный PDF (имитация экспорта). */
function buildMinimalPdf(lines) {
  const escape = (s) => String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const content = [
    'BT',
    '/F1 12 Tf',
    '50 780 Td',
    ...lines.flatMap((line, i) => (i === 0 ? [`(${escape(line)}) Tj`] : ['0 -18 Td', `(${escape(line)}) Tj`])),
    'ET',
  ].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((body, idx) => {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefOffset = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}

function reportToCsv(report) {
  const asOf = String(report.checked_at || '').slice(0, 10)
  const rows = [
    ['field', 'value', 'source', 'updated_at', 'as_of'],
    ['inn', report.inn, 'egrul', report.identity?.status?.updated_at || report.checked_at, asOf],
    ['name', report.identity?.name?.short_with_opf || '', 'egrul', report.checked_at, asOf],
    ['risk_level', report.risk_level, 'rules', report.checked_at, asOf],
    ...Object.entries(report.sections || {}).map(([name, s]) => [
      `section:${name}`,
      s.available ? (s.locked ? 'locked' : 'available') : `unavailable:${s.error || ''}`,
      s.source || '',
      s.updated_at || '',
      s.as_of || '',
    ]),
  ]
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')
  return `\uFEFF${csv}\r\n`
}

async function handleCheck(req, res, url) {
  const { plan, scenario, limitExceeded } = parseRequestOptions(req, url)
  const inn = url.searchParams.get('inn')?.trim() || ''
  const ogrn = url.searchParams.get('ogrn')?.trim() || ''
  if (!inn && !ogrn) {
    return sendJson(res, 400, errorEnvelope('MISSING_IDENTIFIER', 'Укажите ИНН или ОГРН компании'))
  }
  if (inn && !isValidInn(inn)) {
    return sendJson(res, 400, errorEnvelope('INVALID_INN', 'Некорректный ИНН: проверьте длину (10/12 цифр) и контрольную сумму', { field: 'inn', value: inn }))
  }
  if (ogrn && !isValidOgrn(ogrn)) {
    return sendJson(res, 400, errorEnvelope('INVALID_OGRN', 'Некорректный ОГРН: проверьте длину (13/15 цифр) и контрольную сумму', { field: 'ogrn', value: ogrn }))
  }
  const key = inn || ogrn
  const entry = findEntryByInnOrOgrn(key)
  if (entry && entry.expected_http === 400) {
    return sendJson(res, 400, errorEnvelope('INVALID_INN', 'ИНН не проходит проверку контрольной суммы', { field: 'inn', value: key }))
  }
  if (scenario === 'sources-unavailable') {
    return sendJson(res, 503, errorEnvelope('SOURCES_UNAVAILABLE', 'Официальные источники данных временно недоступны. Повторите запрос позже.', { sources: ['egrul', 'bfo'] }))
  }
  if (plan === 'limit' || limitExceeded) {
    return sendJson(res, 402, errorEnvelope('LIMIT_EXCEEDED', 'Превышен лимит проверок по тарифу. Оформите подписку PRO или дождитесь следующего периода.', { limit: 5, period: 'day' }))
  }
  if (!entry || entry.expected_http === 404 || !entry.fixture) {
    return sendJson(res, 404, errorEnvelope('PARTY_NOT_FOUND', 'Компания с указанным ИНН/ОГРН не найдена в официальных реестрах', { query: key }))
  }
  const fixture = loadJson(entry.fixture)
  const report = structuredClone(fixture.data)
  if (plan === 'free') {
    return sendJson(res, 200, envelope(applyFreePlan(report)))
  }
  return sendJson(res, 200, envelope(report))
}

function handleSearch(req, res, url) {
  const { scenario } = parseRequestOptions(req, url)
  const q = (url.searchParams.get('q') || '').trim()
  if (q.length < 2) {
    return sendJson(res, 400, errorEnvelope('INVALID_QUERY', 'Поисковый запрос должен содержать минимум 2 символа', { field: 'q' }))
  }
  if (scenario === 'search-degraded') {
    return sendJson(res, 200, envelope({ items: [], total: 0, degraded: true }))
  }
  const limitRaw = Number(url.searchParams.get('limit') || 10)
  const limit = Math.min(50, Math.max(1, Number.isFinite(limitRaw) ? Math.trunc(limitRaw) : 10))
  const isMspParam = url.searchParams.get('is_msp')
  const status = url.searchParams.get('status')
  const region = url.searchParams.get('region')
  const type = url.searchParams.get('type')
  const needle = q.toLowerCase()

  const matches = manifest.entries
    .filter((e) => e.expected_http === 200 && e.fixture)
    .filter((e) => {
      const hay = `${e.inn} ${e.ogrn || ''} ${e.name || ''}`.toLowerCase()
      return hay.includes(needle)
    })
    .filter((e) => (isMspParam === null ? true : String(e.is_msp) === isMspParam))
    .filter((e) => (status ? e.status === status : true))
    .filter((e) => (region ? String(e.region || '').toLowerCase().includes(region.toLowerCase()) : true))
    .filter((e) => (type ? type === 'LEGAL' : true))

  const items = matches.slice(0, limit).map((e) => ({
    inn: e.inn,
    ogrn: e.ogrn || undefined,
    name: e.name,
    type: 'LEGAL',
    status: e.status,
    region: e.region,
    okved: e.okved,
    is_msp: e.is_msp,
    source: 'egrul',
  }))
  return sendJson(res, 200, envelope({ items, total: matches.length, degraded: false }))
}

function handleExport(req, res, url, id) {
  const { plan, scenario, limitExceeded } = parseRequestOptions(req, url)
  const format = (url.searchParams.get('format') || 'pdf').toLowerCase()
  if (!['json', 'csv', 'xlsx', 'pdf'].includes(format)) {
    return sendJson(res, 400, errorEnvelope('INVALID_FORMAT', 'Поддерживаются форматы json, csv, xlsx, pdf', { field: 'format' }))
  }
  const entry = findEntryByInnOrOgrn(id)
  if (!entry || entry.expected_http !== 200 || !entry.fixture) {
    if (entry && entry.expected_http === 400) {
      return sendJson(res, 400, errorEnvelope('INVALID_INN', 'Некорректный идентификатор', { value: id }))
    }
    return sendJson(res, 404, errorEnvelope('PARTY_NOT_FOUND', 'Компания не найдена', { query: id }))
  }
  if (scenario === 'sources-unavailable') {
    return sendJson(res, 503, errorEnvelope('SOURCES_UNAVAILABLE', 'Официальные источники данных временно недоступны', { sources: ['egrul'] }))
  }
  if (plan === 'limit' || limitExceeded) {
    return sendJson(res, 402, errorEnvelope('LIMIT_EXCEEDED', 'Превышен лимит выгрузок по тарифу', { limit: 1, period: 'day' }))
  }
  if (plan === 'free') {
    return sendJson(res, 402, errorEnvelope('EXPORT_REQUIRES_PRO', 'Экспорт отчёта доступен на тарифе PRO', { plan: 'PRO' }))
  }
  const fixture = loadJson(entry.fixture)
  const report = fixture.data
  const baseName = `party-report-${report.inn}`

  if (format === 'json') {
    return sendJson(res, 200, report, { 'Content-Disposition': `attachment; filename="${baseName}.json"` })
  }
  if (format === 'csv') {
    return sendFile(res, 200, 'text/csv; charset=utf-8', `${baseName}.csv`, reportToCsv(report))
  }
  if (format === 'pdf') {
    const pdf = buildMinimalPdf([
      'Apihub mock report (imitation, not official extract)',
      `INN: ${report.inn}  OGRN: ${report.identity.ogrn || ''}`,
      `Name: ${report.identity.name.short_with_opf}`,
      `Risk level: ${report.risk_level}`,
      `Checked at: ${report.checked_at}`,
      `Sections: ${Object.keys(report.sections).length}`,
      `Disclaimer: ${report.disclaimer}`,
    ])
    return sendFile(res, 200, 'application/pdf', `${baseName}.pdf`, pdf)
  }
  // xlsx: имитация без библиотеки — текстовый stub с корректными заголовками.
  const rows = [`field\tvalue\tsource\tupdated_at\tas_of`, `inn\t${report.inn}\tegrul\t${report.checked_at}\t${String(report.checked_at || '').slice(0, 10)}`]
  for (const [name, s] of Object.entries(report.sections || {})) {
    rows.push(`${name}\t${s.available ? (s.locked ? 'locked' : 'available') : 'unavailable'}\t${s.source || ''}\t${s.updated_at || ''}\t${s.as_of || ''}`)
  }
  return sendFile(
    res,
    200,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `${baseName}.xlsx`,
    `MOCK XLSX IMITATION\n${rows.join('\n')}\n`,
  )
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 1_000_000) req.destroy()
    })
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

function hasBearerAuth(req) {
  const header = String(req.headers.authorization || '')
  return /^Bearer\s+\S+/i.test(header)
}

function handleDictionary(req, res, url, name) {
  if (!DICTIONARY_NAMES.has(name)) {
    return sendJson(res, 404, errorEnvelope('DICTIONARY_NOT_FOUND', 'Справочник не найден', { name, available: [...DICTIONARY_NAMES] }))
  }
  const file = join(FIXTURES_DIR, 'dictionaries', `${name}.json`)
  if (!existsSync(file)) {
    return sendJson(res, 404, errorEnvelope('DICTIONARY_NOT_FOUND', 'Справочник не найден', { name }))
  }
  return sendJson(res, 200, loadJson(join('dictionaries', `${name}.json`)))
}

export function createServer() {
  const monitoringSubscriptions = []
  let monitoringSeq = 0

  async function handleMonitoring(req, res, url, path) {
    const { plan } = parseRequestOptions(req, url)
    if (!hasBearerAuth(req)) {
      return sendJson(res, 401, errorEnvelope('UNAUTHORIZED', 'Требуется авторизация'))
    }
    if (plan === 'free' || plan === 'limit') {
      return sendJson(res, 403, errorEnvelope('MONITORING_REQUIRES_PRO', 'Мониторинг доступен на тарифе PRO'))
    }
    if (path === '/api/v1/party/monitoring' && req.method === 'GET') {
      const active = monitoringSubscriptions.filter((sub) => sub.active)
      return sendJson(res, 200, envelope(active))
    }
    if (path === '/api/v1/party/monitoring' && req.method === 'POST') {
      const body = await readJsonBody(req)
      if (!body || typeof body !== 'object') {
        return sendJson(res, 400, errorEnvelope('INVALID_REQUEST', 'Некорректное тело запроса'))
      }
      const inn = String(body.inn || '').trim()
      const ogrn = String(body.ogrn || '').trim()
      if ((!inn && !ogrn) || (inn && ogrn)) {
        return sendJson(res, 400, errorEnvelope('INVALID_REQUEST', 'Укажите ровно один идентификатор: ИНН или ОГРН'))
      }
      if (inn && !isValidInn(inn)) {
        return sendJson(res, 400, errorEnvelope('INVALID_INN', 'Некорректный ИНН: проверьте длину (10/12 цифр) и контрольную сумму', { field: 'inn', value: inn }))
      }
      if (ogrn && !isValidOgrn(ogrn)) {
        return sendJson(res, 400, errorEnvelope('INVALID_OGRN', 'Некорректный ОГРН: проверьте длину (13/15 цифр) и контрольную сумму', { field: 'ogrn', value: ogrn }))
      }
      let sub = monitoringSubscriptions.find((item) => (inn && item.inn === inn) || (ogrn && item.ogrn === ogrn))
      if (sub) {
        sub.active = true
      } else {
        const entry = findEntryByInnOrOgrn(inn || ogrn)
        sub = {
          id: `mock-mon-${++monitoringSeq}`,
          user_id: 'mock-user',
          inn,
          ogrn,
          name: String(body.name || entry?.name || ''),
          email: String(body.email || ''),
          created_at: nowIso(),
          active: true,
          last_checked_at: null,
          last_event_at: null,
        }
        monitoringSubscriptions.push(sub)
      }
      return sendJson(res, 200, envelope(sub))
    }
    const subMatch = path.match(/^\/api\/v1\/party\/monitoring\/([^/]+)$/)
    if (subMatch && req.method === 'DELETE') {
      const identifier = decodeURIComponent(subMatch[1])
      let unsubscribed = false
      for (const sub of monitoringSubscriptions) {
        if (sub.active && (sub.inn === identifier || sub.ogrn === identifier || sub.id === identifier)) {
          sub.active = false
          unsubscribed = true
        }
      }
      return sendJson(res, 200, envelope({ unsubscribed }))
    }
    return sendJson(res, 405, errorEnvelope('METHOD_NOT_ALLOWED', 'Метод не поддерживается для маршрута мониторинга'))
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Plan, X-Mock-Scenario, X-Limit-Exceeded, X-Gateway-Auth, X-Entitlements')

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    try {
      const path = url.pathname
      if (path === '/api/v1/party/monitoring' || path.startsWith('/api/v1/party/monitoring/')) {
        return await handleMonitoring(req, res, url, path)
      }
      if (req.method !== 'GET') {
        return sendJson(res, 405, errorEnvelope('METHOD_NOT_ALLOWED', 'Поддерживается только GET'))
      }
      if (path === '/health') return sendJson(res, 200, { status: 'ok', service: 'party-mock', fixtures: manifest.entries.length, timestamp: nowIso() })
      if (path === '/api/v1/party/check') return handleCheck(req, res, url)
      if (path === '/api/v1/party/search') return handleSearch(req, res, url)
      const exportMatch = path.match(/^\/api\/v1\/party\/([^/]+)\/export$/)
      if (exportMatch) return handleExport(req, res, url, decodeURIComponent(exportMatch[1]))
      const dictMatch = path.match(/^\/api\/v1\/dictionaries\/([^/]+)$/)
      if (dictMatch) return handleDictionary(req, res, url, decodeURIComponent(dictMatch[1]))
      return sendJson(res, 404, errorEnvelope('NOT_FOUND', 'Маршрут не найден', { path }))
    } catch (err) {
      console.error('[party-mock] error:', err)
      return sendJson(res, 500, errorEnvelope('INTERNAL_ERROR', 'Внутренняя ошибка мок-сервера'))
    }
  })
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  const port = Number(process.env.PORT || 4010)
  const host = process.env.HOST || '127.0.0.1'
  const server = createServer()
  server.listen(port, host, () => {
    console.log(`[party-mock] listening on http://${host}:${port}`)
    console.log(`[party-mock] fixtures: ${manifest.entries.length} INN entries`)
    console.log(`[party-mock] web: GATEWAY_BASE=http://${host}:${port} API_BASE=http://${host}:${port} npm run dev`)
  })
}
