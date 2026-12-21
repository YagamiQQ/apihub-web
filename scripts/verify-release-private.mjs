// Isolated browser checks: never send account or operator mutations to a server.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const baseURL = process.env.WEB_BASE || 'http://127.0.0.1:3211'
const out = process.env.OUT_DIR || 'design/out/private'
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
await mkdir(out,{recursive:true})
const browser = await chromium.launch()
const results = []
try {
  for (const width of [320,390,1440]) {
    const page = await browser.newPage({baseURL,viewport:{width,height:900},hasTouch:width<500})
    page.setDefaultTimeout(7500)
    await page.context().addCookies([{url:baseURL,name:'accessToken',value:'fixture'}])
    const errors = []
    const calls = []
    const attempts = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => d.accept())
    await page.route('**/api/v1/**',async route => {
      const req = route.request()
      const url = new URL(req.url())
      const path = url.pathname.slice('/api/v1/'.length)
      const reply = (json,status=200) => route.fulfill({ json,status })
      if (path === 'account/me') return reply({id:1,email:'operator@example.invalid',emailVerified:true})
      if (path === 'operator/me') return reply({permissions:['tasks:retry','status:read','sources:read','audit:read']})
      if (path === 'account/notifications') return reply({emailEnabled:true})
      if (path === 'party/corrections') return reply({success:true,data:{items:[]}})
      if (path === 'operator/tasks/retry') {
        attempts.push(req.postDataJSON())
        return reply({},attempts.length===1 ? 503 : 200)
      }
      if (path === 'account/reports') {
        calls.push(url.searchParams.get('status'))
        return reply({items:[{
          id:'chk-1', company:{inn:'1643003031',name:'Контрольный отчёт'}, type:'PAID_REPORT',
          status:'EXPIRED', checkDate:'2026-10-01T10:00:00Z', newCheckRequired:true,
          price:{amount:15,charged:true}, expiresAt:'2026-11-01T10:00:00Z',
        }], partial:true, totalPages:1, totals:{reports:1,netAmount:15,refundedAmount:0}})
      }
      if (req.method() !== 'GET') errors.push(`Unexpected ${req.method()} ${path}`)
      return reply({},403)
    })
    async function audit(name) {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width)
      await page.addScriptTag({path:axe})
      const issues = await page.evaluate(async () => {
        const {violations,incomplete} = await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
        return {serious:violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>n.target)]),incomplete:incomplete.map(i=>i.id)}
      })
      assert.deepEqual(issues.serious,[])
      assert.deepEqual(errors,[])
      await page.screenshot({path:`${out}/${name}-${width}.png`,fullPage:true})
      results.push({name,width,...issues})
    }
    await page.goto('/account?tab=reports')
    await page.getByText('Контрольный отчёт · Срок хранения истёк').waitFor()
    await page.getByText(/Часть истории недоступна/).waitFor()
    await page.getByLabel('Статус отчёта').selectOption('EXPIRED')
    await page.getByRole('button',{name:'Показать отчёты'}).press('Enter')
    await page.getByText(/Нужна новая проверка/).waitFor()
    assert.deepEqual(calls,[null,'EXPIRED'])
    assert.equal(await page.locator('article button').count(),0)
    await audit('reports-expired')
    await page.goto('/account?tab=profile')
    await page.getByText('Действия с указанием основания').press('Enter')
    const retry = page.getByRole('button',{name:'Повторить задачу'})
    assert.ok(await retry.isDisabled())
    assert.equal(await page.getByRole('button',{name:'Изменить роль'}).count(),0)
    await page.getByLabel(/Код основания/).fill('INC-10')
    await page.getByLabel(/Комментарий без/).fill('Повтор после сбоя')
    await retry.click()
    await page.getByText(/Сервис недоступен/).waitFor()
    await retry.click()
    await page.getByText(/Запрос принят/).waitFor()
    assert.equal(attempts.length,2)
    assert.ok(attempts[0].idempotencyKey)
    assert.deepEqual(attempts[0],attempts[1])
    await audit('operator-retry')
    await page.close()
  }
} finally {
  await writeFile(`${out}/private.json`,JSON.stringify(results,null,2))
  await browser.close()
}
console.log(`${results.length}/6 passed`)
