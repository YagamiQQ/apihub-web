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
  const m = name.match(/^(ООО|АО|ПАО|ЗАО|ОАО|ГУП|МУП|ФГУП|КФХ|НКО|ТСЖ)(?=$|\s)/)
  return m ? m[1] : ''
}

function okopfCodeOf(item) {
  const opf = opfOf(item)
  const map = {
    'ИП': '50102', 'КФХ': '50101', 'ООО': '12165', 'АО': '12200',
    'ЗАО': '12200', 'ОАО': '12247', 'ПАО': '12247', 'ФГУП': '65241',
    'ГУП': '65242', 'МУП': '65243', 'ТСЖ': '20716', 'НКО': '20200',
  }
  return map[opf] || ''
}

// Иерархия ОКОПФ из справочника (для фильтра по группам/листьям).
const OKOPF_ANCESTORS = (() => {
  let tree = []
  try {
    tree = JSON.parse(readFileSync(join(ROOT, 'data', 'okopf-tree.json'), 'utf8'))
  } catch {
    tree = []
  }
  const ancestors = {}
  const walk = (nodes, path) => {
    for (const node of nodes || []) {
      const values = String(node.value || '').split(',').map(v => v.trim()).filter(Boolean)
      const pathValues = [...path, ...values]
      for (const v of values) ancestors[v] = new Set(pathValues)
      walk(node.children || [], pathValues)
    }
  }
  walk(tree, [])
  return ancestors
})()

const OKVED_SECTION_RANGES = [
  ['A', 1, 3], ['B', 5, 9], ['C', 10, 33], ['D', 35, 35], ['E', 36, 39],
  ['F', 41, 43], ['G', 45, 47], ['H', 49, 53], ['I', 55, 56], ['J', 58, 63],
  ['K', 64, 66], ['L', 68, 68], ['M', 69, 75], ['N', 77, 82], ['O', 84, 84],
  ['P', 85, 85], ['Q', 86, 88], ['R', 89, 93], ['S', 94, 96], ['T', 97, 98], ['U', 99, 99],
]

function okvedSectionOf(code) {
  const raw = String(code || '').trim().toUpperCase()
  if (!raw) return null
  if (/^[A-U]$/.test(raw)) return raw
  const m = raw.match(/^(\d{2})/)
  if (!m) return null
  const num = Number(m[1])
  const found = OKVED_SECTION_RANGES.find(([, from, to]) => num >= from && num <= to)
  return found ? found[0] : null
}

function splitList(raw) {
  return String(raw || '').split(',').map(s => s.trim()).filter(Boolean)
}

