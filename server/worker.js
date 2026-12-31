import { randomUUID } from 'node:crypto'
import { managedMatch } from './drafts.js'
import { recordReview } from './conflicts.js'
import { log, hash, enqueue } from './db.js'
import { appClient, pages } from './github.js'
import { installationRequests } from './github-limits.js'
import { preflight, fingerprint } from './verify.js'
import { loadPatch, prepare, plan, review } from './review.js'
import { coreVerdict, engine, humanVerdict, localReview, provider } from './core.js'
import { subscription } from './meter.js'

import { checkName as name } from './protection.js'
const title = {
  Verified: 'Verified',
  Overlap: 'Semantic overlap',
  'Spec drift': 'Issue requirements incomplete',
  Blocked: 'Review blocked',
  'Needs review': 'Manual review needed',
  'Changes requested': 'Reviewer requested changes',
  Error: 'Verifier unavailable',
  Verifying: 'Checking changes',
}
const start = (call, sha) => call('/check-runs', 'POST', { name, head_sha: sha, status: 'in_progress' })
// A fork may be readable even when its commit cannot accept a check. Keep its
// patch in all comparisons without losing the other checks in this sync.
async function publish(x, action) {
  try {
    return await action()
  } catch (error) {
    if (!x.fork || error.after > 0 || ![403, 404, 422].includes(error.http)) throw error
    return null
  }
}
const unpublished = {
  status: 'Error',
  signable: false,
  reason:
    'GitHub rejected the check on this fork. Check App permissions and commit availability, then use Recheck all.',
}
const finish = (call, id, status, detail) =>
  call('/check-runs/' + id, 'PATCH', {
    status: 'completed',
    conclusion: status === 'Verified' ? 'success' : 'failure',
    output: {
      title: title[status],
      ...(detail.annotations?.length ? { annotations: detail.annotations } : {}),
      summary: [
        ...(detail.warnings || []),
        detail.reason,
        ...(detail.conflicts || []).map((p) => `#${p.number} · ${p.relation} — ${p.evidence}`),
      ]
        .join('\n\n')
        .slice(0, 12000)
        .replace(/[<>@]/g, ' '),
    },
  })
