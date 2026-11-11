#!/usr/bin/env node
/**
 * Screenshots for competitor / own-site design research.
 *
 * Usage:
 *   node scripts/design/screenshots.mjs https://dadata.ru/suggestions/ https://datanewton.ru
 *   BROWSER=chrome node scripts/design/screenshots.mjs https://dadata.ru
 *
 * Env:
 *   BROWSER=chromium|chrome   default chromium
 *   OUT=design/out/screenshots
 *   WIDTHS=1440,1024,390
 */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const urls = process.argv.slice(2)
if (!urls.length) {
  console.error('Usage: node scripts/design/screenshots.mjs <url> [url...]')
  process.exit(2)
}

const outDir = process.env.OUT || 'design/out/screenshots'
const widths = (process.env.WIDTHS || '1440,1024,390').split(',').map(Number)
const browserName = process.env.BROWSER || 'chromium'
const launchOptions = browserName === 'chrome' ? { channel: 'chrome' } : {}
const browser = await chromium.launch(launchOptions)

function slug(url) {
  return url.replace(/^https?:\/\//, '').replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80)
}

await mkdir(outDir, { recursive: true })
for (const url of urls) {
  const page = await browser.newPage()
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1200 })
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(800)
    const file = path.join(outDir, `${slug(url)}-${width}.png`)
    await page.screenshot({ path: file, fullPage: true })
    const meta = await page.evaluate(() => ({
      title: document.title,
      url: location.href,
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }))
    await writeFile(file.replace(/\.png$/, '.json'), JSON.stringify(meta, null, 2))
    console.log(file)
  }
  await page.close()
}
await browser.close()
