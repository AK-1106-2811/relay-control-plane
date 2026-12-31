import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { enqueue, fail, hash, lock, log } from './db.js'
import { boilerplateLines, calculation, editSpan, separate } from './edits.js'
import { behavior, compareBehavior } from './behavior.js'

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
  const { verifier, providerId, mixed, readyOnly } = z
    .object({
      verifier: z.enum(['core', 'model']),
      providerId: z.string().optional(),
      mixed: z.boolean().optional(),
      readyOnly: z.boolean().optional(),
    })
    .strict()
    .parse(input)
  const current = await lock(db, id)
  const allow = mixed ?? current.mixed
  const defer = readyOnly ?? current.ready_only
  const remote = verifier === 'model'
  if (remote && (!providerId || providerId !== provider()?.id))
    fail(409, 'No matching model provider. Reload and review the available provider.')
  await db.all('update repos set verifier=$2,provider_id=$3,mixed=$4,ready_only=$5 where id=$1', [
    id,
    verifier,
    remote ? providerId : null,
    allow,
    defer,
  ])
  await db.all('delete from attestations where repo=$1', [id])
  await log(
    db,
    id,
    'policy',
    actor +
      ' selected ' +
      (remote ? 'AI review via ' + provider().origin : 'local review') +
      (allow ? ' with independent review for unreserved changes' : ' for reserved branches only') +
      (defer ? ' · Compare when ready' : ' · Include drafts in comparisons'),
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
  let next, start
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (hunk) {
      next = Number(hunk[1])
      continue
    }
    if (line.startsWith('+') || line.startsWith('-')) {
      const skip = boilerplateLines(file.filename, lines, index)
      if (skip) {
        index += skip - 1
        if (line.startsWith('+')) next += skip
        continue
      }
      edits.push(line)
      if (line.startsWith('+') && next > 0) start ??= next
    }
    if (line.startsWith(' ') || line.startsWith('+')) next++
  }
  const useful = edits.some((l) => l[0] === '+' && /[\p{L}\p{N}]/u.test(l))
  return {
    path: file.filename,
    span: editSpan(file),
    calculations: /\.(?:[cm]?[jt]sx?|pyi?)$/i.test(file.filename)
      ? edits.map(calculation).filter(Boolean)
      : [],
    line: start,
    signature: useful ? hash(JSON.stringify(edits)) : null,
    paths: [file.filename, file.previous_filename].filter((p) => typeof p === 'string' && p.length),
  }
}

const pathKey = (path) => path.normalize('NFC').toLowerCase()
export function indexChanges(files) {
  const paths = new Map(),
    calculations = new Map(),
    signatures = new Map()
  const changes = files.map(describeChange)
  for (const change of changes) {
    for (const p of change.paths) paths.set(pathKey(p), change)
    if (change.signature) signatures.set(change.signature, change)
    for (const formula of change.calculations) {
      calculations.set(formula, change)
      if (formula.startsWith('reduction:')) calculations.set('reduction', change)
    }
  }
  return { changes, paths, signatures, calculations, behavior: behavior(files) }
}

// A helper name suggests a test to run. It cannot tell us the rate or
// even whether this particular call changes the total.
function calculationWarning(change, calculations) {
  let possible
  for (const key of change.calculations) {
    if (key === 'discount-call') possible ||= calculations.get('reduction')
    else {
      const other = calculations.get(key)
      if (other) return `Similar calculation in ${change.path} and ${other.path}`
      if (key.startsWith('reduction:')) possible ||= calculations.get('discount-call')
    }
  }
  if (possible)
    return `Possible discount call and price reduction in ${change.path} and ${possible.path}`
}