export async function claim(db) {
  return db.one(
    `update jobs j set owner=$1,until_time=now()+interval '150 seconds'
 from (select repo,target from jobs pending where due<=now() and (owner is null or until_time<now())
   and not exists (select 1 from repos r join github_limits g on g.installation=r.installation
     where r.id=pending.repo and g.retry_at>now())
   order by due for update skip locked limit 1) q
 where j.repo=q.repo and j.target=q.target returning j.*`,
    [randomUUID()],
  )
}
async function guard(db, j, repo) {
  const row = await db.one(
    `update jobs set until_time=now()+interval '150 seconds' where repo=$1 and target=$2 and revision=$3 and owner=$4
 and exists(select 1 from repos where id=$1 and version=$5 and not disabled) returning target`,
    [j.repo, j.target, j.revision, j.owner, repo.version],
  )
  if (!row) throw Object.assign(new Error('Newer work arrived'), { stale: true })
}
// External calls can outlive a job, its installation or its review policy.
// Recheck under the same locks as the write, in webhook order (repo, then job).
// Never keep either lock while waiting for GitHub or the model.
function commitWork(db, j, repo, write) {
  return db.tx(async (t) => {
    await t.one('select id from repos where id=$1 for update', [repo.id])
    await guard(t, j, repo)
    return write(t)
  })
}
export async function settle(db, j, error) {
  await db.tx(async (t) => {
    const row = await t.one('select * from jobs where repo=$1 and target=$2 and owner=$3 for update', [
      j.repo,
      j.target,
      j.owner,
    ])
    if (!row) return
    const args = [j.repo, j.target]
    if (row.revision !== j.revision || error?.stale) {
      await t.all(
        "update jobs set owner=null,due=now()+interval '1 second' where repo=$1 and target=$2",
        args,
      )
    } else if (!error) await t.all('delete from jobs where repo=$1 and target=$2', args)
    else {
      const delay = Math.max(
        error.after || 0,
        Math.min(1800, 10 * 2 ** Math.min(9, j.attempts)) + Math.random() * 5,
      )
      const msg =
        /^(GitHub|Verifier) HTTP \d+$/.test(error.message) ||
        ['Daily model limit reached', 'AI period limit reached'].includes(error.message)
          ? error.message
          : 'Unable to finish verification'
      await t.all(
        `update jobs set attempts=attempts+1,owner=null,error=$3,due=now()+$4*interval '1 second' where repo=$1 and target=$2`,
        [...args, msg, delay],
      )
      if (!j.attempts) await log(t, j.repo, 'error', msg + '. Retrying automatically.')
    }
  })
}
async function persist(db, r, x, status, detail) {
  const { pr, lease } = x
  await db.all(
    `insert into pulls(repo,num,sha,title,branch,issue,agent,status,detail) values($1,$2,$3,$4,$5,$6,$7,$8,$9)
 on conflict(repo,num) do update set sha=excluded.sha,title=excluded.title,branch=excluded.branch,issue=excluded.issue,
 agent=excluded.agent,status=excluded.status,detail=excluded.detail,updated=now()`,
    [
      r.id,
      pr.number,
      pr.head.sha,
      pr.title,
      x.fork ? (pr.head.repo?.id || 'deleted') + ':' + pr.head.ref : pr.head.ref,
      lease?.issue,
      lease?.name || pr.user?.login || 'GitHub',
      status,
      JSON.stringify(detail),
    ],
  )
  if (status !== 'Verifying')
    await log(
      db,
      r.id,
      status === 'Verified' ? 'verified' : 'blocked',
      `#${pr.number} · ${status} · ` +
        (detail.conflicts?.length
          ? `#${detail.conflicts[0].number} · ${detail.conflicts[0].evidence}`
          : detail.warnings?.[0] || pr.title),
    )
}
const same = (a, b) =>
  a.number === b.number &&
  a.head.repo?.id === b.head.repo?.id &&
  a.user?.id === b.user?.id &&
  a.head.sha === b.head.sha &&
  a.base.sha === b.base.sha &&
  a.base.ref === b.base.ref &&
  a.head.ref === b.head.ref &&
  a.title === b.title &&
  a.body === b.body &&
  a.draft === b.draft
