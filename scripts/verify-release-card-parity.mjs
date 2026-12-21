#!/usr/bin/env node
/**
 * company-card-data-parity-audit 4.2–4.4 DOM checks.
 *
 * Covers:
 * - separate founders/managers counters, company without disclosed founders;
 * - typed OKVED counts (reporting/applicant), duplicate codes across types;
 * - summary/details grouping: employees, contacts, MSP support, SRO;
 * - bank checks separated from licenses;
 * - independent coverage/presence/access states without false zeros/locks;
 * - free vs full access without data leaks; OGRN-only company.
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3100 GATEWAY_BASE=http://127.0.0.1:8080 \
 *     OUT_DIR=/tmp/verify-card-parity node scripts/verify-release-card-parity.mjs
 */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { encodePartyEnvelope } from '../utils/party-envelope.ts'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const gw = (process.env.GATEWAY_BASE || 'http://127.0.0.1:8080').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/verify-card-parity'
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

const live = (await (await fetch(`${gw}/api/v1/party/check?inn=1643003031`)).json()).data
assert.ok(live?.identity, 'live gateway report is required')

function report(sections, mutate) {
  const copy = structuredClone(live)
  copy.checked_at = '2026-12-21T10:00:00Z'
  copy.rules_version = 'parity-test'
  copy.sections = sections
  copy.risks = []
  copy.scoring = null
  copy.risk_level = 'UNKNOWN'
  copy.sources = []
  mutate?.(copy)
  return copy
}

async function openCard(browser, rep, options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport || { width: 1440, height: 900 },
    hasTouch: Boolean(options.touch),
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/api/v1/party/search**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      success: true,
      data: {
        items: [{
          inn: rep.inn || '1643003031',
          ogrn: rep.ogrn || rep.identity?.ogrn || '1001601570080',
          type: 'LEGAL',
          name: rep.identity?.name?.short_with_opf || 'АО Тест',
          is_msp: false,
          status: 'ACTIVE',
        }],
        total: 1,
        degraded: false,
      },
    }),
  }))
  await page.route('**/api/party-card**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, status: 200, env: encodePartyEnvelope(rep) }),
  }))
  await page.route('**/api/v1/dictionaries/**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [] }),
  }))
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  const searchId = rep.inn || '1643003031'
  await page.locator('#ls-query').fill(String(searchId))
  await page.locator('#ls-query').press('Enter')
  await page.waitForFunction(() => location.pathname.startsWith('/party/'), null, { timeout: 15000 })
  await page.locator('.rp-report').waitFor({ timeout: 15000 })
  await page.waitForTimeout(150)
  return { context, page, errors }
}

async function clickGroup(page, label) {
  const button = page.locator('.summary-groups button', { hasText: label }).first()
  await button.click()
  await page.waitForTimeout(80)
}

async function openTab(page, id) {
  await page.locator(`#tab-${id}, [data-tab="${id}"]`).first().click()
  await page.locator(`#panel-${id}`).waitFor()
  await page.waitForTimeout(100)
  return page.locator(`#panel-${id}`)
}

