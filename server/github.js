import { createPrivateKey, createHmac, timingSafeEqual, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { enqueue, fail, log } from './db.js'
import { handoff } from './leases.js'
import { issuePlan } from './intents.js'
import { githubDelay } from './github-limits.js'
const env = process.env
export function signature(raw, sig, secret) {
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'))
  const actual = Buffer.from(sig || '')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
export async function github(token, path, method = 'GET', body) {
  const res = await fetch('https://api.github.com' + path, {
    method,
    redirect: 'error',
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
    const after = await githubDelay(res)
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
export async function appIdentity() {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(env.GH_APP_ID)
    .setIssuedAt(now - 30)
    .setExpirationTime(now + 540)
    .sign(createPrivateKey(env.GH_PRIVATE_KEY.replace(/\\n/g, '\n')))
}
async function issueToken(repo) {
  const jwt = await appIdentity()
  return github(jwt, '/app/installations/' + repo.installation + '/access_tokens', 'POST', {
    repository_ids: [Number(repo.id)],
  })
}

// Scope credentials to one installation and repository, including concurrent requests.
// Refresh before expiry even if a worker keeps the same client for a long job.
export function installationClients(issue = issueToken, request = github, clock = Date.now) {
  const entries = new Map()
  const key = (repo) => JSON.stringify([env.GH_APP_ID, String(repo.installation), String(repo.id)])
  function entry(repo) {
    const id = key(repo)
    const current = entries.get(id)
    if (current && current.until > clock()) return current
    if (entries.size >= 512) entries.delete(entries.keys().next().value)
    const next = { until: Infinity }
    entries.set(id, next)
    next.value = Promise.resolve()
      .then(() => issue(repo))
      .then(({ token, expires_at }) => {
        const expires = Date.parse(expires_at)
        if (!token || !Number.isFinite(expires) || expires <= clock())
          throw Error('Invalid installation credential')
        next.until = expires - 300000
        return token
      })
      .catch((error) => {
        if (entries.get(id) === next) entries.delete(id)
        throw error
      })
    return next
  }
  const client =
    async (repo) =>
    async (path, ...args) => {
      const current = entry(repo)
      const token = await current.value
      try {
        return await request(token, '/repos/' + repo.name + path, ...args)
      } catch (error) {
        if (error.http === 401 && entries.get(key(repo)) === current) entries.delete(key(repo))
        // Avoid replaying a write. The job retry will use a fresh token.
        throw error
      }
    }
  client.invalidate = (repo) => entries.delete(key(repo))
  return client
}
export const appClient = installationClients()
export function repositoryRole(r, userId) {
  if (r.archived || !userId) return null
  if (r.permissions?.admin === true || r.owner?.id === userId) return 'admin'
  return r.permissions?.push === true ? 'reviewer' : null
}
export function isStagingReviewer(userId) {
  return (
    env.MODE === 'staging' &&
    !env.PRACTICE_BRANCH &&
    !!env.RELAY_OWNER_ID &&
    !!env.RELAY_REPO_ID &&
    !!env.RELAY_STAGING_REVIEWER_ID &&
    userId === env.RELAY_STAGING_REVIEWER_ID &&
    userId !== env.RELAY_OWNER_ID
  )
}
export async function signIn(code, verifier) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    redirect: 'error',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: env.GH_CLIENT_ID,
      client_secret: env.GH_CLIENT_SECRET,
      code,
      code_verifier: verifier,
      redirect_uri: env.ORIGIN + '/auth/callback',
    }),
    signal: AbortSignal.timeout(15000),
  })
  const { access_token } = await res.json()
  if (!res.ok || typeof access_token !== 'string' || !access_token) fail(401, 'GitHub sign-in failed')
  const get = (path) => github(access_token, path)
  const { login, id: userId } = await get('/user')
  if (!Number.isSafeInteger(userId) || userId < 1 || typeof login !== 'string' || !login)
    fail(401, 'Invalid GitHub profile')
  const invited = isStagingReviewer(String(userId))
  if (env.RELAY_OWNER_ID && String(userId) !== env.RELAY_OWNER_ID && !invited)
    fail(403, 'This GitHub account is not invited')
  const repos = []
  const installations = await pages(get, '/user/installations', 'installations')
  for (const installation of installations) {
    if (installation.suspended_at) continue
    for (const r of await pages(
      get,
      '/user/installations/' + installation.id + '/repositories',
      'repositories',
    )) {
      if (env.RELAY_REPO_ID && String(r.id) !== env.RELAY_REPO_ID) continue
      const role = repositoryRole(r, userId)
      if (role && (role === 'admin' || !env.RELAY_OWNER_ID || invited))
        repos.push({
          role: invited ? 'reviewer' : role,
          id: String(r.id),
          name: r.full_name,
          branch: r.default_branch,
          installation: String(installation.id),
        })
    }
  }
  if (invited && repos.length !== 1) fail(403, 'Reviewer access unavailable')
  return {
    login,
    userId: String(userId),
    repos,
    ...(invited && { stagingReviewer: true }),
    ...(env.RELAY_PUBLIC_FREE === 'true' && {
      installationState: !installations.length
        ? 'missing'
        : installations.every((i) => i.suspended_at)
          ? 'suspended'
          : 'present',
    }),
  }
}
// Serialize session creation and revocation for one GitHub identity across replicas.
export async function lockIdentity(db, userId) {
  await db.all('select pg_advisory_xact_lock(731247, hashtext($1))', [userId])
}
export async function revokeSessions(db, userId) {
  await lockIdentity(db, userId)
  await db.all(
    `insert into session_revocations(user_id,revoked_at) values($1,clock_timestamp())
    on conflict(user_id) do update set revoked_at=excluded.revoked_at`,
    [userId],
  )
  await db.all("delete from sessions where profile->>'userId'=$1", [userId])
}
// Order by lock key across installations. Shared sign-ins can run together.
// Registration and removal take exclusive locks before locking repositories.
async function lockInstallations(db, ids, shared = false) {
  const lock = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock'
  await db.all(
    `select ${lock}(731248, k) from
      (select distinct hashtext(id) as k from unnest($1::text[]) as i(id) order by k) ordered`,
    [ids],
  )
}
export async function checkLoginGrants(db, repos, started) {
  if (!repos.length) return
  await lockInstallations(db, [...new Set(repos.map((r) => r.installation))], true)
  // Use a separate statement so we see removals committed while waiting.
  const revoked = await db.one(
    `select 1 from jsonb_to_recordset($1::jsonb) as r(installation text,id text)
     join installation_revocations v on v.installation=r.installation and v.repo in ('',r.id)
     where v.revoked_at >= $2::timestamptz limit 1`,
    [JSON.stringify(repos.map(({ installation, id }) => ({ installation, id }))), started],
  )
  if (revoked) fail(401, 'GitHub access changed. Sign in again.')
}
async function invalidateSessions(db, installation, ids = null) {
  if (!installation) return
  await db.all(
    `insert into installation_revocations(installation,repo,revoked_at)
      select $1,id,clock_timestamp() from unnest($2::text[]) as removed(id)
      on conflict(installation,repo) do update set revoked_at=excluded.revoked_at`,
    [installation, ids ?? ['']],
  )
  await db.all(
    `delete from sessions where exists (
       select 1 from jsonb_to_recordset(profile->'repos') as r(installation text,id text)
       where r.installation=$1 and ($2::text[] is null or r.id=any($2)))`,
    [installation, ids],
  )
}

