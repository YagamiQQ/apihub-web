import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
const base = process.env.WEB_BASE || 'http://127.0.0.1:3100'
const out = process.env.OUT_DIR || '/tmp/rc-mobile'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const profile = { width: 390, height: 844, latencyMs: 100, downMbps: 4, upMbps: 1, cpu: 4 }
const samples = []
try {
  for (const path of ['/', '/companies', '/party/1643003031', '/pricing', '/monitoring', '/account']) {
    const page = await browser.newPage({ viewport: { width: profile.width, height: profile.height }, isMobile: true, hasTouch: true })
    if (path === '/account') {
      await page.context().addCookies([{ url: base, name: 'accessToken', value: 'lab' }])
      await page.route('**/api/v1/**', r => r.fulfill({ json: r.request().url().endsWith('/account/me')
        ? { id: 1, email: 'lab@example.invalid', emailVerified: true } : { data: [] } }))
    }
    const client = await page.context().newCDPSession(page)
    await client.send('Network.enable')
    await client.send('Network.emulateNetworkConditions', {
      offline: false, latency: profile.latencyMs,
      downloadThroughput: profile.downMbps * 125000, uploadThroughput: profile.upMbps * 125000,
    })
    await client.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
    await page.addInitScript(() => {
      const metrics = window.lab = { cls: 0, lcpMs: null, blockingMsAfterFcp: 0 }
      new PerformanceObserver(list => {
        const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime
        if (fcp) for (const task of list.getEntries()) {
          metrics.blockingMsAfterFcp += Math.max(0, task.startTime + task.duration - Math.max(fcp, task.startTime) - 50)
        }
      }).observe({ type: 'longtask', buffered: true })
      let start = 0, last = 0, sum = 0
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue
          if (!start || e.startTime - last >= 1000 || e.startTime - start >= 5000) {
            start = e.startTime
            sum = 0
          }
          sum += e.value
          last = e.startTime
          metrics.cls = Math.max(metrics.cls, sum)
        }
      }).observe({ type: 'layout-shift', buffered: true })
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          metrics.lcpMs = e.startTime
          metrics.element = e.element?.tagName
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    await page.goto(base + path, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForFunction(() => window.lab.lcpMs && document.querySelector('#__nuxt')?.__vue_app__)
    samples.push({ path, ...await page.evaluate(() => ({
      ...window.lab, requests: performance.getEntriesByType('resource').length,
      jsBytes: performance.getEntriesByType('resource').filter(r => new URL(r.name).pathname.endsWith('.js')).reduce((n,r) => n + r.transferSize,0),
      largest: performance.getEntriesByType('resource').sort((a,b) => b.transferSize-a.transferSize)
        .slice(0,5).map(r => [new URL(r.name).pathname, r.transferSize]),
    })) })
    await page.close()
  }
  await writeFile(`${out}/lab.json`, JSON.stringify({ profile, samples }, null, 2))
  console.table(samples.map(({ largest, ...sample }) => sample))
} finally { await browser.close() }