async function load(db, repo, call, j) {
  const open = await pages(call, '/pulls?state=open&sort=created&direction=asc')
  const prior = await db.all('select * from pulls where repo=$1', [repo.id])
  const holds = await db.all('select * from holds where repo=$1', [repo.id])
  const requests = await db.all('select * from change_requests where repo=$1', [repo.id])
  const all = []
  for (const item of open) {
    await guard(db, j, repo)
    const pr = await call('/pulls/' + item.number)
    if (!same(pr, item) || pr.state !== 'open')
      throw Object.assign(new Error('PR changed'), { stale: true })
    const old = prior.find((x) => x.num === pr.number)
    // A ref in a different repository can have the same name as a local lease.
    const fork = pr.head.repo?.id !== pr.base.repo.id
    const lease = fork
      ? null
      : await db.one(
          `select l.*,a.name,r.state as run_state,r.expected,r.base,(l.released is null and l.expires>clock_timestamp()) active
  from leases l join agents a on a.id=l.agent left join controlled_runs r on r.lease=l.id where l.repo=$1 and l.branch=$2 and not a.revoked`,
          [repo.id, pr.head.ref],
        )
    let authorized =
      !!lease && (lease.active || (old?.sha === pr.head.sha && old.detail.proof === lease.id))
    if (repo.managed_only && !lease?.controlled) authorized = false
    if (authorized && lease.controlled) authorized = await managedMatch(call, pr, lease)
    // Reserved assignments never become ordinary contributions after expiry,
    // revocation or a branch rename. The author type is not a trust boundary.
    const reserved = Boolean(
      lease || old?.detail.reserved || old?.detail.proof || /^relay\//i.test(pr.head.ref),
    )
    const contribution = Boolean(!repo.managed_only && repo.mixed && !reserved)
    let issue
    if (lease) {
      try {
        issue = await call('/issues/' + lease.issue)
      } catch (e) {
        if (e.http !== 404) throw e
      }
    }
    const patch = await loadPatch(call, pr, () => guard(db, j, repo))
    // The base branch tip can match even when the patches start at different
    // ancestors. Compare immutable commits only for opt-in section edits.
    let mergeBase
    if (lease?.section && authorized && patch.complete && open.length > 1) {
      try {
        const comparison = await call('/compare/' + pr.base.sha + '...' + pr.head.sha + '?per_page=1')
        const sha = comparison?.merge_base_commit?.sha
        if (typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha)) mergeBase = sha
      } catch (e) {
        if (e.after || ![404, 422].includes(e.http)) throw e
      }
    }
    all.push(
      prepare({
        pr,
        mergeBase,
        lease,
        authorized,
        fork,
        reserved,
        contribution,
        issue,
        old,
        ...patch,
        hold: holds.find(
          (h) =>
            h.num === pr.number ||
            (lease && h.issue === lease.issue && open.some((item) => item.number === h.num)),
        ),
        request: requests.find((r) => r.num === pr.number && r.sha === pr.head.sha),
      }),
    )
  }
  return all
}
async function assertHeads(call, all) {
  const latest = await pages(call, '/pulls?state=open&sort=created&direction=asc')
  if (latest.length !== all.length || all.some((x, i) => !same(x.pr, latest[i])))
    throw Object.assign(new Error('PR set changed'), { stale: true })
}
async function assertIssue(call, x) {
  if (x.contribution) return
  // A maintainer can edit the acceptance criteria during a slow review.
  const issue = await call('/issues/' + x.lease.issue)
  if (
    issue.state !== 'open' ||
    issue.pull_request ||
    issue.number !== x.issue.number ||
    issue.title !== x.issue.title ||
    issue.body !== x.issue.body
  )
    throw Object.assign(new Error('Issue changed'), { stale: true })
}
function scopeFor(x, all, mode, readyOnly) {
  // Drafts still have a failing check and participate in shared-SHA checks.
  // The same comparison set is used at review time and in the merge queue.
  const peers = all.filter((peer) => peer !== x && !(readyOnly && peer.pr.draft === true))
  if (mode === 'model') {
    const local = plan(x, peers, true)
    const remote = plan(
      x,
      peers.filter((p) => p.authorized),
    )
    // Bind the gate to every peer. A provider only receives reserved revisions.
    return { ...local, remote, digest: fingerprint([local.digest, remote.digest]) }
  }
  return plan(x, peers, mode === 'core' || mode === 'contribution')
}
function assessment(x, all, repo, model) {
  const block = preflight(x, all)
  const mode = x.contribution ? 'contribution' : model && !repo.verifier ? 'custom' : engine(repo)
  const scope = scopeFor(x, all, mode, repo.ready_only)
  const digest = fingerprint([
    // Re-evaluate old approvals with the new behavior and test evidence.
    'gate-v4',
    repo.id,
    repo.installation,
    mode,
    repo.provider_id,
    repo.team_reviews,
    repo.mixed,
    ...(repo.ready_only ? ['compare-when-ready'] : []),
    mode === 'model' ? repo.plan?.active : null,
    x.reserved,
    x.pr.user?.id,
    block,
    x.lease?.id,
    scope.digest,
    ...(x.old?.detail.reviewRound ? [x.old.detail.reviewRound] : []),
    ...(repo.independent_review ? ['independent-review'] : []),
    ...(x.request ? [x.request.id] : []),
  ])
  return { block, scope, digest, mode }
}