async function disconnect(db, repo) {
  appClient.invalidate(repo)
  const args = [repo.id]
  await db.all(
    `update repos set disabled=true,disconnected_at=coalesce(disconnected_at,now()),
    verifier=null,provider_id=null,team_reviews=false,independent_review=false,mixed=false,ready_only=false,version=version+1 where id=$1`,
    args,
  )
  await db.all('update agents set revoked=true,secret=null where repo=$1', args)
  await db.all('update leases set released=now() where repo=$1 and released is null', args)
  await db.all('delete from issue_plans where repo=$1', args)
  await db.all('delete from watch_reports where repo=$1', args)
  await db.all('delete from controlled_runs where repo=$1', args)
  // Archive once, before maintenance can expire the disconnected team's history.
  // Never copy job payloads, cache data or agent credentials into the archive.
  const archive = randomUUID()
  for (const table of [
    'leases',
    'agents',
    'pulls',
    'events',
    'rules',
    'holds',
    'strikes',
    'attestations',
    'change_requests',
  ]) {
    await db.all(
      `insert into workspace_history(archive_id,repo,installation,disconnected_at,kind,item)
      select $3,r.id,r.installation,r.disconnected_at,$2,to_jsonb(h)-'secret' from repos r
      join ${table} h on h.repo=r.id where r.id=$1 and r.disabled`,
      [repo.id, table, archive],
    )
  }
  for (const table of [
    'jobs',
    'waitlist',
    'reviews',
    'pulls',
    'events',
    'rules',
    'holds',
    'strikes',
    'attestations',
    'change_requests',
    'leases',
    'agents',
  ])
    await db.all(`delete from ${table} where repo=$1`, args)
}

