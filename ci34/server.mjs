// node server.mjs <log> <photo folder>: the made-up Google (8791), and the photos and marks (8792).
import fs from 'node:fs'
import http from 'node:http'
import { listen, start } from './fake-ai.mjs'
const [log, photos] = process.argv.slice(2)
let marked = 0
const write = (o) => fs.appendFileSync(log, JSON.stringify({ at: Date.now(), afterMarkMs: marked ? Date.now() - marked : null, ...o }) + '\n')
listen(write)
await start(8791)
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (u.pathname.endsWith('.jpg')) { const b = fs.readFileSync(photos + u.pathname); res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': b.length }); return res.end(b) }
  if (u.pathname === '/mark') { marked = Date.now(); write({ mark: u.searchParams.get('case'), photo: u.searchParams.get('photo'), fileKB: Math.round(u.searchParams.get('file') / 1024) }) }
  else if (u.pathname === '/error') write({ error: decodeURIComponent(u.search) })
  res.writeHead(u.pathname === '/mark' ? 200 : 404); res.end('{}')
}).listen(8792, '127.0.0.1', () => write({ ready: true }))
