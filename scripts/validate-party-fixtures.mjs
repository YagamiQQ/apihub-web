#!/usr/bin/env node
/**
 * Валидатор фикстур и мок-сервера party-site-reorg против канонического контракта
 * (apihub-platform/openspec/changes/party-site-reorg/contract/party-report.openapi.yaml).
 *
 * Запуск: npm run validate:party-fixtures
 * Использует только встроенный node + уже установленный zod.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { createServer, applyFreePlan } from './party-mock.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURES_DIR = resolve(__dirname, '..', 'fixtures', 'party-site-reorg')

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
const isoDateTime = z.string().min(10).refine((s) => !Number.isNaN(Date.parse(s)), 'expected ISO date-time')

const apiError = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
})

const errorResponse = z.object({
  success: z.literal(false),
  error: apiError,
  timestamp: isoDateTime,
})

const sourceRef = z.object({
  source: z.string().min(1),
  available: z.boolean(),
  updated_at: z.string().nullable().optional(),
  as_of: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
})

const section = z.object({
  available: z.boolean(),
  locked: z.boolean(),
  source: z.string().min(1),
  updated_at: z.string().nullable().optional(),
  as_of: z.string().nullable().optional(),
  preview: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  data: z.unknown().refine((v) => v !== undefined, 'data is required (may be null)'),
})

const risk = z.object({
  code: z.string().min(1),
  severity: z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH']),
  message: z.string().min(1),
  source: z.string().min(1),
  evidence: z.unknown().optional(),
})

const partyCheck = z.object({
  inn: z.string().min(1),
  // NB: список полей соответствует components.schemas.PartyCheck OpenAPI
  // (meta в контрактной схеме отсутствует и в ответах не используется).
  ogrn: z.string().optional(),
  checked_at: isoDateTime,
  rules_version: z.string().min(1),
  identity: z.object({
    type: z.enum(['LEGAL', 'INDIVIDUAL']),
    name: z.object({
      short_with_opf: z.string().nullable().optional(),
      full_with_opf: z.string().nullable().optional(),
    }),
    inn: z.string().optional(),
    ogrn: z.string().optional(),
    kpp: z.string().nullable().optional(),
    opf: z.string().nullable().optional(),
    okved: z.string().nullable().optional(),
    okved_name: z.string().nullable().optional(),
    region: z.string().nullable().optional(),
    address: z.string().nullable().optional(),
    is_msp: z.boolean(),
    msp_category: z.string().nullable().optional(),
  }),
  status: z.object({
    code: z.string().min(1),
    label: z.string().min(1),
    active: z.boolean(),
    source: z.string().min(1),
    updated_at: isoDateTime,
  }),
  risk_level: z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']),
  scoring: z.object({
    score: z.number().int().nullable().optional(),
    grade: z.string().optional(),
    rules_version: z.string().optional(),
    factors: z.array(z.object({}).passthrough()).optional(),
  }).optional(),
  risks: z.array(risk),
  sources: z.array(sourceRef),
  sections: z.record(z.string(), section),
  completeness: z.object({}).passthrough().optional(),
  disclaimer: z.string().min(1),
  upgrade: z.object({
    plan: z.string().optional(),
    url: z.string().optional(),
  }).optional(),
})

const partyCheckResponse = z.object({
  success: z.literal(true),
  data: partyCheck,
  timestamp: isoDateTime,
})

const searchResponse = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(z.object({
      inn: z.string().min(1),
      ogrn: z.string().optional(),
      name: z.string().min(1),
      type: z.enum(['LEGAL', 'INDIVIDUAL']),
      status: z.string().nullable().optional(),
      region: z.string().nullable().optional(),
      okved: z.string().nullable().optional(),
      is_msp: z.boolean(),
      source: z.string().optional(),
    })),
    total: z.number().int().nonnegative(),
    degraded: z.boolean().optional(),
  }),
  timestamp: isoDateTime,
})

const dictionary = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  updated_at: isoDateTime,
  items: z.array(z.object({ code: z.string().min(1), label: z.string().min(1) })),
})

const failures = []
let checks = 0

function check(name, fn) {
  checks++
  try {
    fn()
  } catch (err) {
    failures.push(`${name}: ${err?.message || err}`)
  }
}

function parse(schema, value, label) {
  const result = schema.safeParse(value)
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')
    throw new Error(`schema mismatch [${label}]: ${issues}`)
  }
  return result.data
}

const loadJson = (rel) => JSON.parse(readFileSync(join(FIXTURES_DIR, rel), 'utf8'))

// 1. Manifest: 10 ИНН и покрытие сценариев
const manifest = loadJson('manifest.json')
check('manifest: 10 entries', () => {
  if (!Array.isArray(manifest.entries) || manifest.entries.length !== 10) {
    throw new Error(`expected 10 entries, got ${manifest.entries?.length}`)
  }
  const inns = new Set(manifest.entries.map((e) => e.inn))
  if (inns.size !== 10) throw new Error('INN must be unique')
})
check('manifest: scenarios covered', () => {
  const kinds = new Set(manifest.entries.map((e) => e.kind))
  for (const required of ['clean', 'not_found', 'invalid_inn', 'source_unavailable', 'no_bfo']) {
    if (!kinds.has(required)) throw new Error(`missing kind: ${required}`)
  }
  for (const plan of ['free', 'pro', 'limit']) {
    if (!manifest.plan_scenarios?.[plan]) throw new Error(`missing plan scenario: ${plan}`)
  }
})

// 2. Все 200-фикстуры
for (const entry of manifest.entries.filter((e) => e.expected_http === 200)) {
  const fixture = loadJson(entry.fixture)
  check(`fixture ${entry.inn}`, () => {
    parse(partyCheckResponse, fixture, `${entry.inn} check`)
    if (fixture.data.inn !== entry.inn) throw new Error(`inn mismatch: ${fixture.data.inn} !== ${entry.inn}`)
    if (fixture.data.identity.is_msp !== entry.is_msp) throw new Error('is_msp mismatch with manifest')
    // free-трансформация: PRO-секции locked без data, контракт сохранён
    const free = { ...fixture, data: applyFreePlan(fixture.data) }
    parse(partyCheckResponse, free, `${entry.inn} free`)
    for (const [name, s] of Object.entries(free.data.sections)) {
      if (['egrul', 'msp', 'risks'].includes(name)) continue
      if (s.data !== null) throw new Error(`free plan leaked data in section ${name}`)
      if (fixture.data.sections[name].data !== null && fixture.data.sections[name].data !== undefined) {
        if (!s.locked) throw new Error(`free section ${name} must be locked`)
        if (!s.preview) throw new Error(`free section ${name} must have preview`)
      }
    }
  })
}

// 3. Ошибки 400/402/404/503
for (const code of ['400', '402', '404', '503']) {
  check(`error fixture ${code}`, () => parse(errorResponse, loadJson(`errors/${code}.json`), `errors/${code}.json`))
}

// 4. Справочники
const dictFiles = readdirSync(join(FIXTURES_DIR, 'dictionaries')).filter((f) => f.endsWith('.json'))
check('dictionaries: 8 names from OpenAPI', () => {
  const expected = ['okved2', 'okopf', 'okfs', 'okpd2', 'bfo_lines', 'status_codes', 'gar', 'bik']
  const actual = dictFiles.map((f) => f.replace(/\.json$/, ''))
  for (const name of expected) if (!actual.includes(name)) throw new Error(`missing dictionary ${name}`)
})
for (const file of dictFiles) {
  check(`dictionary ${file}`, () => {
    const d = parse(dictionary, loadJson(`dictionaries/${file}`), file)
    if (`${d.name}.json` !== file) throw new Error(`name mismatch: ${d.name}`)
  })
}

// 5. Живые ответы мок-сервера против схемы
const server = createServer()
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`

async function req(path, headers = {}) {
  const res = await fetch(base + path, { headers })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, headers: res.headers, text, json }
}

try {
  const health = await req('/health')
  check('mock: /health', () => { if (health.status !== 200) throw new Error(`status ${health.status}`) })

  const pro = await req('/api/v1/party/check?inn=7017097811')
  check('mock: check PRO', () => {
    if (pro.status !== 200) throw new Error(`status ${pro.status}`)
    const data = parse(partyCheckResponse, pro.json, 'mock check PRO')
    if (Object.values(data.data.sections).every((s) => !s.locked)) return
    throw new Error('PRO response must not have locked sections')
  })

  const free = await req('/api/v1/party/check?inn=7017097811', { 'X-Plan': 'free' })
  check('mock: check free', () => {
    if (free.status !== 200) throw new Error(`status ${free.status}`)
    const data = parse(partyCheckResponse, free.json, 'mock check free')
    const finance = data.data.sections.finance
    if (!finance.locked || finance.data !== null || !finance.preview) throw new Error('finance must be locked with preview and null data')
  })

  const ogrn = await req('/api/v1/party/check?ogrn=5077746329876')
  check('mock: check by OGRN', () => {
    if (ogrn.status !== 200) throw new Error(`status ${ogrn.status}`)
    parse(partyCheckResponse, ogrn.json, 'mock check OGRN')
    if (ogrn.json.data.inn !== '7721581040') throw new Error('OGRN lookup failed')
  })

  const limit = await req('/api/v1/party/check?inn=7017097811', { 'X-Plan': 'limit' })
  check('mock: check 402 limit', () => {
    if (limit.status !== 402) throw new Error(`expected 402, got ${limit.status}`)
    const e = parse(errorResponse, limit.json, 'mock 402')
    if (e.error.code !== 'LIMIT_EXCEEDED') throw new Error(`unexpected code ${e.error.code}`)
  })

  const notFound = await req('/api/v1/party/check?inn=7017102194')
  check('mock: check 404', () => {
    if (notFound.status !== 404) throw new Error(`expected 404, got ${notFound.status}`)
    parse(errorResponse, notFound.json, 'mock 404')
  })

  const invalid = await req('/api/v1/party/check?inn=5001007327')
  check('mock: check 400', () => {
    if (invalid.status !== 400) throw new Error(`expected 400, got ${invalid.status}`)
    parse(errorResponse, invalid.json, 'mock 400')
  })

  const badFormat = await req('/api/v1/party/check?inn=123')
  check('mock: check 400 malformed', () => {
    if (badFormat.status !== 400) throw new Error(`expected 400, got ${badFormat.status}`)
    parse(errorResponse, badFormat.json, 'mock 400 malformed')
  })

  const unavailable = await req('/api/v1/party/check?inn=7017097811&scenario=sources-unavailable')
  check('mock: check 503', () => {
    if (unavailable.status !== 503) throw new Error(`expected 503, got ${unavailable.status}`)
    const e = parse(errorResponse, unavailable.json, 'mock 503')
    if (e.error.code !== 'SOURCES_UNAVAILABLE') throw new Error(`unexpected code ${e.error.code}`)
  })

  const degradedSource = await req('/api/v1/party/check?inn=7017097836')
  check('mock: unavailable source section', () => {
    if (degradedSource.status !== 200) throw new Error(`status ${degradedSource.status}`)
    const d = parse(partyCheckResponse, degradedSource.json, 'mock unavailable source')
    const finance = d.data.sections.finance
    if (finance.available !== false || finance.data !== null || !finance.error) throw new Error('finance must be available=false with error')
    const bfo = d.data.sources.find((s) => s.source === 'bfo')
    if (!bfo || bfo.available !== false) throw new Error('sources[] must mark bfo unavailable')
  })

  const search = await req('/api/v1/party/search?q=ООО&limit=5')
  check('mock: search', () => {
    if (search.status !== 200) throw new Error(`status ${search.status}`)
    const d = parse(searchResponse, search.json, 'mock search')
    if (d.data.items.length === 0 || d.data.items.length > 5) throw new Error('unexpected search results count')
  })

  const searchMsp = await req('/api/v1/party/search?q=Агро&is_msp=false')
  check('mock: search is_msp filter', () => {
    if (searchMsp.status !== 200) throw new Error(`status ${searchMsp.status}`)
    const d = parse(searchResponse, searchMsp.json, 'mock search filter')
    if (!d.data.items.some((i) => i.inn === '7017099865' && i.is_msp === false)) throw new Error('expected 7017099865 in results')
  })

  const searchDegraded = await req('/api/v1/party/search?q=ООО&scenario=search-degraded')
  check('mock: search degraded', () => {
    if (searchDegraded.status !== 200) throw new Error(`status ${searchDegraded.status}`)
    const d = parse(searchResponse, searchDegraded.json, 'mock search degraded')
    if (d.data.degraded !== true) throw new Error('degraded flag expected')
  })

  const searchInvalid = await req('/api/v1/party/search?q=а')
  check('mock: search 400', () => {
    if (searchInvalid.status !== 400) throw new Error(`expected 400, got ${searchInvalid.status}`)
    parse(errorResponse, searchInvalid.json, 'mock search 400')
  })

  const exportJson = await req('/api/v1/party/7017097811/export?format=json')
  check('mock: export JSON', () => {
    if (exportJson.status !== 200) throw new Error(`status ${exportJson.status}`)
    parse(partyCheck, exportJson.json, 'mock export json')
  })

  const exportPdf = await req('/api/v1/party/7017097811/export?format=pdf')
  check('mock: export PDF', () => {
    if (exportPdf.status !== 200) throw new Error(`status ${exportPdf.status}`)
    if (!exportPdf.headers.get('content-type')?.includes('application/pdf')) throw new Error('expected PDF content-type')
    if (!exportPdf.text.startsWith('%PDF-')) throw new Error('PDF must start with %PDF-')
  })

  const exportFree = await req('/api/v1/party/7017097811/export?format=pdf', { 'X-Plan': 'free' })
  check('mock: export free 402', () => {
    if (exportFree.status !== 402) throw new Error(`expected 402, got ${exportFree.status}`)
    parse(errorResponse, exportFree.json, 'mock export free 402')
  })

  const exportNotFound = await req('/api/v1/party/7017102194/export?format=pdf')
  check('mock: export 404', () => {
    if (exportNotFound.status !== 404) throw new Error(`expected 404, got ${exportNotFound.status}`)
    parse(errorResponse, exportNotFound.json, 'mock export 404')
  })

  const dictOk = await req('/api/v1/dictionaries/okved2')
  check('mock: dictionary okved2', () => {
    if (dictOk.status !== 200) throw new Error(`status ${dictOk.status}`)
    const d = parse(dictionary, dictOk.json, 'mock dictionary okved2')
    if (!d.items.some((i) => i.code === '63.11')) throw new Error('expected 63.11')
  })

  const dictUnknown = await req('/api/v1/dictionaries/unknown')
  check('mock: dictionary 404', () => {
    if (dictUnknown.status !== 404) throw new Error(`expected 404, got ${dictUnknown.status}`)
    parse(errorResponse, dictUnknown.json, 'mock dictionary 404')
  })
} finally {
  server.close()
}

if (failures.length) {
  console.error(`FAILED: ${failures.length} of ${checks} checks`)
  for (const f of failures) console.error(` - ${f}`)
  process.exit(1)
}
console.log(`OK: ${checks} checks passed (10 INN manifest, fixtures, free/PRO/limit/400/404/503, export, dictionaries, live mock)`)
