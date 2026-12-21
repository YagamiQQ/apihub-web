import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'esbuild'

const fixture = JSON.parse(await readFile('fixtures/party-check-7721581040.json', 'utf8'))
const out = process.env.OUT_DIR || 'design/out/card-extra'
await mkdir(out, { recursive: true })
const bundle = await build({ entryPoints: ['utils/party-people.ts'], bundle: true, write: false, format: 'esm' })
const { partyPeople } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const report = structuredClone(fixture.data)
const egrul = report.sections.egrul.data
const graph = report.sections.links.data
const actual = partyPeople(report)
assert.deepEqual(actual.founders.map(f => f.share), ['50%', '50%'])
assert.deepEqual(actual.founders.map(f => f.amount.replace(/\s/g, '')), ['5000₽', '5000₽'])
delete egrul.manager
delete egrul.founders
assert.deepEqual(partyPeople(report).founders, actual.founders)
const root = graph.nodes[0].id
graph.nodes.push({ entityKey: 'person:test', name: graph.nodes[1].name })
graph.edges.push(
  { fromKey: 'person:test', toKey: root, edgeType: 'FOUNDER_OF', evidence: { sharePercent: 0, shareAmount: '' } },
  { from: 'person:test', to: root, type: 'MANAGER_OF' },
  { from: 'person:test', to: root, type: 'MANAGER_OF' },
  { from: root, to: root, type: 'FOUNDER_OF' },
  { from: root, to: graph.nodes[4].id, type: 'FOUNDER_OF' },
  { from: graph.nodes[4].id, to: graph.nodes[5].id, type: 'FOUNDER_OF' },
)
const people = partyPeople(report)
assert.equal(people.managers.length, 2)
assert.equal(people.founders.length, 3)
assert.equal(people.founders[2].share, '0%')
assert.equal(people.founders[2].amount, '—')
for (const state of [{ locked: true }, { access: 'restricted' }, { presence: 'empty' }, { coverage: 'error' }]) {
  const copy = structuredClone(report)
  Object.assign(copy.sections.links, state)
  assert.deepEqual(partyPeople(copy), { founders: [], managers: [] })
}
await writeFile(`${out}/people.json`, JSON.stringify({
  fixture: 'party-check-7721581040.json', egrulEqualsDirectGraph: true, shares: actual.founders.map(f => [f.share, f.amount]),
  synthetic: { homonyms: true, managers: people.managers.length, founders: people.founders.length,
    zeroShare: people.founders[2].share, blankAmount: people.founders[2].amount, restrictedEmptyErrorExcluded: true },
}, null, 2))
if (process.argv.includes('--unit')) process.exit(0)

