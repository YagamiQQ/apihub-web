#!/usr/bin/env node
/**
 * C0.1: сквозная проверка web ↔ мок через Nuxt-прокси /api/**.
 *
 * Запуск (web уже поднят с GATEWAY_BASE/API_BASE на мок):
 *   WEB_BASE=http://127.0.0.1:3001 npm run verify:party-web-mock
 *
 * Проверяет 10 golden-сценариев (8×200 + 404 + 400), состояния
 * free/PRO/limit(402)/503/search/degraded/dictionaries и строгое
 * соответствие ответов схеме party-report.openapi.yaml (без полей вне
 * контракта).
 */
const WEB_BASE = (process.env.WEB_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '')

const ALLOWED = {
  envelopeSuccess: new Set(['success', 'data', 'error', 'timestamp']),
  errorResponse: new Set(['success', 'error', 'timestamp']),
  error: new Set(['code', 'message', 'details']),
  partyCheck: new Set([
    'inn', 'ogrn', 'checked_at', 'rules_version', 'identity', 'status',
    'risk_level', 'scoring', 'risks', 'sources', 'sections', 'completeness',
    'disclaimer', 'upgrade',
  ]),
  identity: new Set([
    'type', 'name', 'inn', 'ogrn', 'kpp', 'opf', 'okved', 'okved_name',
    'region', 'address', 'is_msp', 'msp_category',
  ]),
  name: new Set(['short_with_opf', 'full_with_opf']),
  status: new Set(['code', 'label', 'active', 'source', 'updated_at']),
  scoring: new Set(['score', 'grade', 'rules_version', 'factors']),
  risk: new Set(['code', 'severity', 'message', 'source', 'evidence']),
  sourceRef: new Set(['source', 'available', 'updated_at', 'as_of', 'url', 'error']),
  section: new Set(['available', 'locked', 'source', 'updated_at', 'as_of', 'preview', 'error', 'data']),
  upgrade: new Set(['plan', 'url']),
  searchData: new Set(['items', 'total', 'degraded']),
  searchItem: new Set(['inn', 'ogrn', 'name', 'type', 'status', 'region', 'okved', 'is_msp', 'source']),
  dictionary: new Set(['name', 'version', 'updated_at', 'items']),
  dictionaryItem: new Set(['code', 'label']),
}

const failures = []
let checks = 0

function assert(cond, message) {
  checks++
  if (!cond) failures.push(message)
}

