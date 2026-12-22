import { z } from 'zod'
import { enqueue, fail, hash, lock, log } from './db.js'

// Configuring a provider on a host never opts a tenant into sharing code.
export function providerReady(env = process.env) {
  return Boolean(env.MODEL_NAME && env.MODEL_KEY && env.MODEL_URL)
}
export function provider(env = process.env) {
  if (!providerReady(env)) return null
  return {
    origin: new URL(env.MODEL_URL).origin,
    name: env.MODEL_NAME,
    id: hash(JSON.stringify([env.MODEL_URL, env.MODEL_NAME])),
  }
}
export function engine(repo) {
  return repo.verifier || 'core'
}
export async function setVerifier(db, id, input, actor) {
  const { verifier, providerId, mixed } = z
    .object({
      verifier: z.enum(['core', 'model']),
      providerId: z.string().optional(),
      mixed: z.boolean().optional(),
    })
    .strict()
    .parse(input)
  const current = await lock(db, id)
  const allow = mixed ?? current.mixed
  const remote = verifier === 'model'
  if (remote && (!providerId || providerId !== provider()?.id))
    fail(409, 'No matching model provider. Reload and review the available provider.')
  await db.all('update repos set verifier=$2,provider_id=$3,mixed=$4 where id=$1', [
    id,
    verifier,
    remote ? providerId : null,
    allow,
  ])
  await db.all('delete from attestations where repo=$1', [id])
  await log(
    db,
    id,
    'policy',
    actor +
      ' selected ' +
      (remote ? 'AI review via ' + provider().origin : 'local review') +
      (allow ? ' with independent review for unreserved changes' : ' for reserved branches only'),
  )
  await enqueue(db, id, 'sync', { force: true })
}
export function validateProvider(env) {
  if (![env.MODEL_NAME, env.MODEL_KEY, env.MODEL_URL].some(Boolean)) return
  if (!providerReady(env)) throw Error('Set all three MODEL settings or leave all three empty')
  const url = new URL(env.MODEL_URL)
  if (url.protocol !== 'https:' || url.username || url.password)
    throw Error('Use an HTTPS model endpoint without embedded credentials')
}

// Keep the changed lines, including their signs. Context, hunk offsets and
// filenames can differ for the same edit. Never execute or persist source text.
function describeChange(file) {
  const lines = file.patch?.split('\n') || []
  const edits = []
  let next, start, first
  for (const line of lines) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (hunk) {
      next = Number(hunk[1])
      continue
    }
    if (line.startsWith('+') || line.startsWith('-')) {
      edits.push(line)
      if (line.startsWith('+')) {
        if (next > 0) start ??= next
        first ??= line.slice(1)
      }
    }
    if (line.startsWith(' ') || line.startsWith('+')) next++
  }
  const useful = first !== undefined && edits.some((l) => l[0] === '+' && /[\p{L}\p{N}]/u.test(l))
  return {
    path: file.filename,
    line: start,
    signature: useful ? hash(JSON.stringify(edits)) : null,
    paths: [file.filename, file.previous_filename].filter((p) => typeof p === 'string' && p.length),
  }
}

const pathKey = (path) => path.normalize('NFC').toLowerCase()
export function indexChanges(files) {
  const paths = new Map(),
    signatures = new Map()
  const changes = files.map(describeChange)
  for (const change of changes) {
    for (const p of change.paths) paths.set(pathKey(p), change)
    if (change.signature) signatures.set(change.signature, change)
  }
  return { changes, paths, signatures }
}