const browser = await chromium.launch()
try {
  await check('4.2-no-founders-manager-separate-counter', async () => {
    const rep = report({
      egrul: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'egrul', as_of: '2022-01-01',
        data: {
          inn: '1643003031',
          ogrn: '1001601570080',
          okved: '29.10.5',
          okvedText: 'Производство автомобилей',
          managers: [{ name: 'ЕДИНСТВЕННЫЙ РУКОВОДИТЕЛЬ', position: 'Директор' }],
          founders: [],
        },
      },
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      await clickGroup(page, 'Владельцы и связи')
      const tile = page.locator('[data-tile="founders"]')
      await tile.waitFor()
      const text = await tile.innerText()
      assert.match(text, /ЕДИНСТВЕННЫЙ РУКОВОДИТЕЛЬ/)
      assert.match(text, /не раскрыты/i)
      assert.doesNotMatch(text, /Учредители:\s*[01]\b/)
      assert.equal(await tile.locator('[data-people="founders"]').getAttribute('data-founders-count'), '0')
      assert.equal(await tile.locator('[data-people="managers"]').getAttribute('data-managers-count'), '1')
      await page.screenshot({ path: `${out}/no-founders-owners.png`, fullPage: false })

      const panel = await openTab(page, 'founders')
      const people = await panel.innerText()
      assert.match(people, /ЕДИНСТВЕННЫЙ РУКОВОДИТЕЛЬ/)
      assert.match(people, /не раскрыты/i)
      assert.doesNotMatch(people, /Нет данных об учредителях/)
      assert.equal(await panel.locator('[data-founders-count]').first().getAttribute('data-founders-count'), '0')
      assert.equal(await panel.locator('[data-managers-count]').first().getAttribute('data-managers-count'), '1')
      assert.deepEqual(errors, [])
      return { founders: 0, managers: 1, note: 'disclosed=false' }
    } finally { await context.close() }
  })

  await check('4.2-multiple-people-and-typed-okved', async () => {
    const rep = report({
      egrul: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'egrul', as_of: '2022-01-01',
        data: {
          inn: '1643003031',
          ogrn: '1001601570080',
          okved: '25.11',
          okvedText: 'Производство строительных металлических конструкций',
          okvedType: 'REPORT',
          additionalOkved: [
            { code: '25.11', text: 'Производство строительных металлических конструкций (заявительный)', type: 'APPLICANT' },
            { code: '28.99.9', text: 'Производство прочих машин', type: 'REPORT' },
            { code: '29.10.5', text: 'Производство автомобилей', kind: 'APPLICANT' },
            { code: '29.10.5', text: 'Дубль внутри того же типа', kind: 'APPLICANT' },
            { code: '46.90', text: 'Торговля оптовая', recordType: 'APPLICANT' },
          ],
          managers: [
            { name: 'ПЕРВЫЙ ДИРЕКТОР', position: 'Генеральный директор' },
            { name: 'ВТОРОЙ ДИРЕКТОР', position: 'Директор' },
          ],
          founders: [
            { name: 'ПЕРВЫЙ УЧРЕДИТЕЛЬ', share_percent: 60, share_amount: 6000 },
            { name: 'ВТОРОЙ УЧРЕДИТЕЛЬ', share_percent: 40, share_amount: 4000 },
          ],
        },
      },
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      // Summary: main + 4 typed additional rows (same code across types kept, same code+type deduped)
      const summary = page.locator('#panel-summary')
      const totalNode = summary.locator('[data-testid="okved-total"]')
      await totalNode.waitFor()
      assert.equal(await totalNode.getAttribute('data-okved-total'), '5')
      assert.match(await totalNode.innerText(), /Все виды деятельности \(5\)/)
      assert.match(await summary.locator('[data-testid="okved-types"]').innerText(), /Отчётный: 2/)
      assert.match(await summary.locator('[data-testid="okved-types"]').innerText(), /Заявительный: 3/)

      await clickGroup(page, 'Владельцы и связи')
      const foundersTile = page.locator('[data-tile="founders"]')
      await foundersTile.waitFor()
      assert.equal(await foundersTile.locator('[data-people="founders"]').getAttribute('data-founders-count'), '2')
      assert.equal(await foundersTile.locator('[data-people="managers"]').getAttribute('data-managers-count'), '2')
      assert.match(await foundersTile.innerText(), /ПЕРВЫЙ УЧРЕДИТЕЛЬ/)
      assert.match(await foundersTile.innerText(), /ВТОРОЙ УЧРЕДИТЕЛЬ/)

      await clickGroup(page, 'Профиль')
      const activities = await openTab(page, 'activities')
      const actText = await activities.innerText()
      assert.match(actText, /Дополнительные виды деятельности — 4/)
      assert.match(actText, /отчётный: 1 · заявительный: 3/)
      assert.equal(await activities.locator('[data-okved-additional] li').count(), 4)
      assert.equal(await activities.locator('[data-okved-main]').getAttribute('data-okved-main') !== null, true)
      assert.equal(await activities.locator('[data-okved-main] [data-okved-type]').getAttribute('data-okved-type'), 'report')
      const asideCodes = await activities.locator('[data-okved-additional] .pac__code').allInnerTexts()
      assert.equal(asideCodes.filter(code => code.trim() === '25.11').length, 1, '25.11 must remain as additional applicant row')
      assert.ok(asideCodes.some(code => code.trim() === '29.10.5'))
      assert.equal(await activities.locator('[data-okved-additional] [data-okved-type="report"]').count(), 1)
      assert.equal(await activities.locator('[data-okved-additional] [data-okved-type="applicant"]').count(), 3)
      await activities.screenshot({ path: `${out}/okved-typed.png`, fullPage: false })

      const egrul = await openTab(page, 'egrul')
      const egrulText = await egrul.innerText()
      assert.match(egrulText, /Дополнительные виды деятельности — 4/)
      assert.match(egrulText, /Отчётный тип/)
      assert.match(egrulText, /Заявительный тип/)
      assert.equal(await egrul.locator('[data-okved-additional] li').count(), 4)

      const panel = await openTab(page, 'founders')
      const people = await panel.innerText()
      assert.match(people, /ПЕРВЫЙ ДИРЕКТОР/i)
      assert.match(people, /ВТОРОЙ ДИРЕКТОР/i)
      assert.equal(await panel.locator('[data-founders-count]').first().getAttribute('data-founders-count'), '2')
      assert.equal(await panel.locator('[data-managers-count]').first().getAttribute('data-managers-count'), '2')
      assert.deepEqual(errors, [])
      await page.screenshot({ path: `${out}/people-multiple.png`, fullPage: false })
      return { okvedTotal: 5, main: 1, additional: 4, founders: 2, managers: 2 }
    } finally { await context.close() }
  })

  await check('4.3-grouping-employees-contacts-support-sro-bank', async () => {
    const rep = report({
      egrul: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'egrul', as_of: '2022-01-01',
        data: {
          inn: '1643003031', ogrn: '1001601570080', okved: '29.10.5', okvedText: 'Производство автомобилей',
          manager: { name: 'ИВАНОВ ИВАН' },
          founders: [{ name: 'УЧРЕДИТЕЛЬ ОДИН', share_percent: 100 }],
          contacts: { phones: ['+7 999 111-22-33'], emails: ['info@example.test'], sites: ['example.test'] },
        },
      },
      contacts: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'contacts', data: { phones: ['+7 495 000-00-00'], emails: ['contact@example.test'] },
      },
      headcount: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'sshr', data: { year: 2025, count: 106, avg_salary: 123456 },
      },
      msp_support: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'fns_opendata', data: {
          items: [
            { title: 'Льготный кредит МСП', authority: 'Корпорация МСП', status: 'Действует', date: '2025-03-01' },
            { name: 'Грант на оборудование', organ: 'Минпром', status: 'Одобрено' },
          ],
        },
      },
      licenses: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'licenses', data: {
          items: [{ number: 'Л041-01162-77/0000001', activity: 'Медицинская деятельность', authority: 'Росздравнадзор', status: 'Действует' }],
        },
      },
      registries: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'registries', data: {
          items: [{ registry: 'НОСТРОЙ', title: 'Член СРО строителей', number: 'СРО-001', status: 'Действует', date: '2024-01-10' }],
        },
      },
      cbr: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'cbr', data: { warning_list: true, bank: { name: 'ПАО СБЕРБАНК', bik: '044525225' } },
      },
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      // Passport: contacts section tile in profile
      const contactsTile = page.locator('[data-tile="contacts"]')
      await contactsTile.waitFor()
      const contactsText = await contactsTile.innerText()
      assert.match(contactsText, /\+7 495 000-00-00/)
      assert.match(contactsText, /contact@example\.test/)
      await contactsTile.screenshot({ path: `${out}/contacts-tile.png` })

      // Activity group: employees, MSP support, licenses+SRO, no bank check mixed into licenses
      await clickGroup(page, 'Деятельность')
      const hc = page.locator('[data-tile="headcount"]')
      await hc.waitFor()
      const hcText = await hc.innerText()
      assert.match(hcText, /106/)
      assert.match(hcText, /2025/)
      assert.match(hcText, /123\s?456/)
      const support = page.locator('[data-tile="msp_support"]')
      await support.waitFor()
      assert.match(await support.innerText(), /Льготный кредит МСП/)
      assert.match(await support.innerText(), /Записей о поддержке МСП: 2/)
      const lic = page.locator('[data-tile="licenses"]')
      await lic.waitFor()
      const licText = await lic.innerText()
      assert.match(licText, /Л041-01162-77\/0000001/)
      assert.match(licText, /Член СРО строителей/)
      assert.match(licText, /Лицензии и СРО/)
      assert.doesNotMatch(licText, /Warning-list|Чёрный список|СБЕРБАНК/i)
      await page.screenshot({ path: `${out}/business-group.png`, fullPage: false })

      // Details: licenses tab has SRO, no bank checks
      const licensesPanel = await openTab(page, 'licenses')
      const licensesText = await licensesPanel.innerText()
      assert.match(licensesText, /Лицензии и СРО/)
      assert.match(licensesText, /Л041-01162-77\/0000001/)
      assert.match(licensesText, /Член СРО строителей|НОСТРОЙ/)
      assert.doesNotMatch(licensesText, /Warning-list|Чёрный список|СБЕРБАНК/i)

      // Bank checks live in reliability
      const reliabilityPanel = await openTab(page, 'reliability')
      const reliabilityText = await reliabilityPanel.innerText()
      assert.match(reliabilityText, /Warning-list ЦБ/i)
      assert.match(reliabilityText, /СБЕРБАНК/)
      assert.match(reliabilityText, /Обнаружено/)

      // Contacts & support in details
      const reqPanel = await openTab(page, 'requisites')
      const reqText = await reqPanel.innerText()
      assert.match(reqText, /\+7 495 000-00-00/)
      assert.match(reqText, /contact@example\.test/)
      assert.match(reqText, /\+7 999 111-22-33/)

      const taxesPanel = await openTab(page, 'taxes')
      const taxesText = await taxesPanel.innerText()
      assert.match(taxesText, /Среднесписочная численность/)
      assert.match(taxesText, /106/)
      assert.match(taxesText, /Льготный кредит МСП/)
      assert.match(taxesText, /Грант на оборудование/)
      assert.deepEqual(errors, [])
      return { employees: 106, support: 2, licenses: 1, sro: 1, bankSeparated: true, contacts: true }
    } finally { await context.close() }
  })

  await check('4.4-unknown-states-no-false-zeros-or-locks', async () => {
    const secret = 'SECRET_VALUE_'
    const rep = report({
      egrul: {
        coverage: 'error', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false, error: 'egress down',
        data: {
          okved: secret + 'OKVED',
          manager: { name: secret + 'MANAGER' },
          founders: [{ name: secret + 'FOUNDER' }],
          contacts: { phones: [secret + 'PHONE'] },
        },
      },
      finance: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        data: { years: [{ year: 2025, revenue: 999999999, profit: 888888888 }] },
      },
      headcount: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { year: 2025, count: 777, avg_salary: 555555 },
      },
      msp: {
        coverage: 'error', presence: 'unknown', access: 'restricted', locked: true,
        data: { included: false },
      },
      licenses: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { items: [{ number: secret + 'LICENSE' }] },
      },
      registries: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { items: [{ title: secret + 'SRO' }] },
      },
      msp_support: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { items: [{ title: secret + 'SUPPORT' }] },
      },
      contacts: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { phones: [secret + 'CONTACT'] },
      },
      cbr: {
        coverage: 'error', presence: 'unknown', access: 'restricted', locked: true,
        data: { warning_list: true, bank: { name: secret + 'BANK' } },
      },
    }, (r) => {
      r.identity.is_msp = undefined
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      const bodyText = await page.locator('body').innerText()
      assert.doesNotMatch(bodyText, /SECRET_VALUE_/)
      assert.doesNotMatch(bodyText, /999\s?999\s?999|888\s?888\s?888|777/)
      assert.doesNotMatch(bodyText, /Доступно в тарифе PRO/)
      assert.equal(await page.locator('.pr-mask').count(), 0, 'unknown sections must not render locks/masks')
      assert.equal(await page.locator('.pr-hero__btn--pro').count(), 0, 'no PRO CTA for not connected sources')
      assert.match(await page.locator('[data-testid="egrul-unavailable"]').innerText(), /Источник ЕГРЮЛ недоступен/)

      await clickGroup(page, 'Деятельность')
      const businessText = await page.locator('.pr-tiles__wrapper').innerText()
      assert.match(businessText, /Источник данных о сотрудниках недоступен/)
      assert.match(businessText, /Источник поддержки МСП недоступен/)
      assert.match(businessText, /Источник лицензий или реестров недоступен/)
      assert.doesNotMatch(businessText, /Доступно в тарифе PRO|SECRET_VALUE_/)

      await clickGroup(page, 'Профиль')
      assert.match(await page.locator('.pr-tiles__wrapper').innerText(), /Источник финансовых данных недоступен/)
      assert.match(await page.locator('[data-tile="contacts"]').innerText(), /Источник контактов недоступен/)
      await page.screenshot({ path: `${out}/unknown-states.png`, fullPage: false })
      assert.deepEqual(errors, [])
      return { secretLeaked: false, masks: 0, proCta: 0 }
    } finally { await context.close() }
  })

  await check('4.4-confirmed-empty-vs-unknown', async () => {
    const rep = report({
      egrul: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'egrul', data: { inn: '1643003031', ogrn: '1001601570080' },
      },
      finance: { coverage: 'ok', presence: 'empty', access: 'public', available: true, source: 'bfo', limitation: 'confirmed_empty', data: null },
      licenses: { coverage: 'ok', presence: 'empty', access: 'public', available: true, source: 'licenses', limitation: 'confirmed_empty', data: null },
      headcount: { coverage: 'ok', presence: 'empty', access: 'public', available: true, source: 'sshr', limitation: 'confirmed_empty', data: null },
      msp_support: { coverage: 'ok', presence: 'empty', access: 'public', available: true, source: 'fns_opendata', limitation: 'confirmed_empty', data: null },
      courts: { coverage: 'ok', presence: 'empty', access: 'public', available: true, source: 'kad', limitation: 'confirmed_empty', data: null },
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      const bodyText = await page.locator('body').innerText()
      assert.doesNotMatch(bodyText, /Доступно в тарифе PRO/)
      assert.equal(await page.locator('.pr-mask').count(), 0)
      assert.doesNotMatch(bodyText, /0\s?₽/)
      await clickGroup(page, 'Деятельность')
      const businessText = await page.locator('.pr-tiles__wrapper').innerText()
      assert.match(businessText, /Нет данных о сотрудниках/)
      assert.match(businessText, /Записи о поддержке МСП не найдены/)
      assert.match(businessText, /Лицензии и записи СРО не найдены/)
      assert.doesNotMatch(businessText, /Источник недоступен/)

      await clickGroup(page, 'Профиль')
      assert.match(await page.locator('.pr-tiles__wrapper').innerText(), /Нет данных бухгалтерской отчётности/)
      await clickGroup(page, 'Суды и риски')
      assert.match(await page.locator('[data-tile="arbitr"]').innerText(), /Арбитражных дел не найдено/)
      assert.deepEqual(errors, [])
      return { confirmedEmpty: true }
    } finally { await context.close() }
  })

  await check('4.4-free-vs-full-access-no-leaks', async () => {
    const egrulData = {
      inn: '1643003031', ogrn: '1001601570080', okved: '29.10.5', okvedText: 'Производство автомобилей',
      manager: { name: 'ИВАНОВ ИВАН' }, founders: [{ name: 'ПЕТРОВ ПЁТР', share_percent: 100 }],
    }
    const paidSections = {
      finance: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'bfo', data: { years: [{ year: 2025, revenue: 123456789, profit: 23456789 }] } },
      headcount: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'sshr', data: { year: 2025, count: 555, avg_salary: 77777 } },
      licenses: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'licenses', data: { items: [{ number: 'LIC-SECRET-001', activity: 'Секретная деятельность', authority: 'Орган', status: 'Действует' }] } },
      courts: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'kad', data: { summary: { total: 7, as_defendant: 3, as_plaintiff: 2, as_other: 2, total_amount: 987654321 }, items: [{ case_no: 'А40-СЕКРЕТ-2025', role: 'defendant', amount: 987654321, status: 'В процессе' }] } },
      contacts: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'contacts', data: { phones: ['+7 999 555-44-33'] } },
      msp_support: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'fns_opendata', data: { items: [{ title: 'Секретная мера поддержки' }] } },
    }
    const freeSections = {
      egrul: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'egrul', data: egrulData, public_fields: [{ key: 'okved', label: 'ОКВЭД', value: '29.10.5 — Производство автомобилей' }] },
      ...Object.fromEntries(Object.entries(paidSections).map(([key, section]) => [key, {
        ...section,
        access: 'restricted',
        locked: true,
        data: section.data,
        preview: 'Доступно в тарифе PRO',
        masked_fields: [{ key: 'value', label: 'Значение', value: '░░░' }],
      }])),
    }
    const freeReport = report(freeSections)
    const { context: freeCtx, page: freePage, errors: freeErrors } = await openCard(browser, freeReport)
    try {
      const freeText = await freePage.locator('body').innerText()
      for (const secret of ['123 456 789', '123456789', '555', '77777', 'LIC-SECRET-001', '+7 999 555-44-33', 'Секретная мера поддержки', 'А40-СЕКРЕТ-2025', '987 654 321']) {
        assert.ok(!freeText.includes(secret), `free DOM leaked paid value: ${secret}`)
      }
      assert.match(freeText, /PRO|Доступно в тарифе/)
      const masks = await freePage.locator('.pr-mask, .pc-paywall, .pmf__row--masked').count()
      assert.ok(masks > 0, 'free view must show explicit PRO masks/paywall')
      await clickGroup(freePage, 'Деятельность')
      const freeBusiness = await freePage.locator('.pr-tiles__wrapper').innerText()
      assert.doesNotMatch(freeBusiness, /LIC-SECRET-001|555|77777|Секретная мера поддержки/)
      assert.match(freeBusiness, /PRO/)
      await freePage.screenshot({ path: `${out}/free-access.png`, fullPage: false })
      assert.deepEqual(freeErrors, [])
    } finally { await freeCtx.close() }

    const fullSections = {
      egrul: { coverage: 'ok', presence: 'present', access: 'public', available: true, source: 'egrul', data: egrulData },
      ...paidSections,
    }
    const fullReport = report(fullSections)
    const { context: fullCtx, page: fullPage, errors: fullErrors } = await openCard(browser, fullReport)
    try {
      await clickGroup(fullPage, 'Деятельность')
      const businessText = await fullPage.locator('.pr-tiles__wrapper').innerText()
      assert.match(businessText, /555/)
      assert.match(businessText, /77[\s\u00a0\u202f]?777/)
      assert.match(businessText, /LIC-SECRET-001/)
      assert.match(businessText, /Секретная мера поддержки/)

      const financePanel = await openTab(fullPage, 'finance')
      assert.match(await financePanel.innerText(), /123[\s\u00a0\u202f]?456[\s\u00a0\u202f]?789/)
      const contactsPanel = await openTab(fullPage, 'requisites')
      assert.match(await contactsPanel.innerText(), /\+7 999 555-44-33/)
      const courtsPanel = await openTab(fullPage, 'arbitration')
      assert.match(await courtsPanel.innerText(), /А40-СЕКРЕТ-2025/)
      const licensesPanel = await openTab(fullPage, 'licenses')
      assert.match(await licensesPanel.innerText(), /LIC-SECRET-001/)
      await openTab(fullPage, 'summary')
      await clickGroup(fullPage, 'Владельцы и связи')
      assert.match(await fullPage.locator('[data-tile="founders"]').innerText(), /ПЕТРОВ ПЁТР/)
      assert.deepEqual(fullErrors, [])
      return { freeLeaked: false, fullValuesVisible: true }
    } finally { await fullCtx.close() }
  })

  await check('4.4-free-locked-egrul-unknown-not-false-lock', async () => {
    const rep = report({
      egrul: {
        coverage: 'error', presence: 'unknown', access: 'restricted', locked: true,
        source_available: false,
        data: { founders: [{ name: 'HIDDEN_FOUNDER' }], manager: { name: 'HIDDEN_MANAGER' }, contacts: { phones: ['HIDDEN_PHONE'] } },
      },
      finance: {
        coverage: 'not_connected', presence: 'unknown', access: 'restricted', locked: true,
        data: { years: [{ year: 2025, revenue: 777777777 }] },
      },
    })
    const { context, page } = await openCard(browser, rep)
    try {
      const text = await page.locator('body').innerText()
      assert.doesNotMatch(text, /HIDDEN_FOUNDER|HIDDEN_MANAGER|HIDDEN_PHONE|777\s?777\s?777/)
      assert.doesNotMatch(text, /Доступно в тарифе PRO/)
      assert.equal(await page.locator('.pr-mask').count(), 0)
      assert.match(await page.locator('[data-testid="egrul-unavailable"]').innerText(), /Источник ЕГРЮЛ недоступен/)
      await clickGroup(page, 'Владельцы и связи')
      assert.match(await page.locator('[data-tile="founders"]').innerText(), /Источник недоступен/)
      return { lockShown: false, leaked: false }
    } finally { await context.close() }
  })

  await check('4.2-4.4-ogrn-only-empty-result', async () => {
    const rep = report({
      egrul: {
        coverage: 'ok', presence: 'present', access: 'public', available: true,
        source: 'egrul', data: { ogrn: '1047000159029', okved: '29.10.5', additionalOkved: [] },
      },
    }, (r) => {
      delete r.inn
      delete r.identity.inn
      r.ogrn = '1047000159029'
      r.identity.ogrn = '1047000159029'
    })
    const { context, page, errors } = await openCard(browser, rep)
    try {
      const hero = await page.locator('.pr-hero').innerText()
      assert.match(hero, /ИНН неизвестен\. Проверки по ИНН недоступны\./)
      assert.match(hero, /ОГРН\s*1047000159029/)
      assert.doesNotMatch(hero, /ИНН\s*1047000159029/)
      const text = await page.locator('.rp-report').innerText()
      assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\[object Object\]/)
      assert.doesNotMatch(text, /Учредители:\s*[01]\b/)
      assert.doesNotMatch(text, /999\s?999/)
      await clickGroup(page, 'Владельцы и связи')
      const tile = page.locator('[data-tile="founders"]')
      await tile.waitFor()
      assert.match(await tile.innerText(), /не раскрыты/i)
      assert.equal(await tile.locator('[data-people="founders"]').getAttribute('data-founders-count'), '0')
      assert.equal(await tile.locator('[data-people="managers"]').getAttribute('data-managers-count'), '0')
      assert.deepEqual(errors, [])
      return { noInn: true, foundersUnknown: true }
    } finally { await context.close() }
  })
} finally {
  await browser.close()
}

console.log(JSON.stringify({
  total: results.length,
  passed: results.filter(r => r.passed).length,
  failed: results.filter(r => !r.passed).length,
}, null, 2))
if (results.some(r => !r.passed)) process.exit(1)