async function verifyChange(db, j, repo, x, assessment, model) {
  const { scope, digest, mode } = assessment
  let warnings
  if (mode === 'core' || mode === 'contribution') return coreVerdict(db, repo, x, scope, digest)
  if (mode === 'model') {
    if (!repo.provider_id || repo.provider_id !== provider()?.id)
      return {
        status: 'Needs review',
        reason:
          'The AI provider changed or is unavailable. Select a provider or local review in Settings.',
      }
    // Exact conflicts can be reported without sending any code to a provider.
    const local = localReview(x, scope.peers)
    if (local.conflicts) return local
    warnings = local.warnings
    if (scope.remote && scope.warning) return { status: 'Needs review', reason: scope.warning }
    if (repo.plan && !repo.plan.active)
      return {
        status: 'Needs review',
        reason:
          'AI review requires an active subscription for this repository. An administrator can activate AI or switch to free local review in Settings.',
      }
  }
  let result = await review(
    db,
    repo.id,
    scope.remote || scope,
    model,
    () => guard(db, j, repo),
    (write) => commitWork(db, j, repo, write),
  )
  if (warnings?.length) result = { ...result, warnings }
  if (mode === 'model' && repo.independent_review && result.status === 'Verified')
    result = await humanVerdict(db, repo, x, digest, { ...result, modelReason: result.reason })
  if (scope.remote && scope.peers.some((p) => !p.authorized)) {
    return {
      ...result,
      reason:
        result.reason +
        ' Unreserved changes were compared locally for shared files and matching edits only.',
    }
  }
  return result
}

