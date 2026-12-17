import { createPrivateKey, createHmac, timingSafeEqual } from 'node:crypto'
import { SignJWT } from 'jose'
import { enqueue, fail, log } from './db.js'
const env = process.env
export function signature(raw, sig, secret) {
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'))
  const actual = Buffer.from(sig || '')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
export async function github(token, path, method = 'GET', body) {
  const res = await fetch('https://api.github.com' + path, {
    method,
    headers: {
      authorization: 'Bearer ' + token,
      accept: 'application/vnd.github+json',
      'user-agent': 'relay-gate',
      'content-type': 'application/json',
      'x-github-api-version': '2026-03-10',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) {
    const reset = Number(res.headers.get('x-ratelimit-reset'))
    const after =
      Number(res.headers.get('retry-after')) ||
      (res.headers.get('x-ratelimit-remaining') === '0' ? reset - Date.now() / 1000 : 0)
    throw Object.assign(new Error('GitHub HTTP ' + res.status), { http: res.status, after })
  }
  return res.status === 204 ? null : res.json()
}
export async function pages(call, path, key, max = 30) {
  const result = []
  for (let i = 1; i <= max; i++) {
    const value = await call(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + i)
    const rows = key ? value[key] : value
    result.push(...rows)
    if (rows.length < 100) return result
  }
  throw new Error('Pagination safety limit reached')
}
export async function appClient(repo) {
  const now = Math.floor(Date.now() / 1000)
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(env.GH_APP_ID)
    .setIssuedAt(now - 30)
    .setExpirationTime(now + 540)
    .sign(createPrivateKey(env.GH_PRIVATE_KEY.replace(/\\n/g, '\n')))
  const { token } = await github(
    jwt,
    '/app/installations/' + repo.installation + '/access_tokens',
    'POST',
    { repository_ids: [Number(repo.id)] },
  )
  return (path, ...args) => github(token, '/repos/' + repo.name + path, ...args)
}
export async function signIn(code) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GH_CLIENT_ID,
      client_secret: env.GH_CLIENT_SECRET,
      code,
      redirect_uri: env.ORIGIN + '/auth/callback',
    }),
    signal: AbortSignal.timeout(15000),
  })
  const { access_token } = await res.json()
  if (!access_token) fail(401, 'GitHub sign-in failed')
  const get = (path) => github(access_token, path)
  const { login, id: userId } = await get('/user')
  if (env.RELAY_OWNER_ID && String(userId) !== env.RELAY_OWNER_ID)
    fail(403, 'Only the configured GitHub owner may access this pilot')
  const repos = []
  for (const installation of await pages(get, '/user/installations', 'installations')) {
    if (installation.suspended_at) continue
    for (const r of await pages(
      get,
      '/user/installations/' + installation.id + '/repositories',
      'repositories',
    )) {
      if (env.RELAY_REPO_ID && String(r.id) !== env.RELAY_REPO_ID) continue
      if ((r.permissions?.admin || r.owner?.id === userId) && !r.archived)
        repos.push({
          id: String(r.id),
          name: r.full_name,
          branch: r.default_branch,
          installation: String(installation.id),
        })
    }
  }
  return { login, repos }
}
export async function register(db, r) {
  const repo = await db.one(
    `insert into repos(id,name,branch,installation) values($1,$2,$3,$4)
 on conflict(id) do update set name=excluded.name,branch=excluded.branch,installation=excluded.installation,disabled=false
 returning *`,
    [r.id, r.name, r.branch, r.installation],
  )
  return repo
}
export async function ingest(db, event, delivery, p) {
  if (!delivery || delivery.length > 100) fail(400, 'Missing delivery ID')
  if (
    !(await db.one('insert into deliveries(id) values($1) on conflict do nothing returning id', [
      delivery,
    ]))
  )
    return 'duplicate'
  const installation = String(p.installation?.id)
  if (!/^\d+$/.test(installation)) return 'ignored'
  if (event === 'installation' || event === 'installation_repositories') {
    const removed = p.repositories_removed?.map((r) => String(r.id)) || []
    if (['deleted', 'suspend'].includes(p.action) || removed.length) {
      const repos = await db.all(
        'update repos set disabled=true,version=version+1 where installation=$1 and ($2 or id=any($3::text[])) returning id',
        [installation, !removed.length, removed],
      )
      for (const repo of repos) {
        await db.all('delete from jobs where repo=$1', [repo.id])
        await db.all('update agents set revoked=true,secret=null where repo=$1', [repo.id])
        await db.all('update leases set released=now() where repo=$1 and released is null', [repo.id])
        await db.all("delete from sessions where profile->'repos' @> $1::jsonb", [
          JSON.stringify([{ id: repo.id }]),
        ])
      }
    }
    return 'installation'
  }
  if (!p.repository || !['pull_request', 'issues', 'merge_group', 'check_run', 'push'].includes(event))
    return 'ignored'
  if (
    event === 'check_run' &&
    (p.action !== 'rerequested' || String(p.check_run?.app?.id) !== env.GH_APP_ID)
  )
    return 'ignored'
  if (event === 'push' && p.ref !== 'refs/heads/' + p.repository.default_branch) return 'ignored'
  if (
    event === 'issues' &&
    !['closed', 'edited', 'reopened', 'deleted', 'transferred'].includes(p.action)
  )
    return 'ignored'
  if (
    event === 'pull_request' &&
    ![
      'opened',
      'synchronize',
      'reopened',
      'edited',
      'closed',
      'ready_for_review',
      'converted_to_draft',
      'enqueued',
      'dequeued',
    ].includes(p.action)
  )
    return 'ignored'
  const id = String(p.repository.id)
  // Only review repositories explicitly connected by an administrator.
  const repo = await db.one(
    'select * from repos where id=$1 and installation=$2 and not disabled for update',
    [id, installation],
  )
  if (!repo) return 'unconnected'
  await db.all('update repos set name=$2,branch=$3 where id=$1', [
    id,
    p.repository.full_name,
    p.repository.default_branch,
  ])
  if (event === 'merge_group') {
    const group = p.merge_group
    if (p.action === 'destroyed')
      await db.all('delete from jobs where repo=$1 and target=$2', [id, group.head_sha])
    else if (p.action === 'checks_requested') await enqueue(db, id, group.head_sha, group)
  } else {
    if (event === 'pull_request' && p.action === 'closed') {
      await db.all(
        `update leases set released=now() where repo=$1 and branch=$2 and released is null
    and $3=$1`,
        [id, p.pull_request.head.ref, String(p.pull_request.head.repo?.id)],
      )
      await log(
        db,
        id,
        p.pull_request.merged ? 'merged' : 'closed',
        'PR #' + p.number + (p.pull_request.merged ? ' merged' : ' closed'),
      )
    }
    await enqueue(db, id, 'sync', { force: event === 'check_run' })
  }
  return 'accepted'
}
