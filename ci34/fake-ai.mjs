// A made-up AI company in the Google dialect. The case is the first part of the key: x-goog-api-key "case:<name>".
import http from 'node:http'
const num = (c, p, b, f) => ({ calories_kcal: c, protein_g: p, carbs_g: b, fat_g: f, fiber_g: null, sodium_mg: null })
export const meal = JSON.stringify({
  schema_version: '1.0.0', is_food: true, refusal_reason: null,
  items: [{
    name: 'Nasi goreng', canonical_food_key: 'rice, fried', qualitative_size: 'medium', brand: null, food_form: 'piled', weight_basis: 'as_served',
    model_gram_estimate: 300, identification_confidence: 0.8, portion_confidence: 0.5, uncertainty_reason: 'none', visible_reference_objects: [],
    container: null, cooking_method_cues: [], is_beverage: false, beverage_category: null, legible_label_text: null, stated_assumptions: [],
    clarifying_questions: [], fallback_macros_at_estimate: num(510, 14, 62, 22),
  }],
  meal_overall: { identification_confidence: 0.8, portion_confidence: 0.5, assumptions: [], clarifying_questions: [] },
})
const ok = (parts) => JSON.stringify({ candidates: [{ content: { parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: 900 } })
const quota = (id, value, delay) => JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED',
  message: `You exceeded your current quota, please check your plan and billing details. For more information on this error, head over to: https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: ${value}, model: gemini-flash-lite\nPlease retry in ${delay}.`,
  details: [
    { '@type': 'type.googleapis.com/google.rpc.Help', links: [{ description: 'Learn more about Gemini API quotas', url: 'https://ai.google.dev/gemini-api/docs/rate-limits' }] },
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: id, quotaDimensions: { location: 'global', model: 'gemini-flash-lite' }, quotaValue: value }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay },
  ] } })
let onCall = null
export const listen = (f) => { onCall = f }
function size(b) {
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`
    i += 2 + b.readUInt16BE(i + 2)
  }
  return '?'
}
export const calls = []
export function start(port = 0, host = '127.0.0.1') {
  const srv = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('error', () => undefined)
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      const name = String(req.headers['x-goog-api-key'] ?? '').replace(/^case:/, '').split('-')[0]
      const n = calls.filter((c) => c.name === name).length + 1
      const parsed = JSON.parse(body.toString() || '{}')
      const parts = parsed.contents?.[0]?.parts ?? []
      const call = { name, n, at: Date.now(), bytes: body.length, photos: parts.filter((p) => p.inline_data).length, text: parts.map((p) => p.text ?? '').join('') }
      calls.push(call)
      const jpg = parts.filter((p) => p.inline_data).map((p) => Buffer.from(p.inline_data.data, 'base64'))[0]
      onCall?.({ case: name, n, requestKB: Math.round(body.length / 1024), photo: jpg ? size(jpg) : null, photoKB: jpg ? Math.round(jpg.length / 1024) : 0, eats: (/eat[\s\S]{0,400}/i.exec((call.text.match(/<user_context>[\s\S]*?<\/user_context>/g) ?? []).join(' | ')) ?? [''])[0].slice(0, 200) })
      res.on('close', () => { if (!res.writableEnded) { call.hungUpAfterS = Math.round((Date.now() - call.at) / 1000); onCall?.({ case: name, n, hungUpAfterS: call.hungUpAfterS }) } })
      const send = (status, text, headers = {}) => { if (!res.destroyed) { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(text) } }
      const good = () => send(200, ok([{ text: meal }]))
      if (name === 'slow60') return setTimeout(good, 60_000)
      if (name === 'never') return
      if (name === 'minute') return n === 1 ? send(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '15', '36.5s')) : good()
      if (name === 'day') return send(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '500', '41s'))
      if (name === 'zero') return send(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '0', '41s'))
      if (name === 'busy') return send(503, JSON.stringify({ error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }))
      if (name === 'cut') return setTimeout(() => req.socket.destroy(), 2_000)
      if (name === 'close' && n === 1) return setTimeout(() => req.socket.destroy(), 10_000)
      if (name === 'garbage') return setTimeout(() => send(200, ok([{ text: 'Sorry, here is the meal: rice' }])), 100_000)
      if (name === 'twoparts') return send(200, ok([{ text: meal.slice(0, 200) }, { text: meal.slice(200) }]))
      good()
    })
  })
  return new Promise((r) => srv.listen(port, host, () => r({ srv, port: srv.address().port })))
}
