// scripts/show-count-fixture.mjs: one true public show count (AEO Tier 1, 17 Nov 2026).
// Derives the tracked and dated counts from the real data (same rules as
// app/shows/page.tsx) and checks lib/show-counts.ts and the public copy agree.
// Run: node scripts/show-count-fixture.mjs   (Node >= 22.18, type stripping)
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const imp = p => import(pathToFileURL(resolve(root, p)).href)
const { DEADLINES_2026 } = await imp('lib/shows-data.ts')
const { PUBLIC_SHOWS, NOT_PUBLIC } = await imp('lib/public-shows.ts')
const { TRACKED_SHOW_COUNT, DATED_SHOW_COUNT } = await imp('lib/show-counts.ts')

let fail = 0, n = 0
const check = (ok, msg) => { n++; if (!ok) { fail++; console.log('FAIL ' + msg) } }

const tracked = DEADLINES_2026.filter(d => !NOT_PUBLIC.has(d.show)).length
const dated = DEADLINES_2026.filter(d => d.confidence === 'verified' && PUBLIC_SHOWS[d.show]).length
check(tracked === TRACKED_SHOW_COUNT, `TRACKED_SHOW_COUNT is ${TRACKED_SHOW_COUNT}, data says ${tracked}`)
check(dated === DATED_SHOW_COUNT, `DATED_SHOW_COUNT is ${DATED_SHOW_COUNT}, data says ${dated}`)

// Every PUBLIC_SHOWS key must name a real row, or /shows silently drops it.
for (const k of Object.keys(PUBLIC_SHOWS)) check(DEADLINES_2026.some(d => d.show === k), `PUBLIC_SHOWS key "${k}" has no DEADLINES_2026 row`)

// No stale "NN+ shows" style count anywhere in public copy.
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : walk(p)) : [p] })
const files = [...walk(resolve(root, 'app')), ...walk(resolve(root, 'components')), resolve(root, 'public/faq.html')]
  .filter(p => /\.(tsx|ts|html)$/.test(p))
for (const f of files) {
  const t = readFileSync(f, 'utf8')
  check(!/\b\d{2}\+\s*(international\s+)?shows\b/i.test(t), `${f.replace(root + '/', '')}: carries a rounded "NN+ shows" count`)
}
const faq = readFileSync(resolve(root, 'public/faq.html'), 'utf8')
check(faq.includes(`${TRACKED_SHOW_COUNT} shows tracked`), `public/faq.html does not say "${TRACKED_SHOW_COUNT} shows tracked"`)
check(faq.includes(`${DATED_SHOW_COUNT} with entry dates`), `public/faq.html does not say "${DATED_SHOW_COUNT} with entry dates"`)

console.log(fail ? `${fail} FAILED of ${n}` : `ALL PASS   ${n} assertions (tracked ${tracked}, dated ${dated})`)
process.exit(fail ? 1 : 0)
