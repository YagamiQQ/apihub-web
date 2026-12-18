// Local design review only. Supply fixtures to Nitro before SSR, including free mode.
import http from 'node:http'
import { createServer } from './party-mock.mjs'
import { handleSelection } from './selection-mock.mjs'

const party = createServer()
await new Promise(resolve => party.listen(0, '127.0.0.1', resolve))
const demo = await fetch(`http://127.0.0.1:${party.address().port}/api/v1/party/check?inn=7721581040`).then(r => r.json())
party.close()
for (const [port, plan] of [[4091, 'pro'], [4092, 'free']]) {
  http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (url.pathname === '/api/v1/party/selection') {
      const { status, body } = handleSelection(url)
      return send(status, body)
    }
    if (url.pathname.startsWith('/api/v1/dictionaries/')) return send(200, { items: [] })
    req.headers['x-plan'] = plan
    if (url.pathname === '/api/v1/party/check' && plan === 'pro' && url.searchParams.get('inn') === '7721581040') {
        const result = structuredClone(demo)
        const sections = result.data.sections
        const items = [
          { name: 'ООО «Меридиан»', kind: 'Учредитель', share_percent: 60 },
          { name: 'АО «Север»', kind: 'Учредитель', share_percent: 40 },
          { name: 'Анна Петрова', kind: 'Руководитель', role: 'Директор' },
        ]
        sections.relations.data = { total: items.length, items }
        sections.finance.data.years.push(...[154, 82, 115, 93, 70].map((value, i) => ({
          year: 2023 - i, revenue: value * 1e6, profit: (value - 85) * 1e6, expenses: 85e6,
        })))
        return send(200, result)
    }
    party.emit('request', req, res)
  }).listen(port, '127.0.0.1')
}
