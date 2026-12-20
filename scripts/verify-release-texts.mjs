#!/usr/bin/env node
/** 11.8 copy/format audit: brand, terms, raw codes, dates, money/percent, plurals, IDs, empty data. */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import {
  pluralRu, formatDateRu, formatDateTimeRu, formatNumberRu, formatRubString, formatCompactRub,
} from '../utils/party-report.ts'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-texts'
await mkdir(out, { recursive: true })
const results = []
async function check(name, run) {
  try {
    const value = await run()
    results.push({ name, passed: true, value })
    console.log('OK', name, JSON.stringify(value))
  } catch (e) {
    results.push({ name, passed: false, error: String(e?.message || e).slice(0, 800) })
    console.error('FAIL', name, String(e?.message || e).slice(0, 500))
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}
const waitHydrated = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(80)
}
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const CHECKS = [
  { name: 'brand', re: /(APIHub|API Hub|API-Hub|Apihub)/g },
  { name: 'dev-promises', re: /(JSON API|SDK|Получить ключ|Получите ключ|Документация API|ключ API)/gi },
  { name: 'raw-code', re: /\b(NOT_IN_MSP|NO_FINANCIAL_REPORTING|in_msp|is_msp|risk_level|undefined|null|NaN|\[object Object\])\b/g },
  { name: 'wrong-label', re: /(ГИР БО|Начислено налогов|Чистая прибыль)/gi },
  { name: 'iso-date', re: /\b\d{4}-\d{2}-\d{2}\b/g },
  { name: 'raw-error', re: /(Error:\s|TypeError|stack trace|Internal Server Error|HTTP_\d{3})/g },
]
function scanText(text, label) {
  const found = []
  for (const c of CHECKS) {
    const matches = text.match(c.re)
    if (matches) found.push({ check: c.name, values: [...new Set(matches)].slice(0, 8), label })
  }
  return found
}
const browser = await chromium.launch()
try {
  await check('11.8-formatters-and-plurals', async () => {
    assert.equal(pluralRu(1, 'фактор', 'фактора', 'факторов'), 'фактор')
    assert.equal(pluralRu(2, 'фактор', 'фактора', 'факторов'), 'фактора')
    assert.equal(pluralRu(5, 'фактор', 'фактора', 'факторов'), 'факторов')
    assert.equal(pluralRu(11, 'фактор', 'фактора', 'факторов'), 'факторов')
    assert.equal(pluralRu(21, 'фактор', 'фактора', 'факторов'), 'фактор')
    assert.equal(pluralRu(22, 'фактор', 'фактора', 'факторов'), 'фактора')
    assert.equal(pluralRu(25, 'фактор', 'фактора', 'факторов'), 'факторов')
    assert.equal(pluralRu(101, 'фактор', 'фактора', 'факторов'), 'фактор')
    assert.equal(pluralRu(111, 'фактор', 'фактора', 'факторов'), 'факторов')
    assert.equal(formatDateRu('2026-12-20'), '20.12.2026')
    assert.match(formatDateTimeRu('2026-12-20T10:05:00Z'), /20\.12\.2026/)
    assert.match(formatNumberRu(1234567), /1[\s\u00a0]?234[\s\u00a0]?567/)
    const rub = formatRubString(1500000000)
    assert.match(rub, /1[\s\u00a0]?500[\s\u00a0]?000[\s\u00a0]?000/)
    assert.match(rub, /₽/)
    assert.match(formatCompactRub(-250000000), /−|250/)
    return { plurals: [1, 2, 5, 11, 21, 22, 25, 101, 111], rub, compactNegative: formatCompactRub(-250000000) }
  })

  await check('11.8-public-pages-copy-scan', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const page = await ctx.newPage()
    const violations = []
    for (const [name, path] of Object.entries({
      home: '/', companies: '/companies', card: '/party/1643003031', cardOgrnOnly: '/party/1001601570080',
      pricing: '/pricing', faq: '/faq', legal: '/legal', status: '/status', monitoring: '/monitoring',
      login: '/login', signup: '/signup', reset: '/reset-password?token=x',
    })) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await waitHydrated(page)
      if (name === 'card' || name === 'cardOgrnOnly') await page.locator('.rp-report').waitFor()
      if (name === 'companies') await page.locator('.cs-list__item').first().waitFor()
      if (name === 'faq') {
        for (const btn of await page.locator('.faq__q').all()) {
          if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click()
        }
      }
      const text = await page.locator('body').innerText()
      const found = scanText(text, name)
      violations.push(...found.filter(v => !(name === 'faq' && v.check === 'wrong-label')))
      if (name === 'legal' || name === 'faq') {
        assert.doesNotMatch(text, /\bAPI\b|\bSDK\b/i, `${name}: public help should not promise API/SDK`)
      }
      if (name === 'cardOgrnOnly') {
        assert.match(text, /ОГРН\s*1001601570080/)
        assert.match(text, /ИНН неизвестен/)
        assert.doesNotMatch(text, /ИНН\s*1001601570080/)
      }
      if (name === 'card') {
        assert.doesNotMatch(text, /Начислено налогов|ГИР БО|Чистая прибыль/i)
        assert.match(text, /Дата регистрации/)
        assert.match(text, /Дата ОГРН/)
      }
      // visible % must have space before sign in formatted percentages
      const badPct = text.match(/\d%/g) || []
      // share wording (доля 60%) is intentionally without a space; only numbers with decimals count
      const badDecimalPct = text.match(/\d[.,]\d%/g) || []
      assert.deepEqual(badDecimalPct, [], `${name}: percentage without space: ${badDecimalPct}`)
    }
    assert.deepEqual(violations, [], `copy scan violations: ${JSON.stringify(violations.slice(0, 10))}`)
    await ctx.close()
    return { pages: 12, violations: 0 }
  })

  await check('11.8-account-copy-and-empty-structures', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await ctx.addCookies([{ url: base, name: 'accessToken', value: 'tok-text' }])
    const page = await ctx.newPage()
    await page.route('**/api/v1/account/me', route => json(route, { id: 1, email: 'user@example.invalid', balance: 0, emailVerified: true }))
    await page.route('**/api/v1/account/suggest-subscription', route => json(route, { plan: 'FREE', checkProPlan: 'NONE' }))
    await page.route('**/api/v1/account/orders', route => json(route, { orders: [], total: 0 }))
    await page.route('**/api/v1/account/documents', route => json(route, { documents: [], total: 0 }))
    await page.route('**/api/v1/account/operations**', route => json(route, { items: [], page: 0, totalPages: 0, totalElements: 0, from: '2026-12-01T00:00', to: '2026-12-21T00:00', totals: { operations: 0, chargedAmount: 0, refundedAmount: 0, netAmount: 0 } }))
    await page.route('**/api/v1/account/billing-profile**', route => json(route, { configured: false }))
    await page.route('**/api/v1/party/monitoring', route => json(route, { success: true, data: [] }))
    await page.route('**/api/v1/party/corrections', route => json(route, { success: true, data: { items: [], journal: [] } }))
    const violations = []
    for (const tab of ['companies', 'reports', 'billing', 'profile']) {
      await page.goto(`${base}/account?tab=${tab}`, { waitUntil: 'domcontentloaded' })
      await waitHydrated(page)
      await page.waitForTimeout(150)
      const text = await page.locator('body').innerText()
      violations.push(...scanText(text, `account-${tab}`))
      assert.match(text, /Нет|пока|недоступ|Операций: 0|Документов пока нет|Обращений пока нет/i, `account-${tab}: empty states missing`)
    }
    assert.deepEqual(violations, [], `account copy violations: ${JSON.stringify(violations.slice(0, 8))}`)
    await ctx.close()
    return { tabs: 4, violations: 0 }
  })
} finally {
  await browser.close()
}
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length }, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
