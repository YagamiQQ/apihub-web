#!/usr/bin/env node
/**
 * Extract design tokens from a live page: CSS custom properties, typography,
 * key colors and component metrics.
 *
 * Usage:
 *   node scripts/design/tokens.mjs https://dadata.ru/suggestions/
 *   BROWSER=chrome node scripts/design/tokens.mjs http://localhost:3000
 */
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const url = process.argv[2]
if (!url) {
  console.error('Usage: node scripts/design/tokens.mjs <url>')
  process.exit(2)
}

const outDir = process.env.OUT || 'design/out/tokens'
const browserName = process.env.BROWSER || 'chromium'
const browser = await chromium.launch(browserName === 'chrome' ? { channel: 'chrome' } : {})
const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } })
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
await page.waitForTimeout(500)

const data = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement)
  const custom = {}
  for (const name of Array.from(root)) {
    if (name.startsWith('--')) custom[name] = root.getPropertyValue(name).trim()
  }

  const pick = (selector) => {
    const el = document.querySelector(selector)
    if (!el) return null
    const s = getComputedStyle(el)
    return {
      selector,
      fontFamily: s.fontFamily,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      lineHeight: s.lineHeight,
      color: s.color,
      background: s.backgroundColor,
      borderRadius: s.borderRadius,
      padding: s.padding,
      margin: s.margin,
    }
  }

  const colorCount = new Map()
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el)
    for (const v of [s.color, s.backgroundColor, s.borderColor]) {
      if (v && v !== 'rgba(0, 0, 0, 0)') colorCount.set(v, (colorCount.get(v) || 0) + 1)
    }
  }
  const colors = [...colorCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)

  return {
    url: location.href,
    title: document.title,
    fonts: [...document.fonts].map(f => ({ family: f.family, weight: f.weight, style: f.style })),
    customProperties: custom,
    keyElements: ['body', 'h1', 'h2', 'p', 'a', 'button', 'header', 'footer'].map(pick),
    colors,
    viewport: { width: innerWidth, height: innerHeight },
    scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
  }
})

await mkdir(outDir, { recursive: true })
const name = url.replace(/^https?:\/\//, '').replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80)
const file = path.join(outDir, `${name}.json`)
await writeFile(file, JSON.stringify(data, null, 2))
console.log(file)
await browser.close()
