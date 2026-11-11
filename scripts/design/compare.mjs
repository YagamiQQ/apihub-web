#!/usr/bin/env node
/**
 * Pixel comparison of two screenshots.
 *
 * Usage:
 *   node scripts/design/compare.mjs before.png after.png [diff.png]
 *
 * Env:
 *   THRESHOLD=0.1  max allowed share of changed pixels (0..1)
 */
import { readFile, writeFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

const [beforePath, afterPath, diffPath = 'design/out/diff.png'] = process.argv.slice(2)
if (!beforePath || !afterPath) {
  console.error('Usage: node scripts/design/compare.mjs <before.png> <after.png> [diff.png]')
  process.exit(2)
}

const before = PNG.sync.read(await readFile(beforePath))
const after = PNG.sync.read(await readFile(afterPath))
const width = Math.min(before.width, after.width)
const height = Math.min(before.height, after.height)
const a = new PNG({ width, height })
const b = new PNG({ width, height })
PNG.bitblt(before, a, 0, 0, width, height, 0, 0)
PNG.bitblt(after, b, 0, 0, width, height, 0, 0)

const diff = new PNG({ width, height })
const changed = pixelmatch(a.data, b.data, diff.data, width, height, { threshold: 0.1 })
const ratio = changed / (width * height)
await writeFile(diffPath, PNG.sync.write(diff))
console.log(JSON.stringify({ before: beforePath, after: afterPath, width, height, changed, ratio, diff: diffPath }, null, 2))
const max = Number(process.env.THRESHOLD || '0.1')
if (ratio > max) process.exit(1)