export async function sync(db, j, repo, call, model) {
  const all = await load(db, repo, call, j)
  const changed = []
  for (const x of all) {
    const { block, scope, digest, mode } = assessment(x, all, repo, model)
    if (
      x.old?.detail.digest === digest &&
      // Older contribution checks did not record the confirming GitHub ID.
      (!x.contribution || x.old.detail.independent !== undefined) &&
      !x.old.detail.confirming &&
      !x.old.detail.requesting &&
      !['Verifying', 'Error'].includes(x.old.status) &&
      !j.payload.force
    )
      continue
    await guard(db, j, repo)
    const check =
      x.old?.status === 'Verifying' && x.old.sha === x.pr.head.sha && x.old.detail.check
        ? { id: x.old.detail.check }
        : await publish(x, () => start(call, x.pr.head.sha))
    const detail = {
      digest,
      engine: mode,
      independent: repo.independent_review,
      reviewRound: x.old?.detail.reviewRound,
      request: x.request,
      contribution: x.contribution,
      reserved: x.reserved,
      paused: Boolean(x.hold),
      fork: x.fork,
      author: x.pr.user?.id ? String(x.pr.user.id) : null,
      check: check?.id,
      proof: x.authorized ? x.lease.id : null,
      files: x.files.map((f) => f.filename),
      issueTitle: x.issue?.title,
      peers: scope.peers.length,
      reason: 'Comparing this revision with the issue and open pull requests.',
    }
    changed.push({ x, block, detail, mode })
    await commitWork(db, j, repo, async (t) => {
      await t.all('delete from change_requests where repo=$1 and num=$2 and sha<>$3', [
        repo.id,
        x.pr.number,
        x.pr.head.sha,
      ])
      await t.all(
        `delete from attestations where repo=$1 and num=$2 and
         (digest<>$3 or ($4::boolean and (actor_id is null or actor_id=$5)))`,
        [
          repo.id,
          x.pr.number,
          digest,
          Boolean(x.contribution || repo.independent_review),
          detail.author,
        ],
      )
      if (x.hold && x.old && x.old.sha !== x.pr.head.sha)
        await log(
          t,
          repo.id,
          'handoff',
          `Relay observed a different commit on #${x.pr.number} during the pause on #${x.hold.num}`,
        )
      await persist(t, repo, x, 'Verifying', detail)
    })
  }
  let error
  for (const item of changed) {
    const { x, block, detail } = item
    await guard(db, j, repo)
    let verdict
    try {
      verdict = block
        ? { status: block === x.problem ? 'Needs review' : 'Blocked', reason: block }
        : x.request
          ? {
              status: 'Changes requested',
              reason: x.contribution
                ? 'A reviewer requested changes. Ask the maintainer for details before submitting a new revision.'
                : 'A reviewer requested changes to this commit. Read the note in Relay and submit a new revision.',
            }
          : await verifyChange(
              db,
              j,
              repo,
              x,
              {
                scope: scopeFor(x, all, item.mode, repo.ready_only),
                digest: detail.digest,
                mode: item.mode,
              },
              model,
            )
    } catch (e) {
      if (e.stale) throw e
      error = e
      verdict = {
        status: 'Error',
        reason:
          e.message === 'AI period limit reached'
            ? 'This repository has used its AI allowance. Wait for renewal or choose local review in Settings.'
            : e.message === 'Daily model limit reached'
              ? 'Daily AI budget exhausted. Relay will retry after midnight UTC. A maintainer can switch to local review in Settings.'
              : 'The verifier could not return a complete assessment. Relay will retry.',
      }
    }
    Object.assign(detail, verdict)
  }
  const pending = new Map(changed.map((c) => [c.x, c]))
  const byNumber = new Map(all.map((x) => [x.pr.number, x]))
  // Only a local finding already reviewed for this exact peer can be waived.
  for (const x of all) {
    const current = pending.get(x)
    const report = current?.detail || x.old?.detail
    for (const conflict of report?.conflicts || []) {
      const peer = byNumber.get(conflict.number)
      if (!peer) continue
      let other = pending.get(peer)
      const reviewed = other?.detail || peer.old?.detail
      if (reviewed?.overridden && reviewed.conflicts.some((c) => c.number === x.pr.number)) continue
      if (!other && (peer.old?.status === 'Verified' || peer.old?.detail.signable)) {
        await guard(db, j, repo)
        const check = await publish(peer, () => start(call, peer.pr.head.sha))
        other = { x: peer, detail: { ...peer.old.detail, check: check?.id } }
        changed.push(other)
        pending.set(peer, other)
      }
      if (other && (other.detail.status === 'Verified' || other.detail.signable))
        Object.assign(other.detail, {
          status: 'Overlap',
          signable: false,
          reason: 'The review of #' + x.pr.number + ' found a related change.',
          conflicts: [{ ...conflict, number: x.pr.number }],
        })
    }
  }
  await assertHeads(call, all)
  await commitWork(db, j, repo, async (t) => {
    const numbers = all.map((x) => x.pr.number)
    for (const table of ['pulls', 'holds', 'strikes', 'attestations', 'change_requests'])
      await t.all(`delete from ${table} where repo=$1 and not (num=any($2::int[]))`, [repo.id, numbers])
  })
  for (const { x, detail } of changed) {
    if (detail.status === 'Verified') await assertIssue(call, x)
    await guard(db, j, repo)
    if (
      !detail.check ||
      (await publish(x, () => finish(call, detail.check, detail.status, detail))) === null
    )
      Object.assign(detail, unpublished)
    await commitWork(db, j, repo, async (t) => {
      await persist(t, repo, x, detail.status, detail)
      if (!x.hold) await recordReview(t, repo.id, x.pr, x.lease, detail.status)
    })
  }
  if (error) throw error
  await commitWork(db, j, repo, (t) => t.all('update repos set synced=now() where id=$1', [repo.id]))
}
function patchKey(files) {
  return hash(
    JSON.stringify(
      files
        .map((f) => [f.filename, f.previous_filename, f.status, f.patch])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  )
}
export async function group(db, j, repo, call, model) {
  const g = j.payload
  await guard(db, j, repo)
  const check = await start(call, g.head_sha)
  const all = await load(db, repo, call, j)
  const comparison = await call('/compare/' + g.base_sha + '...' + g.head_sha)
  const files = comparison.files || []
  const candidates = all.filter(
    (x) =>
      x.pr.base.sha === g.base_sha &&
      (!g.base_ref || g.base_ref === 'refs/heads/' + x.pr.base.ref) &&
      x.complete &&
      files.length < 300 &&
      patchKey(x.files) === patchKey(files),
  )
  let verdict = {
    status: 'Blocked',
    reason: 'Queue diff must match one current PR on this base. Configure a single-PR merge group.',
  }
  if (candidates.length === 1) {
    const x = candidates[0]
    const assessmentNow = assessment(x, all, repo, model)
    const { block, digest } = assessmentNow
    if (block) verdict.reason = block
    else if (
      x.lease?.controlled &&
      !(await managedMatch(call, { base: { sha: g.base_sha }, head: { sha: g.head_sha } }, x.lease))
    )
      verdict.reason = 'Queued files differ from the approved managed draft.'
    else if (x.request) verdict.reason = 'A reviewer requested changes to this revision.'
    else if (
      x.old?.sha === x.pr.head.sha &&
      x.old.status === 'Verified' &&
      x.old.detail.digest === digest
    )
      verdict = await verifyChange(db, j, repo, x, assessmentNow, model)
    else verdict.reason = 'The current change and its peers need an up-to-date passing Relay check.'
  }
  await assertHeads(call, all)
  if (verdict.status === 'Verified') await assertIssue(call, candidates[0])
  await guard(db, j, repo)
  await finish(call, check.id, verdict.status, verdict)
  await commitWork(db, j, repo, (t) =>
    log(t, repo.id, 'queue', 'Merge group ' + j.target.slice(0, 8) + ' · ' + verdict.status),
  )
}
export async function runOne(db, client = appClient, model) {
  const job = await claim(db)
  if (!job) return false
  let error
  try {
    const repo = await db.one('select * from repos where id=$1 and not disabled', [job.repo])
    if (repo) {
      if (repo.verifier === 'model') repo.plan = await subscription(db, repo)
      const call = installationRequests(db, repo, await client(repo))
      await (job.target === 'sync' ? sync : group)(db, job, repo, call, model)
    }
  } catch (e) {
    error = e
  }
  await settle(db, job, error)
  return true
}
export async function maintain(db) {
  await db.tx(async (t) => {
    for (const table of [
      'deliveries',
      'events',
      'reviews',
      'billing_events',
      'issue_plans',
      'watch_reports',
    ])
      await t.all(`delete from ${table} where at<now()-interval '30 days'`)
    await t.all('delete from usage_daily where day<current_date-30')
    await t.all('delete from sessions where expires<now()')
    await t.all('delete from mcp_setups where expires<now()')
    await t.all('delete from mcp_clients where expires<now()')
    await t.all(`delete from mcp_grants g using agents a where g.agent=a.id
      and (a.revoked or a.key_expires<=now() or a.key_version<>g.version or g.code_until<=now())`)
    await t.all("delete from login_attempts where started < now()-interval '10 minutes'")
    await t.all("delete from session_revocations where revoked_at < now()-interval '1 day'")
    await t.all("delete from installation_revocations where revoked_at < now()-interval '1 day'")
    await t.all('delete from request_windows where expires<now()')
    await t.all("delete from github_limits where retry_at<now()-interval '5 minutes'")
    await t.all(
      "delete from leases where expires<now()-interval '30 days' and not exists(select 1 from pulls p where p.repo=leases.repo and p.branch=leases.branch)",
    )
    const repos = await t.all(`select id from repos r where not disabled and id<>'demo'
   and (synced is null or synced<now()-interval '30 minutes')
   and not exists(select 1 from jobs where repo=r.id) limit 20 for update skip locked`)
    for (const r of repos) await enqueue(t, r.id)
  })
}
export function workers(db, client = appClient, model) {
  let stopped = false
  const loop = async () => {
    let idle = 0
    while (!stopped) {
      try {
        if (await runOne(db, client, model)) {
          idle = 0
          continue
        }
      } catch (e) {
        console.error('Worker database error', e.code)
      }
      if (stopped) break
      // Back off when no work is due. A local webhook wakes sleeping workers.
      await new Promise((resolve) => {
        const wake = () => {
          clearTimeout(timer)
          process.off('relay:queued', wake)
          resolve()
        }
        const timer = setTimeout(wake, Math.min(30000, 1000 * 2 ** Math.min(idle++, 5)))
        process.once('relay:queued', wake)
      })
    }
  }
  const loops = Array.from({ length: Math.min(10, Number(process.env.WORKERS || 2)) }, loop)
  let maintenance
  const timer = setInterval(() => {
    if (!maintenance)
      maintenance = maintain(db)
        .catch((e) => console.error('Maintenance failed', e.code))
        .finally(() => {
          maintenance = null
        })
  }, 300000)
  return async () => {
    stopped = true
    process.emit('relay:queued')
    clearInterval(timer)
    await Promise.all([...loops, maintenance])
  }
}