function checkKeys(obj, allowed, label) {
  assert(obj && typeof obj === 'object' && !Array.isArray(obj), `${label}: expected object`)
  if (!obj || typeof obj !== 'object') return
  const extra = Object.keys(obj).filter((k) => !allowed.has(k))
  assert(extra.length === 0, `${label}: fields outside OpenAPI contract: ${extra.join(', ')}`)
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function checkErrorEnvelope(body, label, expectedCode) {
  checkKeys(body, ALLOWED.errorResponse, label)
  assert(body.success === false, `${label}: success must be false`)
  assert(typeof body.timestamp === 'string' && !Number.isNaN(Date.parse(body.timestamp)), `${label}: timestamp invalid`)
  checkKeys(body.error, ALLOWED.error, `${label}.error`)
  assert(typeof body.error?.code === 'string' && body.error.code.length > 0, `${label}: error.code missing`)
  assert(typeof body.error?.message === 'string' && body.error.message.length > 0, `${label}: error.message missing`)
  if (expectedCode) assert(body.error?.code === expectedCode, `${label}: expected code ${expectedCode}, got ${body.error?.code}`)
}

function checkSection(sec, label) {
  checkKeys(sec, ALLOWED.section, label)
  assert(typeof sec.available === 'boolean', `${label}: available must be boolean`)
  assert(typeof sec.locked === 'boolean', `${label}: locked must be boolean`)
  assert(typeof sec.source === 'string' && sec.source.length > 0, `${label}: source required`)
  assert('data' in sec, `${label}: data key required`)
  for (const k of ['updated_at', 'as_of', 'preview', 'error']) {
    if (sec[k] !== undefined && sec[k] !== null) {
      assert(typeof sec[k] === 'string', `${label}.${k}: must be string or null`)
    }
  }
  if (sec.as_of) assert(DATE_RE.test(sec.as_of), `${label}.as_of: expected YYYY-MM-DD`)
  if (sec.updated_at) assert(!Number.isNaN(Date.parse(sec.updated_at)), `${label}.updated_at: invalid datetime`)
}

function checkPartyCheck(data, label) {
  checkKeys(data, ALLOWED.partyCheck, label)
  for (const req of ['inn', 'checked_at', 'rules_version', 'identity', 'status', 'risks', 'risk_level', 'sources', 'disclaimer', 'sections']) {
    assert(data[req] !== undefined, `${label}: missing required ${req}`)
  }
  assert(ISO_RE.test(data.checked_at), `${label}.checked_at: expected ISO date-time`)
  checkKeys(data.identity, ALLOWED.identity, `${label}.identity`)
  assert(data.identity.type === 'LEGAL' || data.identity.type === 'INDIVIDUAL', `${label}.identity.type invalid`)
  checkKeys(data.identity.name, ALLOWED.name, `${label}.identity.name`)
  assert(typeof data.identity.is_msp === 'boolean', `${label}.identity.is_msp must be boolean`)
  checkKeys(data.status, ALLOWED.status, `${label}.status`)
  for (const req of ['code', 'label', 'active', 'source', 'updated_at']) {
    assert(data.status[req] !== undefined, `${label}.status: missing ${req}`)
  }
  assert(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'UNKNOWN'].includes(data.risk_level), `${label}.risk_level invalid`)
  if (data.scoring !== undefined) checkKeys(data.scoring, ALLOWED.scoring, `${label}.scoring`)
  assert(Array.isArray(data.risks), `${label}.risks must be array`)
  data.risks.forEach((r, i) => {
    checkKeys(r, ALLOWED.risk, `${label}.risks[${i}]`)
    for (const req of ['code', 'severity', 'message', 'source']) {
      assert(r[req] !== undefined, `${label}.risks[${i}]: missing ${req}`)
    }
    assert(['INFO', 'LOW', 'MEDIUM', 'HIGH'].includes(r.severity), `${label}.risks[${i}].severity invalid`)
  })
  assert(Array.isArray(data.sources), `${label}.sources must be array`)
  data.sources.forEach((s, i) => {
    checkKeys(s, ALLOWED.sourceRef, `${label}.sources[${i}]`)
    assert(typeof s.source === 'string', `${label}.sources[${i}].source required`)
    assert(typeof s.available === 'boolean', `${label}.sources[${i}].available must be boolean`)
  })
  assert(data.sections && typeof data.sections === 'object' && !Array.isArray(data.sections), `${label}.sections must be object`)
  for (const [name, sec] of Object.entries(data.sections || {})) {
    checkSection(sec, `${label}.sections.${name}`)
  }
  if (data.upgrade !== undefined) checkKeys(data.upgrade, ALLOWED.upgrade, `${label}.upgrade`)
}

function checkSearchEnvelope(body, label) {
  checkKeys(body, ALLOWED.envelopeSuccess, label)
  assert(body.success === true, `${label}: success must be true`)
  assert(typeof body.timestamp === 'string' && !Number.isNaN(Date.parse(body.timestamp)), `${label}: timestamp invalid`)
  checkKeys(body.data, ALLOWED.searchData, `${label}.data`)
  assert(Array.isArray(body.data.items), `${label}.data.items must be array`)
  assert(Number.isInteger(body.data.total), `${label}.data.total must be integer`)
  if (body.data.degraded !== undefined) assert(typeof body.data.degraded === 'boolean', `${label}.data.degraded must be boolean`)
  body.data.items.forEach((item, i) => {
    checkKeys(item, ALLOWED.searchItem, `${label}.data.items[${i}]`)
    for (const req of ['inn', 'name', 'type', 'is_msp']) {
      assert(item[req] !== undefined, `${label}.data.items[${i}]: missing ${req}`)
    }
    assert(item.type === 'LEGAL' || item.type === 'INDIVIDUAL', `${label}.data.items[${i}].type invalid`)
    assert(typeof item.is_msp === 'boolean', `${label}.data.items[${i}].is_msp must be boolean`)
  })
}

function checkSuccessEnvelope(body, label) {
  checkKeys(body, ALLOWED.envelopeSuccess, label)
  assert(body.success === true, `${label}: success must be true`)
  assert(typeof body.timestamp === 'string' && !Number.isNaN(Date.parse(body.timestamp)), `${label}: timestamp invalid`)
  checkPartyCheck(body.data, `${label}.data`)
}

function checkDictionary(body, label) {
  checkKeys(body, ALLOWED.dictionary, label)
  for (const req of ['name', 'version', 'updated_at', 'items']) {
    assert(body[req] !== undefined, `${label}: missing ${req}`)
  }
  assert(typeof body.name === 'string' && typeof body.version === 'string', `${label}: name/version must be strings`)
  assert(!Number.isNaN(Date.parse(body.updated_at)), `${label}: updated_at invalid`)
  assert(Array.isArray(body.items), `${label}.items must be array`)
  body.items.forEach((it, i) => {
    checkKeys(it, ALLOWED.dictionaryItem, `${label}.items[${i}]`)
    assert(typeof it.code === 'string' && typeof it.label === 'string', `${label}.items[${i}]: code/label required`)
  })
}

