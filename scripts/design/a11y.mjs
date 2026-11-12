#!/usr/bin/env node
/**
 * Accessibility audit with axe-core.
 *
 * Usage:
 *   node scripts/design/a11y.mjs https://dadata.ru/suggestions/
 *   BROWSER=chrome WIDTH=390 node scripts/design/a11y.mjs http://localhost:3000
 *
 * Exit code 1 when serious/critical violations are found.
 */
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')
const url = process.argv[2]
if (!url) {
  console.error('Usage: node scripts/design/a11y.mjs <url>')
  process.exit(2)
}

const outDir = process.env.OUT || 'design/out/a11y'
const browserName = process.env.BROWSER || 'chromium'
const browser = await chromium.launch(browserName === 'chrome' ? { channel: 'chrome' } : {})
let page
try {
  const width = Number(process.env.WIDTH || 1440)
  page = await browser.newPage({ viewport: { width, height: 1200 } })
  // audit the settled layout: entrance animations must not skew contrast
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // domcontentloaded: analytics/long-polling must not block the audit.
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(500)
  await page.addScriptTag({ content: axeSource })
  const result = await Promise.race([
    page.evaluate(async () => await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })),
    new Promise((_, reject) => setTimeout(() => reject(new Error('axe timeout after 60s')), 60000)),
  ])
  await mkdir(outDir, { recursive: true })
  const name = url.replace(/^https?:\/\//, '').replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80)
  const suffix = process.env.WIDTH ? `-${width}` : ''
  const file = path.join(outDir, `${name}${suffix}.json`)
  await writeFile(file, JSON.stringify(result, null, 2))
  const blockers = result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
  for (const v of blockers) {
    console.log(`${v.impact}: ${v.id} — ${v.help} (${v.nodes.length})`)
  }
  console.log(`${file} | violations=${result.violations.length}, serious/critical=${blockers.length}`)
  if (blockers.length) process.exitCode = 1
} finally {
  await browser.close()
}