function normText(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е')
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

  // Регион: список двухзначных кодов (округа фронт раскрывает в коды регионов).
  const regionList = splitList(params.get('region'))
  if (regionList.length && !regionList.includes(String(item.region))) return false

  // Статусы: multi через запятую.
  const statusList = splitList(params.get('status')).map(s => s.toLowerCase())
  if (statusList.length) {
    const raw = String(item.status || '').toLowerCase()
    const aliases = {
      active: ['active'],
      reorganizing: ['reorganizing', 'reorganization'],
      liquidating: ['liquidating'],
      bankruptcy: ['bankruptcy'],
      liquidated: ['liquidated', 'inactive'],
      inactive: ['inactive', 'liquidated'],
    }
    const ok = statusList.some(st => (aliases[st] || [st]).includes(raw))
    if (!ok) return false
  }

  // ОКВЭД: разделы A–U, коды (включая подкоды), поиск по названию/коду, scope main/any.
  const okvedCodes = splitList(params.get('okved'))
  const okvedSections = splitList(params.get('okved_sections')).map(s => s.toUpperCase())
  const okvedQ = normText(params.get('okved_q') || '')
  if (okvedCodes.length || okvedSections.length || okvedQ) {
    const strictRaw = params.get('okved_strict')
    const scope = strictRaw !== null
      ? (strictRaw === 'false' ? 'any' : 'main')
      : (params.get('okved_scope') || params.get('okved_mode') || 'main')
    const extra = Array.isArray(item.additional_okveds) ? item.additional_okveds : []
    const pool = scope === 'any' ? [item.okved, ...extra] : [item.okved]
    const codes = pool.map(c => String(c || '').trim()).filter(Boolean)
    const codeMatches = (code) => {
      const section = okvedSectionOf(code)
      if (okvedSections.includes(section)) return true
      for (const sel of okvedCodes) {
        const up = sel.toUpperCase()
        if (/^[A-U]$/.test(up)) {
          if (section === up) return true
        } else if (code === sel || code.startsWith(sel + '.') || code.startsWith(sel)) {
          return true
        }
      }
      return false
    }
    if (okvedCodes.length || okvedSections.length) {
      if (!codes.some(codeMatches)) return false
    }
    if (okvedQ) {
      const hay = normText([item.okved, item.okved_name, ...pool].filter(Boolean).join(' '))
      if (!hay.includes(okvedQ)) return false
    }
  }

  const dateFrom = params.get('date_from')
  if (dateFrom && String(item.registration_date || '') < dateFrom) return false
  const dateTo = params.get('date_to')
  if (dateTo && String(item.registration_date || '') > dateTo) return false

  // МСП: categories=MICRO,SMALL,...,NONE / is_msp / старые category/msp.
  const categories = splitList(params.get('categories')).map(c => c.toLowerCase())
  const categoryLegacy = (params.get('category') || params.get('msp_category') || '').trim().toLowerCase()
  const isMspRaw = params.get('is_msp') ?? params.get('msp')
  if (categories.length) {
    const itemCat = String(item.category || '').toLowerCase()
    const match = categories.some(cat => cat === 'none'
      ? item.is_msp === false
      : (item.is_msp === true && itemCat === cat))
    if (!match) return false
  } else if (categoryLegacy) {
    if (String(item.category || '').toLowerCase() !== categoryLegacy) return false
  } else if (isMspRaw !== null && isMspRaw !== '') {
    const want = ['true', 'yes', '1', 'да'].includes(String(isMspRaw).toLowerCase())
    if (item.is_msp !== want) return false
  }

  // Правовая форма: okopf (группы/коды ОКОПФ) и/или opf (короткие ООО/АО/…).
  const okopfSelected = splitList(params.get('okopf'))
  const opfSelected = splitList(params.get('opf')).map(s => s.toUpperCase())
  if (okopfSelected.length || opfSelected.length) {
    let ok = false
    if (okopfSelected.length) {
      const itemCode = okopfCodeOf(item)
      const anc = OKOPF_ANCESTORS[itemCode] || new Set()
      ok = okopfSelected.some(sel => {
        const parts = String(sel).split(',').map(v => v.trim()).filter(Boolean)
        return parts.includes(itemCode) || parts.some(p => anc.has(p))
      })
    }
    if (!ok && opfSelected.length) {
      ok = opfSelected.includes(opfOf(item).toUpperCase())
    }
    if (!ok) return false
  }

  // Контакты: has_phone/has_email/has_website (и старый contact).
  if (params.get('has_phone') === 'true' && !item.phone) return false
  if (params.get('has_email') === 'true' && !item.email) return false
  if (params.get('has_website') === 'true' && !item.site) return false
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
  if (params.get('has_bfo') === 'true' && !item.revenue_year) return false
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
  const pageItems = sorted.slice(offset, offset + limit)
  const total = scenario === 'empty' ? 0 : sorted.length
  return {
    status: 200,
    body: {
      success: true,
      data: {
        available: true,
        total,
        total_all: counts.all,
        counts,
        limit,
        offset,
        page: Math.floor(offset / limit) + 1,
        total_pages: total > 0 ? Math.ceil(total / limit) : 0,
        counts_mode: 'exact',
        counts_capped: false,
        items: pageItems,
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
