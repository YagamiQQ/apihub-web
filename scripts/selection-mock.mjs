#!/usr/bin/env node
/**
 * Локальный мок API подбора компаний: GET /api/v1/party/selection.
 * Использует fixtures/party-selection.json, поддерживает фильтры, сортировки,
 * счётчики по типам, limit/offset и сценарии ошибок.
 *
 * Запуск: npm run mock:selection (PORT=4011).
 * Web: GATEWAY_BASE=http://127.0.0.1:4011 API_BASE=http://127.0.0.1:4011 npm run dev
 */
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const fixture = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'party-selection.json'), 'utf8'))
const ITEMS = fixture.items

function num(value) {
  if (value === undefined || value === null || value === '') return null
  const n = Number(String(value).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function innType(item) {
  if (String(item.type || '').toLowerCase() === 'ip') return 'ip'
  if (String(item.inn || '').length === 12) return 'ip'
  return 'legal'
}

function opfOf(item) {
  if (innType(item) === 'ip') return 'ИП'
  const name = String(item.name || '').trim()
  const m = name.match(/^(ООО|АО|ПАО|ЗАО|ОАО|ГУП|МУП|КФХ|НКО|ТСЖ)\b/)
  return m ? m[1] : ''
}

function matchesFilters(item, params, skipType = false) {
  const q = (params.get('q') || '').trim().toLowerCase()
  if (q) {
    const hay = [item.name, item.inn, item.ogrn, item.address, item.okved, item.okved_name, item.region_name, item.manager]
      .filter(Boolean).join(' ').toLowerCase()
    if (!hay.includes(q)) return false
  }
  if (!skipType) {
    const type = (params.get('type') || '').toLowerCase()
    if (type === 'legal' && innType(item) !== 'legal') return false
    if (type === 'individual' && innType(item) !== 'ip') return false
    if (type === 'ip' && innType(item) !== 'ip') return false
  }
  const region = params.get('region')
  if (region && String(item.region) !== String(region)) return false
  const okved = (params.get('okved') || '').trim()
  if (okved) {
    const mode = params.get('okved_mode') || 'main'
    const extra = Array.isArray(item.additional_okveds) ? item.additional_okveds : []
    const pool = mode === 'any' ? [item.okved, ...extra] : [item.okved]
    if (!pool.some(code => String(code || '').startsWith(okved))) return false
  }
  const status = (params.get('status') || '').toLowerCase()
  if (status) {
    const s = String(item.status || '').toLowerCase()
    if (status === 'active' && s !== 'active') return false
    if (status === 'inactive' && !['inactive', 'liquidated'].includes(s)) return false
    if (status === 'liquidating' && s !== 'liquidating') return false
  }
  const opf = params.get('opf')
  if (opf && opfOf(item) !== opf) return false
  const dateFrom = params.get('date_from')
  if (dateFrom && String(item.registration_date || '') < dateFrom) return false
  const dateTo = params.get('date_to')
  if (dateTo && String(item.registration_date || '') > dateTo) return false
  const msp = params.get('msp')
  if (msp === 'yes' && item.is_msp !== true) return false
  if (msp === 'no' && item.is_msp !== false) return false
  const cat = params.get('msp_category')
  if (cat && String(item.category || '') !== cat) return false
  const contact = params.get('contact')
  if (contact === 'phone' && !item.phone) return false
  if (contact === 'email' && !item.email) return false
  if (contact === 'site' && !item.site) return false
  if (contact === 'any' && !item.phone && !item.email && !item.site) return false
  const numeric = [
    ['revenue_from', 'revenue', 'min'], ['revenue_to', 'revenue', 'max'],
    ['profit_from', 'profit', 'min'], ['profit_to', 'profit', 'max'],
    ['tax_from', 'tax', 'min'], ['tax_to', 'tax', 'max'],
    ['employees_from', 'employees', 'min'], ['employees_to', 'employees', 'max'],
    ['debt_from', 'debt', 'min'], ['debt_to', 'debt', 'max'],
  ]
  for (const [param, field, kind] of numeric) {
    const raw = params.get(param)
    if (raw === null || raw === '') continue
    const bound = num(raw)
    if (bound === null) continue
    const value = item[field] === null || item[field] === undefined ? 0 : Number(item[field])
    if (kind === 'min' && value < bound) return false
    if (kind === 'max' && value > bound) return false
  }
  const revenueYear = params.get('revenue_year')
  if (revenueYear && String(item.revenue_year || '') !== revenueYear) return false
  const taxYear = params.get('tax_year')
  if (taxYear && String(item.tax_year || '') !== taxYear) return false
  return true
}

function sortItems(items, params) {
  const sort = params.get('sort') || 'revenue'
  const order = (params.get('order') || (sort === 'name' ? 'asc' : 'desc')).toLowerCase() === 'asc' ? 1 : -1
  const field = { revenue: 'revenue', profit: 'profit', tax: 'tax', taxes: 'tax', employees: 'employees', registration_date: 'registration_date', name: 'name' }[sort] || 'revenue'
  const copy = [...items]
  copy.sort((a, b) => {
    const av = a[field]
    const bv = b[field]
    if (field === 'name' || field === 'registration_date') {
      return String(av || '').localeCompare(String(bv || ''), 'ru') * order
    }
    const an = av === null || av === undefined ? -Infinity : Number(av)
    const bn = bv === null || bv === undefined ? -Infinity : Number(bv)
    if (an === bn) return String(a.name || '').localeCompare(String(b.name || ''), 'ru')
    return (an - bn) * order
  })
  return copy
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

export function handleSelection(url) {
  const params = url.searchParams
  const scenario = (params.get('scenario') || '').toLowerCase()
  if (scenario === 'error') {
    return { status: 503, body: { success: false, error: { code: 'UNAVAILABLE', message: 'Сервис подбора временно недоступен' } } }
  }
  const base = ITEMS.filter(item => matchesFilters(item, params, true))
  const counts = {
    all: base.length,
    legal: base.filter(i => innType(i) === 'legal').length,
    individual: base.filter(i => innType(i) === 'individual' || innType(i) === 'ip').length,
    ip: base.filter(i => innType(i) === 'ip').length,
  }
  // В контракте individual — физлица + ИП; отдельный счётчик ip опционален.
  const filtered = base.filter(item => matchesFilters(item, params, false))
  const sorted = scenario === 'empty' ? [] : sortItems(filtered, params)
  const limit = Math.min(Math.max(Number(params.get('limit') || 20), 1), 100)
  const offset = Math.max(Number(params.get('offset') || 0), 0)
  const page = sorted.slice(offset, offset + limit)
  return {
    status: 200,
    body: {
      success: true,
      data: {
        available: true,
        total: scenario === 'empty' ? 0 : sorted.length,
        total_all: counts.all,
        counts,
        limit,
        offset,
        items: page,
        unavailable_filters: fixture.unavailable_filters,
      },
    },
  }
}

export function createSelectionServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/health') return sendJson(res, 200, { status: 'ok', service: 'selection-mock', items: ITEMS.length })
    if (url.pathname === '/api/v1/party/selection' || url.pathname === '/api/party/selection') {
      if (req.method !== 'GET') return sendJson(res, 405, { success: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Только GET' } })
      const { status, body } = handleSelection(url)
      return sendJson(res, status, body)
    }
    return sendJson(res, 404, { success: false, error: { code: 'NOT_FOUND', message: 'Маршрут не найден' } })
  })
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  const port = Number(process.env.PORT || 4011)
  const host = process.env.HOST || '127.0.0.1'
  createSelectionServer().listen(port, host, () => {
    console.log(`[selection-mock] listening on http://${host}:${port} (${ITEMS.length} items)`)
  })
}