export function localReview(target, peers) {
  const conflicts = [],
    annotations = []
  const ours = (target.changes ??= indexChanges(target.files))
  for (const peer of peers) {
    const theirs = (peer.changes ??= indexChanges(peer.files))
    for (const change of ours.changes) {
      const duplicate = theirs.signatures.get(change.signature)
      const match = duplicate || change.paths.map((p) => theirs.paths.get(pathKey(p))).find(Boolean)
      if (!match) continue
      const evidence = duplicate
        ? `The same edit appears in ${change.path} and ${match.path}. Compare both proposals before keeping either copy.`
        : `Both proposals touch ${change.path} or its former path. Review the changes together.`
      conflicts.push({
        number: peer.pr.number,
        relation: duplicate ? 'duplicate' : 'uncertain',
        evidence: evidence.slice(0, 800),
      })
      if (change.line && annotations.length < 50)
        annotations.push({
          path: change.path,
          start_line: change.line,
          end_line: change.line,
          annotation_level: 'warning',
          message: 'PR #' + peer.pr.number + ' · ' + evidence.slice(0, 800),
        })
      break
    }
  }
  if (conflicts.length)
    return {
      status: 'Overlap',
      reason: 'Local checks found competing changes. Coordinate before editing again.',
      conflicts,
      annotations,
    }
  return {
    status: 'Needs review',
    reason:
      'The reservation and changed paths match. A maintainer must confirm that the change meets the issue and works with the other open proposals.',
    signable: true,
  }
}

// Only evidence for one exact assessment can be accepted. A changed target,
// issue, base, lease, policy, or peer set requires a fresh decision.
export async function coreVerdict(db, repo, x, scope, digest) {
  if (scope.reason) return { status: 'Needs review', reason: scope.reason }
  const verdict = localReview(x, scope.peers)
  if (scope.warning)
    return {
      ...verdict,
      signable: false,
      reason: [scope.warning, verdict.conflicts && verdict.reason].filter(Boolean).join(' '),
    }
  if (!verdict.signable) return verdict
  const decision = await db.one(
    'select actor, note, created from attestations where repo=$1 and num=$2 and digest=$3',
    [repo.id, x.pr.number, digest],
  )
  if (!decision)
    return x.contribution
      ? {
          ...verdict,
          reason:
            'No Relay reservation. Someone other than the author must check the purpose, diff, tests and related proposals on GitHub.',
        }
      : verdict
  return {
    status: 'Verified',
    reason:
      'Local checks passed. ' +
      decision.actor +
      ' confirmed the requirements and reviewed related changes.',
    decision,
  }
}

const approval = z
  .object({
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    note: z.string().trim().min(10).max(500),
  })
  .strict()
export async function attest(db, id, num, input, actor, { userId, installation, reviewer = false }) {
  const data = approval.parse(input)
  const repo = await lock(db, id)
  if (reviewer && (!repo.team_reviews || repo.installation !== installation))
    fail(403, 'Team review is unavailable.')
  const p = await db.one('select * from pulls where repo=$1 and num=$2 for update', [
    id,
    z.coerce.number().int().positive().parse(num),
  ])
  if (
    !p ||
    p.status !== 'Needs review' ||
    p.detail.confirming ||
    !p.detail.signable ||
    (p.detail.contribution
      ? !repo.mixed || p.detail.engine !== 'contribution'
      : engine(repo) !== 'core' || p.detail.engine !== 'core') ||
    data.digest !== p.detail.digest
  )
    fail(409, 'This review cannot be approved. Refresh and inspect the latest revision.')
  if (
    (reviewer || p.detail.contribution) &&
    (!userId || !p.detail.author || p.detail.author === String(userId))
  )
    fail(403, 'An independent reviewer is required for this pull request.')
  if (
    await db.one(
      'select 1 from jobs where repo=$1 and target=$2 and (owner is not null or attempts=0)',
      [id, 'sync'],
    )
  )
    fail(409, 'A review is pending. Wait for the latest result.')
  await db.all('insert into attestations(repo,num,digest,actor,note) values($1,$2,$3,$4,$5)', [
    id,
    p.num,
    data.digest,
    actor,
    data.note,
  ])
  await log(
    db,
    id,
    'review',
    actor + ' confirmed #' + p.num + ' at ' + p.sha.slice(0, 12) + '. Rechecking before publishing.',
  )
  // Rerun this check without republishing every unchanged peer.
  await db.all(
    `update pulls set detail=detail || '{"confirming":true}'::jsonb where repo=$1 and num=$2`,
    [id, p.num],
  )
  await enqueue(db, id)
}