export async function register(db, r, session) {
  if (db.tx) return db.tx((t) => register(t, r, session))
  const prior = await db.one('select installation from repos where id=$1', [r.id])
  const ids = [r.installation, prior?.installation].filter(Boolean)
  await lockInstallations(db, ids)
  const args = [r.id, r.name, r.branch, r.installation]
  await db.all(
    'insert into repos(id,name,branch,installation) values($1,$2,$3,$4) on conflict(id) do nothing',
    args,
  )
  const current = await db.one('select * from repos where id=$1 for update', [r.id])
  if (current.installation && !ids.includes(current.installation))
    fail(409, 'Installation changed. Sign in again.')
  if (session && !(await db.one('select 1 from sessions where id=$1 and expires>now()', [session])))
    fail(401, 'Your GitHub access changed. Sign in again.')
  if (current.disabled || current.installation !== r.installation) {
    // A new installation can arrive before GitHub delivers the old uninstall.
    if (current.installation !== r.installation)
      await invalidateSessions(db, current.installation, [r.id])
    if (!current.disconnected_at) await disconnect(db, current)
    await db.all(
      `update repos set ttl=60,paused=false,managed_only=false,model_limit=null,created=now(),synced=null,
      disconnected_at=null where id=$1`,
      [r.id],
    )
  }
  return db.one(
    `update repos set name=$2,branch=$3,installation=$4,disabled=false where id=$1 returning *`,
    args,
  )
}
export async function ingest(db, event, delivery, p) {
  if (!delivery || delivery.length > 100) fail(400, 'Missing delivery ID')
  if (
    !(await db.one('insert into deliveries(id) values($1) on conflict do nothing returning id', [
      delivery,
    ]))
  )
    return 'duplicate'
  // This event applies to an individual GitHub user and has no installation ID.
  if (event === 'github_app_authorization') {
    const id = p.sender?.id
    if (p.action !== 'revoked' || !Number.isSafeInteger(id) || id < 1) return 'ignored'
    await revokeSessions(db, String(id))
    return 'revoked'
  }
  const installation = String(p.installation?.id)
  if (!/^\d+$/.test(installation)) return 'ignored'
  if (event === 'installation' || event === 'installation_repositories') {
    const removed = [...new Set(p.repositories_removed?.map((r) => String(r.id)))]
    if (['deleted', 'suspend'].includes(p.action) || removed.length) {
      const all = ['deleted', 'suspend'].includes(p.action)
      await lockInstallations(db, [installation])
      const repos = await db.all(
        'select id,installation from repos where installation=$1 and ($2 or id=any($3::text[])) and not disabled order by id for update',
        [installation, all, removed],
      )
      for (const repo of repos) await disconnect(db, repo)
      await invalidateSessions(db, installation, all ? null : removed)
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
    !['opened', 'closed', 'edited', 'reopened', 'deleted', 'transferred'].includes(p.action)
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
  if (
    event === 'issues' &&
    Number.isSafeInteger(p.issue?.number) &&
    p.issue.number > 0 &&
    p.issue.number <= 2147483647 &&
    Number.isFinite(Date.parse(p.issue.updated_at))
  ) {
    const inferred =
      ['opened', 'edited', 'reopened'].includes(p.action) && p.issue.state === 'open'
        ? issuePlan(p.issue.title)
        : undefined
    // Keep a short-lived tombstone so a delayed delivery cannot restore an older title.
    await db.all(
      `insert into issue_plans(repo,issue,changed,claims) values($1,$2,$3,$4)
      on conflict(repo,issue) do update set changed=excluded.changed,claims=excluded.claims,at=now()
      where issue_plans.changed < excluded.changed or
        (issue_plans.changed = excluded.changed and excluded.claims is null)`,
      [id, p.issue.number, p.issue.updated_at, inferred ? JSON.stringify(inferred) : null],
    )
    if (p.action === 'opened') return 'accepted'
  }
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
      await db.all('delete from attestations where repo=$1 and num=$2', [id, p.number])
      await db.all('delete from change_requests where repo=$1 and num=$2', [id, p.number])
      await db.all(
        `update leases set released=now() where repo=$1 and branch=$2 and released is null
    and $3=$1`,
        [id, p.pull_request.head.ref, String(p.pull_request.head.repo?.id)],
      )
      await handoff(db, id)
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
