import { z } from 'zod'
import { fail, log } from './db.js'

const sha = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
const result = z.enum(['pass', 'fail', 'not run'])
const input = z.strictObject({
  base: sha,
  test: result,
  topics: z
    .array(z.strictObject({ branch: z.string().max(200), sha, test: result }))
    .min(2)
    .max(5),
  outcomes: z
    .array(
      z.enum([
        'different merge base',
        'merge conflict',
        'individual check failed',
        'pass',
        'inconsistent test',
        'failed together twice',
        'base failed',
      ]),
    )
    .max(10),
})

// An authenticated local runner can report evidence, never grant permission.
// Resolve every branch within its own workspace. Do not accept test logs,
// commands, source, filenames, HTML or free-form messages.
export async function reportComparison(db, repo, agent, body) {
  const { base, test, topics, outcomes } = input.parse(body)
  const names = topics.map((t) => t.branch)
  if (
    new Set(names).size !== names.length ||
    new Set([base, ...topics.map((t) => t.sha)]).size !== names.length + 1
  )
    fail(400, 'Use different branches and commits for this comparison.')
  const leases = await db.all(
    'select issue,branch from leases where repo=$1 and branch=any($2::text[]) and not controlled and released is null and expires>clock_timestamp()',
    [repo, names],
  )
  if (leases.length !== topics.length)
    fail(409, 'Watch only active reserved branches in this repository.')
  const ids = names.map((name) => '#' + leases.find((l) => l.branch === name).issue)
  const summary = [
    'Base ' + base.slice(0, 12) + ' ' + test,
    ...topics.map((t, i) => ids[i] + ' ' + t.sha.slice(0, 12) + ' ' + t.test),
  ]
  let index = 0
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const outcome = outcomes[index++]
      if (outcome && outcome !== 'pass') summary.push(ids[i] + ' + ' + ids[j] + ' ' + outcome)
    }
  if (
    test === 'not run' ||
    (test !== 'fail' && (outcomes.length !== index || topics.some((t) => t.test === 'not run')))
  )
    fail(400, 'Missing comparison results.')
  const failed =
    test !== 'pass' || topics.some((t) => t.test !== 'pass') || outcomes.some((o) => o !== 'pass')
  const message =
    summary.join(' · ') +
    (failed ? ' · Inspect the local test output before pushing.' : ' · All pairs passed.')
  const row = await db.one(
    `insert into watch_reports(repo,agent,failed,message) values($1,$2,$3,$4)
 on conflict(repo,agent) do update set failed=excluded.failed,message=excluded.message,at=now()
 where watch_reports.message<>excluded.message returning agent`,
    [repo, agent, failed, message],
  )
  if (row) await log(db, repo, 'comparison', 'Local agent report · ' + message)
  return { ok: true, failed }
}
