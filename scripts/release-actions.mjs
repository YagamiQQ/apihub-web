import assert from 'node:assert/strict'
import { glob, readFile, writeFile } from 'node:fs/promises'
import { parse } from '@vue/compiler-sfc'

const actions = {
  retry: 'Повторить выгрузку',
  cancel: 'Отменить выгрузку',
  refresh: 'Обновить статус',
  download: 'Скачать',
  open: 'Открыть карточку',
}

export async function checkReports(page, base, pages, inventory, tests) {
  const csv = 'inn\n7017097811\n'
  const calls = []
  let status
  const row = () => ({
    id:'export-1', company:{name:'Тестовая выгрузка'}, format:'CSV', type:'SELECTION_EXPORT',
    checkDate:'2026-12-01T10:00:00Z', status, retryAvailable:status === 'FAILED',
    cancelAvailable:['QUEUED','READY'].includes(status), downloadAvailable:status === 'READY',
  })
  await page.route('**/api/v1/account/reports**', route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.split('/reports')[1]
    if (!path) return route.fulfill({ json:{ items:[row(), {
      id:'check-1', type:'FREE_CHECK', status:'READY', company:{name:'Пример',inn:'7017097811'},
    }], totalPages:1 } })
    const call = `${req.method()} ${path}`
    calls.push(call)
    if (call === 'GET /export-1/download') return route.fulfill({contentType:'text/csv',body:csv})
    if (call === 'GET /export-1') status = 'READY'
    else if (call === 'POST /export-1/retry') status = 'QUEUED'
    else if (call === 'POST /export-1/cancel') status = 'CANCELLED'
    else return route.fulfill({status:400})
    return route.fulfill({json:row()})
  })
  const path = '/account?tab=reports'
  const article = page.locator('article').filter({hasText:'Тестовая выгрузка'})
  const expectedCalls = ['POST /export-1/retry','GET /export-1','GET /export-1/download']
  for (const mode of ['click','Enter','tap']) {
    status = 'FAILED'
    calls.length = 0
    await page.goto(base + path)
    const press = async id => {
      const el = page.getByRole(id === 'open' ? 'link' : 'button',{name:actions[id],exact:true})
      if (mode === 'Enter') await el.press('Enter')
      else await el[mode]()
    }
    async function state(label, ids) {
      await article.getByRole('heading',{name:`Тестовая выгрузка · ${label}`}).waitFor()
      const controls = page.locator('article').locator('button,a[href],input,select,textarea,summary,[role=button],[tabindex="0"]')
      assert.deepEqual(await controls.allTextContents(), [...ids,'open'].map(id => actions[id]))
      if (mode === 'click') pages[`${path}#${status}`] = await inventory(page)
    }
    await state('Ошибка',['retry'])
    await press('retry')
    await state('В очереди',['cancel','refresh'])
    await press('refresh')
    await state('Готов',['download','cancel'])
    const [download] = await Promise.all([page.waitForEvent('download'),press('download')])
    assert.equal(download.suggestedFilename(),'export-1.csv')
    assert.equal(await readFile(await download.path(),'utf8'),csv)
    for (const accept of [false,true]) {
      let prompted = false
      page.once('dialog', async d => {
        prompted = d.type() === 'confirm' && d.message().includes('Отменить выгрузку')
        await (accept ? d.accept() : d.dismiss())
      })
      await press('cancel')
      assert.ok(prompted)
      if (!accept) {
        await state('Готов',['download','cancel'])
        assert.deepEqual(calls,expectedCalls)
      }
    }
    await state('Отменён',[])
    assert.deepEqual(calls,[...expectedCalls,'POST /export-1/cancel'])
    await press('open')
    await page.waitForURL(base+'/party/7017097811')
    await page.goBack()
    await page.waitForURL(base+path)
    await state('Отменён',[])
    tests.push({mode,ids:Object.keys(actions).map(id => `reports.${id}`),calls:[...calls],
      expected:'FAILED → QUEUED → READY → CSV → dismiss → READY → confirm → CANCELLED → card → Back → CANCELLED'})
  }
}