async function fetchWeb(path, headers = {}) {
  const res = await fetch(WEB_BASE + path, { headers })
  const contentType = res.headers.get('content-type') || ''
  const buffer = Buffer.from(await res.arrayBuffer())
  let json = null
  try { json = JSON.parse(buffer.toString('utf8')) } catch { /* not json */ }
  return { status: res.status, contentType, headers: res.headers, buffer, text: buffer.toString('utf8'), json }
}

function log(ok, label, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`)
}

const results = []
function check(label, fn) {
  const before = failures.length
  try {
    fn()
  } catch (err) {
    failures.push(`${label}: ${err?.message || err}`)
  }
  const ok = failures.length === before
  log(ok, label, ok ? '' : failures[failures.length - 1])
  results.push({ label, ok })
}

try {
  // 0. web поднят и отдаёт страницу
  const root = await fetchWeb('/')
  check('web root / отвечает 200 (Nuxt запущен)', () => {
    assert(root.status === 200, `expected 200, got ${root.status}`)
    assert(root.contentType.includes('text/html'), `expected html, got ${root.contentType}`)
  })

  // 1-8. 8 успешных check-кейсов через web-прокси /api/**
  const golden = [
    { inn: '7017097811', label: 'clean / МСП' },
    { inn: '7017098759', label: 'REVENUE_DROP + суды' },
    { inn: '7017098484', label: 'LOSS' },
    { inn: '7017099270', label: 'LOSS + TAX_DEBT + NO_HEADCOUNT' },
    { inn: '7017097836', label: 'недоступный источник BFO' },
    { inn: '7721581040', label: 'full PRO (суды/ФССП/ЕИС/лицензии)' },
    { inn: '7017099865', label: 'не в МСП + TAX_DEBT' },
    { inn: '7017100260', label: 'нет БФО' },
  ]
  const reports = {}
  for (const g of golden) {
    const r = await fetchWeb(`/api/v1/party/check?inn=${g.inn}`)
    reports[g.inn] = r
    check(`check ${g.inn} (${g.label}) через web → 200`, () => {
      assert(r.status === 200, `expected 200, got ${r.status}`)
      checkSuccessEnvelope(r.json, 'check')
      assert(r.json?.data?.inn === g.inn, `response inn mismatch: ${r.json?.data?.inn}`)
    })
  }

  // 9. 404
  const nf = await fetchWeb('/api/v1/party/check?inn=7017102194')
  check('check 7017102194 (404) через web', () => {
    assert(nf.status === 404, `expected 404, got ${nf.status}`)
    checkErrorEnvelope(nf.json, '404', 'PARTY_NOT_FOUND')
  })

  // 10. 400
  const bad = await fetchWeb('/api/v1/party/check?inn=5001007327')
  check('check 5001007327 (400) через web', () => {
    assert(bad.status === 400, `expected 400, got ${bad.status}`)
    checkErrorEnvelope(bad.json, '400', 'INVALID_INN')
  })

  // Контрольные свойства фикстур
  check('7017097836: finance.available=false и sources[bfo].available=false', () => {
    const d = reports['7017097836'].json.data
    assert(d.sections.finance.available === false, 'finance.available must be false')
    const bfo = d.sources.find((s) => s.source === 'bfo')
    assert(bfo && bfo.available === false, 'bfo source must be available=false')
  })
  check('7017100260: finance.available=true, years=[] (не 0)', () => {
    const d = reports['7017100260'].json.data
    assert(d.sections.finance.available === true, 'finance.available must be true')
    assert(Array.isArray(d.sections.finance.data?.years) && d.sections.finance.data.years.length === 0, 'finance years must be []')
  })
  check('7017099865: is_msp=false', () => {
    const d = reports['7017099865'].json.data
    assert(d.identity.is_msp === false, 'is_msp must be false')
  })

  // free: заблокированные PRO-секции без data
  const free = await fetchWeb('/api/v1/party/check?inn=7017097811&plan=free')
  check('free (X-Plan/plan=free) через web: locked+preview без data', () => {
    assert(free.status === 200, `expected 200, got ${free.status}`)
    checkSuccessEnvelope(free.json, 'free')
    const sections = free.json.data.sections
    const locked = Object.entries(sections).filter(([, s]) => s.locked)
    assert(locked.length > 0, 'expected locked sections in free')
    for (const [name, s] of locked) {
      assert(s.data === null, `free section ${name}: data must be null, got non-null`)
      assert(typeof s.preview === 'string' && s.preview.length > 0, `free section ${name}: preview required`)
    }
    for (const name of ['egrul', 'msp', 'risks']) {
      assert(sections[name] && !sections[name].locked && sections[name].data !== null, `free section ${name} must remain available`)
    }
  })

  // limit 402
  const limit = await fetchWeb('/api/v1/party/check?inn=7017097811&plan=limit')
  check('limit (plan=limit) через web → 402 LIMIT_EXCEEDED', () => {
    assert(limit.status === 402, `expected 402, got ${limit.status}`)
    checkErrorEnvelope(limit.json, '402', 'LIMIT_EXCEEDED')
  })

  // 503 недоступные источники
  const unavailable = await fetchWeb('/api/v1/party/check?inn=7017097811&scenario=sources-unavailable')
  check('sources-unavailable через web → 503 SOURCES_UNAVAILABLE', () => {
    assert(unavailable.status === 503, `expected 503, got ${unavailable.status}`)
    checkErrorEnvelope(unavailable.json, '503', 'SOURCES_UNAVAILABLE')
  })

  // Поиск
  const search = await fetchWeb('/api/v1/party/search?q=' + encodeURIComponent('ООО') + '&limit=5')
  check('search ?q=ООО&limit=5 через web → 200', () => {
    assert(search.status === 200, `expected 200, got ${search.status}`)
    checkSearchEnvelope(search.json, 'search')
    assert(search.json.data.items.length > 0 && search.json.data.items.length <= 5, 'expected 1..5 items')
  })
  const searchMsp = await fetchWeb('/api/v1/party/search?q=' + encodeURIComponent('Агро') + '&is_msp=false')
  check('search is_msp=false через web находит 7017099865', () => {
    assert(searchMsp.status === 200, `expected 200, got ${searchMsp.status}`)
    checkSearchEnvelope(searchMsp.json, 'search-msp')
    assert(searchMsp.json.data.items.some((i) => i.inn === '7017099865' && i.is_msp === false), 'expected 7017099865')
  })
  const degraded = await fetchWeb('/api/v1/party/search?q=' + encodeURIComponent('ООО') + '&scenario=search-degraded')
  check('search degraded=true через web', () => {
    assert(degraded.status === 200, `expected 200, got ${degraded.status}`)
    checkSearchEnvelope(degraded.json, 'search-degraded')
    assert(degraded.json.data.degraded === true, 'degraded flag expected')
  })
  const searchBad = await fetchWeb('/api/v1/party/search?q=' + encodeURIComponent('а'))
  check('search q<2 через web → 400', () => {
    assert(searchBad.status === 400, `expected 400, got ${searchBad.status}`)
    checkErrorEnvelope(searchBad.json, 'search-400', 'INVALID_QUERY')
  })

  // Справочники
  const dict = await fetchWeb('/api/v1/dictionaries/okved2')
  check('dictionaries/okved2 через web → 200', () => {
    assert(dict.status === 200, `expected 200, got ${dict.status}`)
    checkDictionary(dict.json, 'dictionary')
    assert(dict.json.name === 'okved2', 'name mismatch')
  })
  const dictUnknown = await fetchWeb('/api/v1/dictionaries/unknown')
  check('dictionaries/unknown через web → 404', () => {
    assert(dictUnknown.status === 404, `expected 404, got ${dictUnknown.status}`)
    checkErrorEnvelope(dictUnknown.json, 'dict-404', 'DICTIONARY_NOT_FOUND')
  })

  // Экспорт остаётся в контракте/моке (но UI v1 его не использует)
  const exportPdf = await fetchWeb('/api/v1/party/7017097811/export?format=pdf')
  check('export PDF (контракт/мок) через web → 200 %PDF', () => {
    assert(exportPdf.status === 200, `expected 200, got ${exportPdf.status}`)
    assert(exportPdf.contentType.includes('application/pdf'), `expected PDF content-type, got ${exportPdf.contentType}`)
    assert(exportPdf.buffer.subarray(0, 5).toString('latin1') === '%PDF-', 'PDF magic missing')
  })
  const exportFree = await fetchWeb('/api/v1/party/7017097811/export?format=pdf&plan=free')
  check('export PDF free через web → 402', () => {
    assert(exportFree.status === 402, `expected 402, got ${exportFree.status}`)
    checkErrorEnvelope(exportFree.json, 'export-free-402', 'EXPORT_REQUIRES_PRO')
  })
} catch (err) {
  failures.push(`fatal: ${err?.message || err}`)
}

const passed = results.filter((r) => r.ok).length
if (failures.length) {
  console.error(`\nFAILED: ${passed}/${results.length} scenario checks passed, ${failures.length} assertions failed`)
  for (const f of failures) console.error(` - ${f}`)
  process.exit(1)
}
console.log(`\nOK: ${passed} scenario checks passed via web proxy ${WEB_BASE} → mock (contract fields strictly validated, ${checks} assertions)`)