const gateway = createServer((req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.url.startsWith('/api/v1/party/check?')) return res.end(JSON.stringify(fixture))
  res.writeHead(404).end('{}')
})
gateway.listen(0, '127.0.0.1')
await once(gateway, 'listening')
const port = '43729'
const base = `http://127.0.0.1:${port}`
const url = `${base}/party/${fixture.data.inn}`
const server = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: { ...process.env, NITRO_PORT: port, NITRO_HOST: '127.0.0.1', NUXT_GATEWAY_BASE: `http://127.0.0.1:${gateway.address().port}` },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Nitro exited') })])
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  let requests = 0
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.origin !== base) return route.abort()
    if (u.pathname === '/api/v1/party/graph/entity') {
      if (++requests === 1) return route.fulfill({ status: 503, json: { message: 'INTERNAL_SENTINEL' } })
      const key = u.searchParams.get('key')
      return route.fulfill({ json: { data: { key, entity: { key, manualReview: true }, ...fixture.data.sections.links.data, truncated: true } } })
    }
    return route.continue()
  })
  const open = async (id, target = id) => {
    await page.goto(`${url}?tab=${id}`, { waitUntil: 'domcontentloaded' })
    const panel = page.locator(`#panel-${target}`)
    await panel.waitFor()
    return panel
  }
  const panel = await open('relations')
  await panel.locator('.prl-table').waitFor()
  assert.match(await panel.innerText(), /Глубина поиска: 2/)
  assert.match(await panel.innerText(), /К компании/)
  assert.match(await panel.innerText(), /От компании/)
  await panel.locator('.pp').getByText('Вперёд').click()
  assert.equal(await panel.locator('tbody tr').count(), 3)
  await panel.getByTestId('relations-kind-filter').selectOption({ label: 'Учредитель' })
  assert.equal(await panel.locator('tbody tr').count(), 2)
  await panel.locator('g[data-entity-key^="person:"]').first().press('Enter')
  const dialog = page.getByTestId('entity-drawer')
  await dialog.getByText('Повторить').waitFor()
  assert.doesNotMatch(await dialog.innerText(), /INTERNAL_SENTINEL/)
  await dialog.getByText('Повторить').click()
  await dialog.locator('a[href^="/party/"]').first().waitFor()
  assert.match(await dialog.innerText(), /Достигнут лимит источника/)
  assert.match(await dialog.innerText(), /Совпадение требует проверки/)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await panel.getByTestId('relations-kind-filter').selectOption('all')
  await panel.locator('button[data-entity-key^="address:"]').first().click()
  await dialog.getByText('Компании по адресу', { exact: true }).waitFor()
  await dialog.locator('a[href^="/party/"]').first().waitFor()
  await page.keyboard.press('Escape')
  assert.equal(requests, 3)
  const tabs = {}
  for (const id of 'summary finance relations arbitration courts-general trademarks leasing facts founders reliability sanctions taxes fssp history requisites activities egrul changes documents procurement inspections licenses branches pledges bankruptcy'.split(' ')) {
    const tab = await open(id)
    const text = await tab.innerText()
    assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\[object Object\]|NaN/)
    if (id === 'founders') assert.equal((text.match(/50%/g) || []).length, 2)
    tabs[id] = { label: (await page.locator(`[data-tab="${id}"]`).first().textContent())?.trim(),
      heading: (await tab.locator('h2,h3').allTextContents())[0]?.trim(), chars: text.length }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await tab.waitFor()
    console.log(id)
  }
  const aliases = { graph: 'relations', links: 'relations', contracts: 'procurement', rnp: 'procurement', fns_licenses: 'licenses', zalogi: 'pledges',
    pledge: 'pledges', export: 'documents', courts: 'arbitration', events: 'history', risks: 'reliability', enforcement: 'fssp' }
  for (const [id, target] of Object.entries(aliases)) await open(id, target)
  await page.goBack()
  await page.locator('#panel-reliability').waitFor()
  const summary = await open('summary')
  const groups = summary.locator('.summary-groups button')
  const buttons = summary.locator('.full-finance:visible, .pr-see:visible, .pr-ci__all-link:visible, [data-testid="okved-total"]:visible, .pr-outline-link__btn:visible')
  const navigation = {}
  assert.equal(await groups.count(), 5)
  for (let i = 0; i < 5; i++) {
    const group = groups.nth(i)
    await group.click()
    assert.doesNotMatch(await summary.innerText(), /Организация не включена в реестр иностранных агентов|Проверить наличие решений о блокировке|Подробнее о лицензиях и СРО/)
    const label = await group.innerText()
    navigation[label] = []
    const count = await buttons.count()
    for (let j = 0; j < count; j++) {
      await group.click()
      const button = buttons.nth(j)
      const name = await button.innerText()
      await button.click()
      await page.waitForURL(u => u.searchParams.get('tab') !== 'summary')
      const target = new URL(page.url()).searchParams.get('tab')
      assert.ok(tabs[target])
      await page.locator(`#panel-${target}`).waitFor()
      navigation[label].push({ name, target })
      await page.goBack()
      await summary.waitFor()
    }
  }
  assert.deepEqual(errors, [])
  await writeFile(`${out}/browser.json`, JSON.stringify({ fixture: fixture.data.inn, browser: browser.version(),
    graph: { directRows: 8, filteredFounders: 2, keyboardRetryAndAddress: true, requests },
    deepLinksAndReload: tabs, aliases, back: 'reliability', navigation, errors }, null, 2))
} finally {
  await browser?.close()
  server.kill()
  gateway.close()
}