export function localReview(target, peers) {
  const conflicts = [],
    warnings = [],
    annotations = []
  const ours = (target.changes ??= indexChanges(target.files))
  const probes = []
  warnings.push(...ours.behavior.warnings)
  for (const peer of peers) {
    const theirs = (peer.changes ??= indexChanges(peer.files))
    const finding = compareBehavior(ours.behavior, theirs.behavior)
    if (finding) {
      const { spot, relation, evidence } = finding
      const number = peer.pr.number
      conflicts.push({ number, relation, evidence: evidence.slice(0, 800) })
      if (finding.probe && probes.length < 12) probes.push({ number, summary: evidence.slice(0, 800) })
      if (
        annotations.length < 50 &&
        spot.line > 0 &&
        target.files.some((f) => f.filename === spot.path && f.status !== 'removed')
      )
        annotations.push({
          path: spot.path,
          start_line: spot.line,
          end_line: spot.line,
          annotation_level: 'warning',
          message: 'PR #' + number + ' · ' + evidence.slice(0, 800),
        })
      continue
    }
    for (const change of ours.changes) {
      const duplicate = theirs.signatures.get(change.signature)
      const sameFile = change.paths.map((p) => theirs.paths.get(pathKey(p))).find(Boolean)
      const match = duplicate || sameFile
      const signal =
        !duplicate && warnings.length < 12 && calculationWarning(change, theirs.calculations)
      if (signal) {
        warnings.push(
          `#${peer.pr.number} · ${signal}. Run the combined test to check whether the same operation happens twice.`.slice(
            0,
            800,
          ),
        )
      }
      if (!match) continue
      if (!duplicate && separate(target, peer, change, match)) continue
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
      ...(probes.length && { probes }),
      warnings,
      annotations,
    }
  return {
    status: 'Needs review',
    warnings,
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
  if (verdict.status === 'Overlap') verdict.overridable = true
  return humanVerdict(db, repo, x, digest, verdict)
}

// Run only after local eligibility or a complete passing model assessment.
export async function humanVerdict(db, repo, x, digest, verdict) {
  const overlap = verdict.overridable
  const independent = overlap || repo.independent_review || x.contribution
  const model = verdict.status === 'Verified'
  const checks = model ? 'AI checks passed. ' : 'Local checks passed. '
  if (independent && !x.pr.user?.id)
    return {
      ...verdict,
      status: overlap ? 'Overlap' : 'Needs review',
      signable: false,
      overridable: false,
      reason: 'GitHub must identify the author before independent review.',
    }
  const decision = await db.one(
    `select actor, note, created from attestations where repo=$1 and num=$2 and digest=$3
     and (not $4::boolean or (actor_id is not null and actor_id<>$5))`,
    [repo.id, x.pr.number, digest, Boolean(independent), String(x.pr.user?.id)],
  )
  if (!decision) {
    if (overlap)
      return {
        ...verdict,
        reason:
          'A different reviewer can override this overlap after checking all related proposals and tests.',
      }
    if (independent && !x.contribution)
      return {
        ...verdict,
        status: 'Needs review',
        signable: true,
        reason:
          checks + 'Someone other than the pull request author must verify the requirements and tests.',
      }
    return x.contribution
      ? {
          ...verdict,
          reason:
            'No Relay reservation. Someone other than the author must check the purpose, diff, tests and related proposals on GitHub.',
        }
      : verdict
  }
  return {
    ...verdict,
    status: 'Verified',
    signable: false,
    ...(overlap ? { overridable: false, overridden: true } : {}),
    reason: overlap
      ? decision.actor +
        ' reviewed the related changes and overrode the local overlap for this revision.'
      : checks + decision.actor + ' confirmed the requirements and reviewed related changes.',
    decision,
  }
}

const approval = z
  .object({
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    note: z.string().trim().min(10).max(500),
    override: z.boolean().optional(),
  })
  .strict()
export async function attest(
  db,
  id,
  num,
  input,
  actor,
  { userId, installation, reviewer = false, requestChanges = false },
) {
  const data = approval.parse(input)
  const repo = await lock(db, id)
  if (reviewer && (!repo.team_reviews || repo.installation !== installation))
    fail(403, 'Team review is unavailable.')
  const p = await db.one('select * from pulls where repo=$1 and num=$2 for update', [
    id,
    z.coerce.number().int().positive().parse(num),
  ])
  const overlap =
    p?.status === 'Overlap' &&
    p.detail.overridable &&
    ['core', 'contribution'].includes(p.detail.engine) &&
    p.detail.conflicts?.length > 0
  if (
    !p ||
    !(overlap || (p.status === 'Needs review' && p.detail.signable)) ||
    Boolean(data.override) !== Boolean(overlap && !requestChanges) ||
    p.detail.confirming ||
    Boolean(p.detail.independent) !== repo.independent_review ||
    (p.detail.contribution
      ? !repo.mixed || p.detail.engine !== 'contribution'
      : engine(repo) !== p.detail.engine ||
        !(
          p.detail.engine === 'core' ||
          (p.detail.engine === 'model' && repo.independent_review && p.detail.spec === 'pass')
        )) ||
    data.digest !== p.detail.digest
  )
    fail(409, 'This review cannot be approved. Refresh and inspect the latest revision.')
  if (
    (overlap || reviewer || p.detail.contribution || repo.independent_review) &&
    (!userId || !p.detail.author || p.detail.author === String(userId))
  )
    fail(403, 'An independent reviewer is required for this pull request.')
  // Other decisions may share one unclaimed refresh. A webhook, policy
  // change, retry or active worker must never be mistaken for that refresh.
  const pending = await db.one(
    "select owner,attempts,payload from jobs where repo=$1 and target='sync' for update",
    [id],
  )
  if (pending && (pending.owner || pending.attempts || !pending.payload?.decisionsOnly))
    fail(409, 'A review is pending. Wait for the latest result.')
  if (requestChanges) {
    if (!userId || !p.sha) fail(403, 'Sign in again to request changes.')
    await db.all(
      'insert into change_requests(repo,num,sha,id,actor,actor_id,note) values($1,$2,$3,$4,$5,$6,$7)',
      [id, p.num, p.sha, randomUUID(), actor, String(userId), data.note],
    )
    await db.all('delete from attestations where repo=$1 and num=$2', [id, p.num])
    await db.all(
      `update pulls set detail=detail || '{"signable":false,"overridable":false,"requesting":true}'::jsonb where repo=$1 and num=$2`,
      [id, p.num],
    )
    await log(
      db,
      id,
      'review',
      actor + ' requested changes on #' + p.num + ' at ' + p.sha.slice(0, 12) + '.',
    )
    return enqueue(db, id, 'sync', { decisionsOnly: true })
  }
  await db.all(
    'insert into attestations(repo,num,digest,actor,note,actor_id) values($1,$2,$3,$4,$5,$6)',
    [id, p.num, data.digest, actor, data.note, userId ? String(userId) : null],
  )
  await log(
    db,
    id,
    'review',
    actor +
      (overlap ? ' overrode the overlap on #' : ' confirmed #') +
      p.num +
      ' at ' +
      p.sha.slice(0, 12) +
      '. Rechecking before publishing.',
  )
  // Rerun this check without republishing every unchanged peer.
  await db.all(
    `update pulls set detail=detail || '{"confirming":true}'::jsonb where repo=$1 and num=$2`,
    [id, p.num],
  )
  await enqueue(db, id, 'sync', { decisionsOnly: true })
}

export async function withdrawRequest(db, id, num, input, actor, { userId, reviewer = false }) {
  const { requestId } = z.object({ requestId: z.uuid() }).strict().parse(input)
  const repo = await lock(db, id)
  if (!userId || (reviewer && !repo.team_reviews)) fail(403, 'Review access is unavailable.')
  const request = await db.one(
    `select c.actor_id,p.detail->>'author' as author from change_requests c
     join pulls p on p.repo=c.repo and p.num=c.num and p.sha=c.sha
     where c.repo=$1 and c.num=$2 and c.id=$3 for update`,
    [id, z.coerce.number().int().positive().parse(num), requestId],
  )
  if (!request) fail(409, 'This request changed. Refresh the proposal.')
  if (
    request.actor_id !== String(userId) &&
    (reviewer || !request.author || request.author === String(userId))
  )
    fail(403, 'Ask the original reviewer or a different administrator to withdraw this request.')
  await db.all('delete from change_requests where repo=$1 and id=$2', [id, requestId])
  // Invalidate any form opened before the request, even if the commit is unchanged.
  await db.all(
    `update pulls set status='Verifying',detail=(detail-'request'-'check'-'requesting') ||
      jsonb_build_object('reviewRound',$3::text,'reason','Request withdrawn. Rechecking this change.','signable',false)
      where repo=$1 and num=$2`,
    [id, num, requestId],
  )
  await log(
    db,
    id,
    'review',
    actor + ' withdrew the change request on #' + num + '. A fresh check is required.',
  )
  await enqueue(db, id)
}
