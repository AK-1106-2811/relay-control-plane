import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const types = {
  '/': 'text/html',
  '/style.css': 'text/css',
  '/app.mjs': 'text/javascript',
  '/scenarios.mjs': 'text/javascript',
  '/language.mjs': 'text/javascript',
  '/assurance.mjs': 'text/javascript',
}
createServer(async (req, res) => {
  if (req.method !== 'GET' || !Object.hasOwn(types, req.url)) return res.writeHead(404).end()
  const path = req.url === '/' ? 'index.html' : req.url.slice(1)
  try {
    const body = await readFile(new URL(path, import.meta.url))
    res
      .writeHead(200, {
        'Content-Type': types[req.url] + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; connect-src 'none'; object-src 'none'; frame-ancestors 'none'",
      })
      .end(body)
  } catch {
    res.writeHead(500).end()
  }
}).listen(4388, '127.0.0.1', () => console.log('RELAY Commerce Assurance at http://127.0.0.1:4388/'))
