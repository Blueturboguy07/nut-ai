#!/usr/bin/env node
/**
 * Opens every source link of the Sources page (src/health-sources.ts) and
 * prints one line per link. App Store 1.4.1 (Dec 2026): each citation must
 * have a link that opens.
 *
 *   node apps/mobile/scripts/check-source-urls.mjs        (Node 22.18+ / 24: imports the .ts directly)
 *
 * Result per link:
 *   OK         2xx after redirects
 *   BOT-CHECK  the site answers scripts with a bot check (PubMed 203, cdc.gov 403);
 *              the page opens in Safari and in the in-app browser. Not a failure.
 *   FAIL       anything else (404, 5xx, no DNS, time-out). Exit code 1.
 *
 * Only the response head is read: the body is cancelled at once (one source is
 * a 32 MB PDF).
 */
import { SOURCES } from '../src/health-sources.ts'

const UA =
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

/** Sites that refuse scripted requests with these statuses but open in a browser. */
const BOT_CHECK = new Map([
  ['pubmed.ncbi.nlm.nih.gov', new Set([203, 403])],
  ['www.cdc.gov', new Set([403])],
])

async function check(src) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 60_000)
  try {
    const res = await fetch(src.url, {
      redirect: 'follow',
      signal: ctl.signal,
      headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf;q=0.9,*/*;q=0.8' },
    })
    await res.body?.cancel().catch(() => {})
    const host = new URL(src.url).host
    const finalUrl = res.url && res.url !== src.url ? ` -> ${res.url}` : ''
    if (res.status >= 200 && res.status < 300 && res.status !== 203) {
      return { verdict: 'OK', line: `${res.status} ${src.url}${finalUrl}` }
    }
    if (BOT_CHECK.get(host)?.has(res.status)) {
      return { verdict: 'BOT-CHECK', line: `${res.status} ${src.url} (bot check for scripts; opens in a browser)` }
    }
    return { verdict: 'FAIL', line: `${res.status} ${src.url}${finalUrl}` }
  } catch (e) {
    return { verdict: 'FAIL', line: `ERR ${src.url} ${e?.name === 'AbortError' ? 'time-out after 60 s' : (e?.cause?.code ?? e?.message ?? e)}` }
  } finally {
    clearTimeout(timer)
  }
}

const sources = Object.values(SOURCES)
const results = []
for (let i = 0; i < sources.length; i += 4) {
  const batch = sources.slice(i, i + 4)
  results.push(...(await Promise.all(batch.map(async (s) => ({ id: s.id, ...(await check(s)) })))))
}

for (const r of results) console.log(`${r.verdict.padEnd(9)} ${r.id.padEnd(24)} ${r.line}`)
const count = (v) => results.filter((r) => r.verdict === v).length
console.log(`\n${results.length} links: ${count('OK')} OK, ${count('BOT-CHECK')} BOT-CHECK, ${count('FAIL')} FAIL (${new Date().toISOString()})`)
process.exit(count('FAIL') > 0 ? 1 : 0)
