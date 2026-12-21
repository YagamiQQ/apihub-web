// Local isolated RC stack only. Creates disposable accounts via Mailpit.
import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const web = process.env.WEB_BASE || 'http://127.0.0.1:14800'
assert.match(web, /^http:\/\/127\.0\.0\.1:\d+$/)
const mail = 'http://127.0.0.1:18025'
const out = process.env.OUT_DIR || 'design/out/workspace'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const results = []
const password = `A1!${randomUUID()}`
const address = () => `rc-web-${randomUUID()}@example.invalid`
async function code(email) {
  const list = await (await fetch(`${mail}/api/v1/messages?limit=30`)).json()
  const msg = list.messages.find(m => m.To.some(t => t.Address === email))
  assert.ok(msg, 'Mailpit did not receive confirmation')
  const body = await (await fetch(`${mail}/api/v1/message/${msg.ID}`)).json()
  return `${body.Text} ${body.HTML}`.match(/\b\d{6}\b/)[0]
}
async function account() {
  const email = address()
  async function auth(action, data) {
    const r = await fetch(`${web}/api/v1/auth/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    assert.ok(r.ok, `${action}: ${r.status}`)
    return r.json()
  }
  const user = await auth('register', { email, password })
  const { accessToken } = user.accessToken ? user : await auth('verify-email', { email, code: await code(email) })
  assert.ok(accessToken)
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await page.context().addCookies([{ url: web, name: 'accessToken', value: accessToken }])
  page.setDefaultTimeout(6500)
  page.on('dialog', d => d.accept())
  page.on('pageerror', e => console.error(e.message))
  page.on('response', async r => {
    if (r.status() >= 400 && r.url().includes('/api/v1/')) {
      const body = await r.json().catch(() => null)
      console.log(r.status(), new URL(r.url()).pathname, body?.error?.code || body?.code)
    }
  })
  return { page, token: accessToken, email }
}
async function check(name, fn) {
  try {
    await fn()
    results.push({ name, passed: true })
    console.log('PASS', name)
  } catch (e) {
    console.error('FAIL', name, e.message.slice(0,320))
    results.push({ name, passed: false })
    process.exitCode = 1
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2))
}
try {
  const { page: p, token, email: originalEmail } = await account()
  const b = await account()
  const button = name => p.getByRole('button',{name, exact:true})
  const visible = text => p.getByText(text).first().waitFor()
  const shot = async name => {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.locator('.cabinet-panel').screenshot({ path: `${out}/${name}.png` })
  }
  const keys = ['7707083893','1047000159029','7736050003','7704217370']
  await check('import and list',async () => {
    await p.goto(`${web}/account`)
    await p.getByText('Импорт ИНН и ОГРН').tap()
    await p.locator('input[type=file]').setInputFiles({ name: 'rc.csv', mimeType:'text/csv',buffer: Buffer.from(['ИНН', ...keys,keys[0],'bad'].join('\n')) })
    await button('Проверить файл').tap()
    await visible(/Принято: 4 · Повторов: 1 · Ошибок: 1/)
    await shot('import')
    await button('Сохранить как список').tap()
    await visible(/rc.csv · 4/)
  })
  await check('rename, reload, remove',async () => {
    await p.getByText(/rc.csv · 4/).tap()
    await p.getByLabel('Название списка',{exact:true}).fill('Поставщики')
    await button('Переименовать').tap()
    await visible(/Поставщики · 4/)
    await p.reload()
    await p.getByText(/Поставщики · 4/).tap()
    await button(`Убрать ${keys[3]}`).tap()
    await visible(/Поставщики · 3/)
    await shot('list')
  })
  await check('selection fixture → save and export without compare UI',async () => {
    await p.route('**/api/v1/party/selection?*',r => r.fulfill({ json:{success:true,data:{available:true,total:4,limit:20,offset:0,items:keys.map((k,i)=>({name:`Тест ${i}`,inn:k.length===10?k:null,ogrn:k.length===13?k:null}))}} }))
    await p.goto(`${web}/companies`)
    assert.equal(await p.getByText('В сравнение').count(),0)
    assert.equal(await p.locator('.cs-pick input, .cs-compare').count(),0)
    await button('Собрать выборку по фильтрам').tap()
    await visible(/Выборка по фильтрам готова: 4/)
    assert.equal(await p.locator('.cs-list__item input').count(),0)
    await p.getByRole('heading', { name: 'Выгрузка выборки' }).waitFor()
    await p.getByLabel('Название списка',{exact:true}).fill('Выбор')
    await button('Сохранить список').tap()
    await visible(/Сохранено:/)
    await button('Выгрузить выборку').tap()
    await p.locator('.wa--selection').getByText(/Выбрано: 4/).waitFor()
    await button('Скачать файл').waitFor({ timeout: 20000 })
    const [download, file] = await Promise.all([p.waitForEvent('download'),p.waitForResponse(/\/party\/exports\/[^/]+\/download$/),button('Скачать файл').tap()])
    const csv = await readFile(await download.path(),'utf8')
    for (const id of keys) assert.ok(csv.includes(id))
    const denied = await fetch(file.url(),{ headers:{Authorization:`Bearer ${b.token}`} })
    assert.ok([403,404].includes(denied.status),`other owner: ${denied.status}`)
  })
  await check('same owner, new login and desktop context', async () => {
    const auth = await fetch(`${web}/api/v1/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ email:originalEmail,password })})
    const login = await auth.json()
    assert.ok(login.accessToken)
    const desktop = await browser.newPage({viewport:{width:1440,height:900}})
    try {
      await desktop.context().addCookies([{url:web,name:'accessToken',value:login.accessToken}])
      await desktop.goto(`${web}/account`)
      await desktop.getByText(/Поставщики · 3/).waitFor({timeout:8000})
      await desktop.getByText(/Выбор · 4/).click()
      for (const id of keys) await desktop.getByRole('button',{name:`Убрать ${id}`}).waitFor()
      await desktop.getByRole('button',{name:'Повторить поиск'}).click()
      await desktop.getByText(/Сохранённый состав не менялся/).waitFor({timeout:8000})
      await desktop.locator('details[open]').first().screenshot({path:`${out}/desktop.png`})
    } finally { await desktop.close() }
  })
  await check('reports, download, cancel and retry',async () => {
    await p.goto(`${web}/account?tab=reports`)
    await button('Скачать').waitFor()
    await shot('reports')
    await Promise.all([p.waitForEvent('download'),button('Скачать').tap()])
    await button('Отменить выгрузку').tap()
    await button('Повторить выгрузку').tap()
    await visible(/Отчётов: 2/)
  })
  await check('second owner',async () => {
    await b.page.goto(`${web}/account`)
    await b.page.getByText(/Пока нет списков/).waitFor()
    await b.page.goto(`${web}/account?tab=reports`)
    await b.page.getByText(/Отчётов по этим условиям нет/).waitFor()
  })
  await check('live selection, filters and CSV without compare UI',async () => {
    await p.unroute('**/api/v1/party/selection?*')
    const data = p.waitForResponse(r => r.url().includes('/party/selection?'))
    await p.goto(`${web}/companies`)
    const {data:selection} = await (await data).json()
    const ids = selection.items.map(i => i.ogrn || i.inn)
    assert.ok(ids.length >= 3 && ids.length <= 11 && ids.length === selection.total,`requires isolated sample of 3–11, got ${selection.total}`)
    assert.equal(await p.getByText('В сравнение').count(),0)
    assert.equal(await p.locator('.cs-pick input, .cs-compare').count(),0)
    await button('Собрать выборку по фильтрам').tap()
    await visible(`Выборка по фильтрам готова: ${ids.length}`)
    assert.equal(await p.locator('.cs-list__item input').count(),0)
    await p.getByRole('heading', { name: 'Выгрузка выборки' }).waitFor()
    await p.getByLabel('Название списка',{exact:true}).fill('Живой подбор')
    await button('Сохранить список').tap()
    await visible(/Сохранено:/)
    await button('Выгрузить выборку').tap()
    await button('Скачать файл').waitFor({timeout:20000})
    await p.locator('.wa--selection').filter({has:button('Скачать файл')}).screenshot({path:`${out}/export-live.png`})
    const [download] = await Promise.all([p.waitForEvent('download'),button('Скачать файл').tap()])
    const csv = await readFile(await download.path(),'utf8')
    for (const id of ids) assert.ok(csv.includes(id))
    assert.deepEqual([...new Set(csv.match(/\b\d{13}\b/g))].sort(),[...ids].sort())
    await writeFile(`${out}/selection-live.json`,JSON.stringify({total:selection.total,ids,bytes:Buffer.byteLength(csv)},null,2))
  })
  await check('card has no selection export block; list delete with confirmation',async () => {
    await p.goto(`${web}/party/7707083893`)
    await p.locator('.rp-report').waitFor()
    assert.equal(await p.getByText(/Сохранить в список или выгрузить/).count(), 0)
    assert.equal(await p.getByRole('heading', { name: 'Выгрузка выборки' }).count(), 0)
    await p.goto(`${web}/account`)
    const saved = p.getByText(/Выбор · 4/)
    await saved.tap()
    await button('Убрать 1027700132195').waitFor()
    const confirm = p.waitForEvent('dialog')
    await button('Удалить список').tap()
    assert.equal((await confirm).type(),'confirm')
    await saved.waitFor({state:'detached'})
    await p.reload()
    await visible(/Поставщики · 3/)
    assert.equal(await saved.count(),0)
  })
  await check('PAYG invoice, double activation, reload, document and cancel', async () => {
    const profile = { orgName:'ООО «Тест»',inn:'7707083893',kpp:'773601001',contact:'Тест Проверочный',phone:'+7 999 123-45-67',email:originalEmail,address:'Москва, ул. Тестовая, 1' }
    const res = await fetch(`${web}/api/v1/account/billing-profile`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(profile)})
    assert.ok(res.ok, `profile: ${res.status}`)
    let posts = 0
    p.on('request',req => { if (req.url().endsWith('/account/orders') && req.method() === 'POST') posts++ })
    await p.goto(`${web}/pricing?inn=7707083893`)
    await p.waitForFunction(() => document.getElementById('__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false)
    await p.locator('#single button').tap()
    const create = button('Оформить заказ и выставить счёт')
    await create.waitFor()
    assert.match(await p.locator('dialog[open]').innerText(),/15/)
    await create.evaluate(el => {el.click();el.click()})
    await visible(/Заказ оформлен/)
    await p.reload()
    await visible(/Заказ оформлен/)
    assert.equal(posts,1)
    const [download] = await Promise.all([p.waitForEvent('download'),button('Скачать счёт CSV').tap()])
    assert.ok((await readFile(await download.path())).length > 0)
    await p.goto(`${web}/account?tab=billing`)
    await p.getByRole('button',{name:/Отменить заказ/}).tap()
    await visible(/Заказ .* отменён/)
  })
  await check('notifications and personal export',async () => {
    await p.goto(`${web}/account?tab=profile`)
    await button('Отключить уведомления по почте').tap()
    await button('Включить уведомления по почте').waitFor()
    await p.reload()
    await button('Включить уведомления по почте').waitFor()
    const [d] = await Promise.all([p.waitForEvent('download'),button('Скачать свои данные').tap()])
    assert.ok(JSON.parse(await readFile(await d.path(),'utf8')).profile.email)
  })
  await check('change email and invalidate sessions',async () => {
    const email = address()
    await p.getByLabel('Новая почта').fill(email)
    await p.getByLabel('Пароль для смены почты').fill(password)
    await button('Получить код').tap()
    await p.getByLabel('Код из письма').waitFor()
    await p.getByLabel('Код из письма').fill(await code(email))
    await button('Подтвердить смену почты').tap()
    await p.waitForURL(`${web}/`)
    assert.equal((await fetch(`${web}/api/v1/account/me`,{headers:{Authorization:`Bearer ${token}`}})).status,401)
    const response = await fetch(`${web}/api/v1/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ email,password })})
    const login = await response.json()
    assert.ok(login.accessToken)
    await p.context().addCookies([{url:web,name:'accessToken',value:login.accessToken}])
    await p.goto(`${web}/account?tab=profile`)
    await button('Завершить все сеансы').tap()
    await p.waitForURL(`${web}/`)
    assert.equal((await fetch(`${web}/api/v1/account/me`,{headers:{Authorization:`Bearer ${login.accessToken}`}})).status,401)
  })
  await check('close disposable second account',async () => {
    await b.page.goto(`${web}/account?tab=profile`)
    await b.page.getByText('Закрытие аккаунта').tap()
    await b.page.getByLabel('Пароль для закрытия').focus()
    await b.page.getByLabel('Пароль для закрытия').fill(password)
    await b.page.getByRole('button',{name:'Закрыть аккаунт'}).tap()
    await b.page.waitForURL(`${web}/`)
    assert.equal((await fetch(`${web}/api/v1/account/me`,{headers:{Authorization:`Bearer ${b.token}`}})).status,401)
  })
} finally { await browser.close() }