export async function matchVue(report, out) {
  const rows = []
  const files = ['app.vue']
  for await (const path of glob('{pages,components,layouts}/**/*.vue')) files.push(path)
  for (const file of files.sort()) {
    const { descriptor, errors } = parse(await readFile(file,'utf8'),{filename:file})
    assert.deepEqual(errors,[])
    function walk(node, repeated = false, conditional = false, reportRow = false) {
      if (node.type !== 1) return
      reportRow ||= file === 'components/AccountReports.vue' && node.tag === 'article'
      const attrs = node.props.map(p => p.loc.source).join(' ')
      repeated ||= /\bv-for=/.test(attrs)
      conditional ||= /\bv-(if|else|show)\b/.test(attrs)
      if (/^(a|button|input|textarea|select|summary|NuxtLink|RouterLink|UButton|ULink)$/i.test(node.tag)
        || /@click|v-on:click|role="(button|tab|link|option|menuitem|checkbox)"|tabindex="0"/.test(attrs)) {
        const tag = ({nuxtlink:'a',routerlink:'a',ulink:'a',ubutton:'button'})[node.tag.toLowerCase()] || node.tag
        const literal = attr => node.props.find(p => p.type === 6 && p.name === attr)?.value?.content
        const text = node.children.filter(c => c.type === 2).map(c => c.content).join(' ').trim().replace(/\s+/g,' ')
        const name = literal('aria-label') || text || literal('placeholder') || ''
        const href = literal('to') || literal('href')
        const key = reportRow && Object.keys(actions).find(id => actions[id] === name)
        if (reportRow) assert.ok(key, `Untested report action: ${file}:${node.loc.start.line} ${name}`)
        rows.push({id:key ? `reports.${key}` : `${file}:${node.loc.start.line}:${node.loc.start.column}`,
          file,line:node.loc.start.line,tag,name,href,repeated,conditional})
      }
      node.children.forEach(child => walk(child,repeated,conditional,reportRow))
    }
    descriptor.template?.ast.children.forEach(node => walk(node))
  }
  for (const id of report.tests[0].ids) assert.equal(rows.filter(row => row.id === id).length,1,id)
  const stats = {vue:rows.length,visible:0,hidden:0,uniqueCandidate:0,ambiguous:0,unmatched:0}
  for (const {pages} of Object.values(report.roles)) {
    for (const state of Object.values(pages)) {
      stats.visible += state.count
      stats.hidden += state.hidden
      for (const item of [...state.items,...state.hiddenItems]) {
        const candidates = rows.filter(r => (!item.inReportRow || r.id.startsWith('reports.'))
          && r.tag === item.tag && (r.name || r.href)
          && (!r.name || r.name === item.name) && (!r.href || r.href === item.href))
        if (candidates.length === 1) {
          item.vueCandidate = candidates[0].id
          stats.uniqueCandidate++
        } else if (candidates.length) stats.ambiguous++
        else stats.unmatched++
      }
    }
  }
  await writeFile(`${out}/vue-actions.json`, JSON.stringify(rows,null,2))
  const roles = Object.fromEntries(Object.entries(report.roles).map(([role,{pages,pageErrors}]) =>
    [role,{states:Object.keys(pages).length,visible:Object.values(pages).reduce((n,p)=>n+p.count,0),pageErrors}]))
  const bindings = rows.filter(r => r.id.startsWith('reports.')).map(({id,file,line,name}) => {
    const states = Object.entries(report.roles.user.pages)
      .filter(([,state]) => state.items.some(item => item.inReportRow && item.vueCandidate === id))
      .map(([path]) => path)
    assert.ok(states.length, `Missing DOM binding: ${id}`)
    return {id,file,line,name,states}
  })
  await writeFile(`${out}/actions.json`, JSON.stringify({stats,roles,rights:report.rights,bindings,tests:report.tests},null,2))
}
