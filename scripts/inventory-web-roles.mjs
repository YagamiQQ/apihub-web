#!/usr/bin/env node
/** 14.1 role-based DOM action inventory (guest, user, payer, expired, operator/admin). */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const base = (process.env.WEB_BASE || 'http://127.0.0.1:3100').replace(/\/$/, '')
const out = process.env.OUT_DIR || '/tmp/release-inventory'
await mkdir(out, { recursive: true })
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const wait = async page => {
  await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
  await page.waitForLoadState('load')
  await page.waitForTimeout(120)
}
const inventory = async page => page.evaluate(() => {
  const visible = el => {
    if (el.closest('details:not([open])') && el.localName !== 'summary') return false
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkVisibilityCSS: true })) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const els = [...document.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]')]
  const hidden = els.filter(el => el.closest('dialog:not([open])') || !visible(el))
  const shown = els.filter(el => !hidden.includes(el))
  const items = shown.map(el => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute('role') || el.getAttribute('type') || (el.tagName === 'A' ? 'link' : ''),
    name: (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.labels?.[0]?.innerText || el.innerText || el.getAttribute('title') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 90),
    href: el.getAttribute('href') || undefined,
    disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
  }))
  const unnamed = items.filter(i => !i.name && !['input', 'select', 'textarea'].includes(i.tag))
  return {
    count: items.length,
    hidden: hidden.length,
    unnamed: unnamed.map(i => `${i.tag}:${i.type}`),
    byTag: items.reduce((acc, i) => { acc[i.tag] = (acc[i.tag] || 0) + 1; return acc }, {}),
    items,
  }
})
const harness = { free: false }
async function attachCommon(page, role) {
  const permissions = {
    support: ['sources:read','corrections:manage','notifications:manage'],
    supply: ['sources:read','tasks:retry'],
    finance: ['orders:reconcile','orders:refund'],
    admin: ['sources:read','corrections:manage','notifications:manage','orders:reconcile','orders:refund','tasks:retry','roles:assign'],
  }
  await page.route('**/api/v1/operator/me', route => json(route, { permissions: permissions[role] ? ['status:read','audit:read',...permissions[role]] : [] }))
  await page.route('**/api/v1/party/lists', route => json(route, { success:true,data:[] }))
  await page.route('**/api/v1/account/reports*', route => json(route, { items:[],totalPages:0 }))
  await page.route('**/api/v1/account/notifications', route => json(route, { emailEnabled:true }))
  const me = role === 'admin'
    ? { id: 9, email: 'rc-admin@local.test', balance: 0, emailVerified: true, admin: true }
    : role === 'expired'
      ? { id: 2, email: 'expired@example.invalid', balance: 0, emailVerified: false }
      : { id: 1, email: 'user@example.invalid', balance: role === 'payer' ? 2500 : 0, emailVerified: true }
  await page.route('**/api/v1/account/me', route => json(route, me))
  await page.route('**/api/v1/account/suggest-subscription', route => {
    if (role === 'expired') return json(route, { message: 'forbidden' }, 403)
    if (role === 'payer') return json(route, { plan: 'FREE', checkProPlan: 'PRO_START', checkProLimit: 100, checkProUsed: 5, checkProRemaining: 95, validUntil: '2026-12-31T00:00:00' })
    return json(route, { plan: 'FREE', checkProPlan: 'NONE' })
  })
  await page.route('**/api/v1/account/orders', route => json(route, { orders: role === 'payer' ? [{ orderId: 'o1', invoiceNumber: 'INV-1', sku: 'start', period: 'MONTHLY', checks: 100, totalAmount: 990, status: 'PAID', createdAt: '2026-12-19T10:00:00' }] : [] }))
  await page.route('**/api/v1/account/documents', route => json(route, { documents: role === 'payer' ? [{ documentId: 'd1', title: 'Чек', number: 'PAY-1', createdAt: '2026-12-19T10:00:00', amount: 990, filename: 'receipt.csv' }] : [] }))
  await page.route('**/api/v1/account/operations**', route => {
    if (role === 'expired') return json(route, { message: 'forbidden' }, 403)
    return json(route, { items: role === 'payer' ? [{ id: 1, mobile: { company: 'ООО Тест', date: '2026-12-19T10:00:00', amount: 15, status: 'SUCCESS' } }] : [], page: 0, totalPages: role === 'payer' ? 1 : 0, totalElements: role === 'payer' ? 1 : 0, from: '2026-12-01T00:00', to: '2026-12-21T00:00', totals: { operations: role === 'payer' ? 1 : 0, chargedAmount: role === 'payer' ? 15 : 0, refundedAmount: 0, netAmount: role === 'payer' ? 15 : 0 } })
  })
  await page.route('**/api/v1/account/billing-profile**', route => json(route, { configured: role === 'payer', ...(role === 'payer' ? { requisites: { orgName: 'ООО Тест', inn: '7707083893', kpp: '773601001', contact: 'Иван', phone: '+7 999 123-45-67', email: 'a@b.ru', address: 'Москва' } } : {}) }))
  await page.route('**/api/v1/party/monitoring', route => role === 'expired' ? json(route, { message: 'forbidden' }, 403) : json(route, { success: true, data: role === 'payer' ? [{ id: 's1', inn: '1643003031', name: 'АО Тест', active: true }] : [] }))
  await page.route('**/api/v1/party/corrections**', route => json(route, { success: true, data: { items: role === 'payer' ? [{ id: 'c1', field: 'address', status: 'RECEIVED', basis: 'Выписка', createdAt: '2026-12-19T10:00:00' }] : [], journal: [] } }))
  await page.route('**/api/v1/admin/partycheck/corrections', route => json(route, { success: true, data: { items: role === 'admin' ? [{ id: 'corr-1', inn: '7707083893', field: 'address', basis: 'Выписка', status: 'RECEIVED', createdAt: '2026-12-19T10:00:00' }] : [], journal: [] } }))
  await page.route('**/api/monitoring/health', route => json(route, role === 'admin'
    ? { overallStatus: 'UP', servicesUp: 1, servicesTotal: 1, services: { egrul: { name: 'egrul', displayName: 'ЕГРЮЛ', status: 'UP', lastChecked: '2026-12-20T10:00:00Z', uptimePercent: 99.9, lifetimeUptimePercent: 99.9, totalDownHuman: '0s', totalMonitoredHuman: '1d', responseTimeMs: 12, totalChecks: 10, downChecks: 0, totalDownMs: 0, totalMonitoredMs: 86400000 } } }
    : { status: 'UP', checked: '2026-12-20T10:00:00Z' }))
}
const browser = await chromium.launch()
const report = { generatedAt: new Date().toISOString(), base, roles: {} }
try {
  for (const [role, routes, withCookie] of [
    ['guest', ['/', '/companies', '/party/1643003031', '/pricing', '/faq', '/legal', '/status', '/monitoring'], false],
    ['user', ['/account?tab=companies', '/account?tab=reports', '/account?tab=billing', '/account?tab=profile', '/monitoring'], true],
    ['payer', ['/account?tab=companies', '/account?tab=billing', '/monitoring'], true],
    ['expired', ['/account?tab=companies', '/account?tab=billing', '/monitoring'], true],
    ['admin', ['/status', '/account?tab=profile'], true],
    ['support', ['/account?tab=profile'], true],
    ['supply', ['/account?tab=profile'], true],
    ['finance', ['/account?tab=profile'], true],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    if (withCookie) await ctx.addCookies([{ url: base, name: 'accessToken', value: `inv-${role}` }])
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    if (role !== 'guest') await attachCommon(page, role)
    const pages = {}
    for (const path of routes) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await wait(page)
      if (path.startsWith('/party/')) await page.locator('.rp-report').waitFor()
      if (path.startsWith('/companies')) await page.locator('.cs-list__item').first().waitFor()
      if (['admin','support','supply','finance'].includes(role) && path.includes('profile')) {
        await page.getByText('Действия с указанием основания').tap()
        for (const [label,roles] of [['Изменить роль',['admin']],['Повторить задачу',['admin','supply']],['Сверка заказов',['finance','admin']],['Ошибки доставки',['support','admin']]]) {
          if (await page.getByRole('button',{name:label,exact:true}).isVisible() !== roles.includes(role)) throw new Error(`${role}: ${label}`)
        }
        await page.screenshot({path:`${out}/${role}.png`,fullPage:true})
      }
      pages[path] = await inventory(page)
    }
    if (role === 'admin') {
      await page.goto(`${base}/account?tab=profile`, { waitUntil: 'domcontentloaded' })
      await wait(page)
      const link = page.getByRole('link', { name: 'Администрирование обращений' })
      if (await link.count()) {
        await link.click()
        await page.waitForFunction(() => location.pathname === '/admin/corrections')
        await page.getByRole('button', { name: /№ corr-1/ }).waitFor()
        pages['/admin/corrections'] = await inventory(page)
      }
    }
    report.roles[role] = {
      pages,
      pageErrors: errors,
    }
    await ctx.close()
  }
  await writeFile(`${out}/dom-inventory.json`, JSON.stringify(report, null, 2))
  if (Object.values(report.roles).some(role => role.pageErrors.length || Object.values(role.pages).some(p => p.unnamed.length))) process.exitCode = 1
  console.log(JSON.stringify(Object.fromEntries(Object.entries(report.roles).map(([r, v]) => [r, { pages: Object.keys(v.pages).length, actions: Object.values(v.pages).reduce((s, p) => s + p.count, 0), unnamed: Object.values(v.pages).reduce((s, p) => s + p.unnamed.length, 0), pageErrors: v.pageErrors.length }])), null, 2))
} finally {
  await browser.close()
}
