import { audit, complete, describe, fingerprint } from './verify.js'

const size = (value) => Buffer.byteLength(JSON.stringify(value))
const limit = () => Number(process.env.MAX_CONTEXT_BYTES || 160000)

// A page at a time keeps an oversized diff out of memory after we have its paths.
// Never treat the visible subset of a truncated filename list as the whole PR.
export async function loadPatch(call, pr, heartbeat) {
  const count = pr.changed_files
  const files = []
  let problem,
    bytes = 0
  if (!Number.isInteger(count) || count < 1 || count > 3000)
    return {
      files,
      pathsKnown: false,
      complete: false,
      problem: 'The full list of changed paths is unavailable. Split this PR.',
    }
  if (count > 500) problem = 'This PR exceeds 500 files. Split it before verification.'
  for (let page = 1; page <= 30; page++) {
    if (page > 1) await heartbeat()
    const rows = await call('/pulls/' + pr.number + '/files?per_page=100&page=' + page)
    if (!Array.isArray(rows)) throw Error('Invalid changed-file response')
    for (const row of rows) {
      const { filename, previous_filename, status, additions, deletions, patch } = row
      const file = { filename, previous_filename, status, additions, deletions }
      if (!problem) {
        bytes += size(patch ?? null)
        if (bytes > limit()) {
          problem = 'This PR exceeds the review byte limit. Split the patch.'
          for (const prev of files) delete prev.patch
        } else file.patch = patch
      }
      files.push(file)
    }
    if (rows.length < 100 || files.length >= count) break
  }
  const pathsKnown =
    files.length === count &&
    new Set(files.map((f) => f.filename)).size === count &&
    files.every(
      (f) =>
        typeof f.filename === 'string' &&
        f.filename &&
        (f.status !== 'renamed' || !!f.previous_filename),
    )
  if (!pathsKnown)
    problem = 'Missing or incomplete changed-file list. Review the full diff before proceeding.'
  if (!problem && !complete(files, count))
    problem = 'This PR contains a binary or incomplete patch. Provide a complete text diff.'
  return { files, pathsKnown, complete: !problem, problem }
}

// Reuse immutable descriptions across targets, including their serialized lengths.
// Cache keys bind both revisions, the merge base, the model, its prompt and the issue.
export function prepare(x) {
  const { pr, issue } = x
  x.description = describe(x)
  x.bytes = size(x.description)
  x.requirement = issue && { number: issue.number, title: issue.title, body: issue.body }
  x.version = fingerprint([
    'review-v2',
    // Section separation depends on the reported line counts as well as the
    // patch. A change in either must invalidate an earlier review.
    ...(x.lease?.section
      ? ['section', x.lease.section, x.mergeBase, x.files.map((f) => [f.additions, f.deletions])]
      : []),
    pr.head.repo?.id,
    pr.head.ref,
    pr.user?.id,
    pr.draft,
    x.contribution,
    pr.head.sha,
    pr.base.sha,
    pr.base.ref,
    x.description,
    x.requirement,
    x.problem,
  ])
  return x
}

export function plan(target, peers, local = false) {
  const input = { issue: target.requirement, target: target.description, peers: [] }
  const budget = limit() - size(input)
  const key = fingerprint(['comparison-index', target.version])
  const digest = fingerprint([target.version, limit(), peers.map((p) => p.version).sort()])
  const base = { input, key, digest, peers, budget }
  // Local checks compare indexed edits. No model prompt must fit both PRs.
  if (local) {
    const missing = peers.filter((p) => !p.complete)
    return {
      ...base,
      reason: target.problem,
      warning: missing.length
        ? 'Cannot check the full diff for ' +
          missing
            .slice(0, 6)
            .map((p) => '#' + p.pr.number)
            .join(', ') +
          (missing.length > 6 ? ' and other PRs' : '') +
          '. Provide complete text patches before confirming.'
        : undefined,
    }
  }
  if (!target.complete || budget < 0)
    return {
      ...base,
      reason: target.problem || 'The issue and this patch exceed the review limit. Split this PR.',
    }
  const missing = peers.filter((p) => !p.complete || p.bytes > budget)
  if (missing.length) {
    const ids = missing
      .slice(0, 6)
      .map((p) => '#' + p.pr.number)
      .join(', ')
    return {
      ...base,
      peers: peers.filter((p) => p.complete && p.bytes <= budget),
      warning:
        'Cannot rule out a conflict with ' +
        ids +
        (missing.length > 6 ? ' and other PRs' : '') +
        '. A patch is incomplete or the pair exceeds the review limit. Check their dependencies and split the large change.',
    }
  }
  return base
}

// Input bytes include the full target and issue in every batch, plus JSON separators.
function batches(peers, budget) {
  const result = []
  let group = [],
    used = 0
  for (const p of peers) {
    if (group.length && used + 1 + p.bytes > budget) {
      result.push(group)
      group = []
      used = 0
    }
    used += p.bytes + (group.length ? 1 : 0)
    group.push(p)
  }
  if (group.length) result.push(group)
  return result
}

export async function review(db, repo, scope, model, heartbeat, write = db.tx) {
  if (scope.reason) return { status: 'Needs review', reason: scope.reason }
  const { key, input, peers, budget } = scope
  // Keep just one window of directed decisions per target revision. No private
  // patches in this index. A changed, closed or newly unknown peer cannot inherit a pass.
  const prior = (
    await db.one(
      "select result from reviews where repo=$1 and digest=$2 and at>now()-interval '30 days'",
      [repo, key],
    )
  )?.result
  const entries = {},
    missing = []
  for (const p of peers) {
    const old = prior?.pairs?.[p.version]
    if (old) entries[p.version] = old
    else missing.push(p)
  }
  const groups = batches(missing, budget)
  if (!peers.length && !prior?.solo) groups.push([])
  let reason = prior?.reason,
    failure
  for (const group of groups) {
    await heartbeat()
    const result = await audit(
      db,
      repo,
      { ...input, peers: group.map((p) => p.description) },
      model,
      [key, group.map((p) => p.version)],
      write,
    )
    if (!result.spec) return result
    if (result.spec !== 'pass') failure = result
    reason = result.reason
    const conflicts = new Map(result.conflicts.map((c) => [c.number, c]))
    for (const p of group) entries[p.version] = { conflict: conflicts.get(p.pr.number) || null }
  }
  if (groups.length && !failure) {
    // Preserve the original time horizon when carrying any older evidence forward.
    const data = { reason, pairs: entries, solo: !peers.length }
    await write((t) =>
      t.all(
        `insert into reviews(repo,digest,result) values($1,$2,$3)
      on conflict(repo,digest) do update set result=excluded.result,
      at=case when reviews.at<=now()-interval '30 days' then now() else reviews.at end`,
        [repo, key, JSON.stringify(data)],
      ),
    )
  }
  const conflicts = peers.map((p) => entries[p.version].conflict).filter(Boolean)
  const status = conflicts.length
    ? 'Overlap'
    : failure
      ? 'Spec drift'
      : scope.warning
        ? 'Needs review'
        : 'Verified'
  return {
    status,
    spec: failure?.spec || 'pass',
    reason: [failure?.reason || reason, scope.warning].filter(Boolean).join(' '),
    conflicts,
    reused: peers.length - missing.length,
    batches: groups.length,
  }
}
