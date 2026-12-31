import { fail } from './db.js'
import { installationRequests } from './github-limits.js'
import { appClient } from './github.js'

// A free multi-customer service must never inherit a classroom, staging or
// paid database. Bind the first startup to a particular application and host.
export async function checkService(db, env) {
  await db.tx(async (t) => {
    await t.all('select pg_advisory_xact_lock(731249, 0)')
    const row = await t.one('select app_id,origin from free_service where singleton')
    const free = env.RELAY_PUBLIC_FREE === 'true'
    if (row) {
      if (!free || row.app_id !== env.GH_APP_ID || row.origin !== env.ORIGIN)
        throw Error('This database belongs to a different public free service')
      return
    }
    if (!free) return
    const prior = await t.one(`select 1 where to_regclass('relay_registration') is not null
      or exists(select 1 from repos) or exists(select 1 from sessions)
      or exists(select 1 from login_attempts) or exists(select 1 from subscriptions)
      or exists(select 1 from workspace_history) or exists(select 1 from deliveries)`)
    if (prior) throw Error('Use a fresh dedicated database for public free access')
    await t.all('insert into free_service(singleton,app_id,origin) values(true,$1,$2)', [
      env.GH_APP_ID,
      env.ORIGIN,
    ])
  })
}

// Check with an installation token scoped to this repository. Never store
// a user's OAuth token. Cache only reads and never hold a DB lock over HTTP.
export function permissionGate(db, client = appClient, clock = Date.now) {
  const reads = new Map()
  return async (req) => {
    const { repo, user, sessionId } = req
    const key = JSON.stringify([sessionId, repo.id, repo.installation, repo.role])
    const read = req.method === 'GET'
    if (read && reads.get(key) > clock()) return
    reads.delete(key)
    const deny = async () => {
      await db.all('delete from sessions where id=$1', [sessionId])
      fail(403, 'GitHub access changed. Sign in again to refresh your permissions.')
    }
    if (
      !['admin', 'reviewer'].includes(repo.role) ||
      !user.userId ||
      !user.login ||
      !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(repo.name) ||
      !/^\d+$/.test(repo.id) ||
      !/^\d+$/.test(repo.installation)
    )
      return deny()
    let access, remote
    const connecting = req.path === '/connect' && req.method === 'POST'
    try {
      const call = installationRequests(db, repo, await client(repo))
      if (connecting) remote = await call('')
      access = await call('/collaborators/' + encodeURIComponent(user.login) + '/permission')
    } catch (error) {
      if (error.http === 404 || (error.http === 403 && !error.after)) return deny()
      throw Object.assign(Error('Permission check unavailable'), {
        status: 503,
        code: 'RELAY_PERMISSION_UNAVAILABLE',
      })
    }
    if (
      String(access?.user?.id) !== user.userId ||
      !(access?.permission === 'admin' || (repo.role === 'reviewer' && access?.permission === 'write'))
    )
      return deny()
    if (connecting) {
      if (
        String(remote?.id) !== repo.id ||
        remote.full_name?.toLowerCase() !== repo.name.toLowerCase() ||
        remote.archived ||
        remote.disabled
      )
        return deny()
      if (!remote.default_branch) fail(409, 'Add a first commit on GitHub, then refresh access.')
      if (remote.has_issues === false)
        fail(409, 'Enable GitHub Issues for this repository so agents can reserve a task.')
      req.repo = { ...repo, name: remote.full_name, branch: remote.default_branch }
    }
    if (read) {
      if (reads.size >= 2048) reads.delete(reads.keys().next().value)
      reads.set(key, clock() + 60000)
    }
  }
}
