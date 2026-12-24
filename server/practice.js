// Personal, loopback-only lesson host. No GitHub control token is returned to a browser.
import http from 'node:http'
import { application } from './app.js'
import { checkService } from './free.js'
import { register, ingest } from './github.js'
import { connect, log, token, hash, enqueue } from './db.js'
import { workers } from './worker.js'
import { lessonTransport } from './status.js'
import { lessonReview } from './lesson.js'

export async function practice({ call, login, name, repoId, branch, dir, port = 4311 }) {
  if (process.env.NODE_ENV === 'production') throw Error('Use live mode in production')
  const remote = await call('')
  if (
    !remote.private ||
    String(remote.id) !== String(repoId) ||
    remote.full_name !== name ||
    branch === remote.default_branch ||
    !branch.startsWith('relay-lab/')
  )
    throw Error('Wrong training repository or branch')
  const origin = 'http://127.0.0.1:' + port
  Object.assign(process.env, {
    ORIGIN: origin,
    WORKERS: '1',
    MODEL_NAME: 'git-lesson-v1',
    GH_WEBHOOK_SECRET: token(),
  })
  delete process.env.PROXY_HOPS
  const db = await connect(null, dir)
  await checkService(db, {})
  const id = String(repoId)
  const config = { id, name, installation: id, branch: remote.default_branch }
  await register(db, config)
  const sid = token()
  const profile = JSON.stringify({ login, practice: branch, repos: [config] })
  await db.all('delete from sessions')
  await db.all("insert into sessions values($1,$2,now()+interval '1 day')", [hash(sid), profile])
  const web = application(db, false)
  const server = http.createServer((req, res) => {
    if (
      req.socket.remoteAddress !== '127.0.0.1' ||
      req.headers.host !== '127.0.0.1:' + port ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] &&
        !['none', 'same-origin'].includes(req.headers['sec-fetch-site']) &&
        !['navigate'].includes(req.headers['sec-fetch-mode'])) ||
      req.url.startsWith('/auth') ||
      req.url.startsWith('/webhooks') ||
      /\/(ruleset|protection|connect)(\?|$)/.test(req.url)
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    req.headers.cookie = 'sid=' + sid
    web(req, res)
  })
  server.listen(port, '127.0.0.1')
  await db.tx((t) => enqueue(t, id))
  const stop = workers(db, async () => lessonTransport(call, branch), lessonReview)
  console.log('Private practice on ' + origin)
  return { db, stop, server }
}
