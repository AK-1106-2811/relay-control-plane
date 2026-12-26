import React, { useState, useRef } from 'react'
import { z } from 'zod'
import './coordination.css'

export function Plans({ leases }) {
  const planned = leases.filter((l) => l.intent?.length)
  if (!planned.length) return null
  const conflicts = planned.filter((l) => l.alerts?.length)
  return (
    <section className="panel coordination">
      <div className="panelHead">
        <h2>Planned changes</h2>
        <span className="count">{planned.length}</span>
      </div>
      <p>
        {conflicts.length} of {planned.length} declared plans need coordination. Advice only. Existing
        file and review rules still apply.
      </p>
      {planned.map((l) => (
        <details key={l.id} open={!!l.alerts?.length}>
          <summary>
            {l.name} · #{l.issue} {l.alerts?.length > 0 && <strong>Check dependencies</strong>}
          </summary>
          <p>{l.intent.map((c) => c.op + ' ' + c.kind + ' ' + c.key).join(' · ')}</p>
          {l.alerts?.map((a, i) => (
            <p key={i}>
              <b>#{a.issue}</b> plans to {a.peer.op} {a.peer.kind} <code>{a.peer.key}</code> alongside
              your {a.own.op} plan for <code>{a.own.key}</code>. {a.advice}
            </p>
          ))}
          {l.moreAlerts && <p>Showing the first 20 matches. Narrow the plan and check again.</p>}
        </details>
      ))}
    </section>
  )
}

const label = z.string().min(1).max(1024)
const line = z.number().int().positive()
const reportSchema = z.object({
  outcome: label,
  runs: z.number().int().nonnegative(),
  cases: z
    .array(
      z.object({
        ref: label,
        sha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
        test: z.enum(['pass', 'fail', 'not run']),
        notes: z
          .array(z.object({ path: label, kind: label, line: line.optional() }))
          .max(300)
          .default([]),
        skipped: z.array(label).max(100).default([]),
      }),
    )
    .min(3)
    .max(6),
  pairs: z
    .array(
      z.object({
        refs: z.tuple([label, label]),
        outcome: label,
        paths: z.array(label).max(1000).default([]),
        dependencies: z
          .array(
            z.object({
              provider: label,
              path: label,
              name: label,
              caller: label,
              line,
              op: z.enum(['change', 'remove']),
            }),
          )
          .max(50)
          .default([]),
        omitted: z.number().int().nonnegative().default(0),
      }),
    )
    .max(10),
})

export function LocalReport({ pulls }) {
  const [report, show] = useState(null)
  const [error, setError] = useState('')
  const request = useRef(0)
  async function load(e) {
    const file = e.target.files[0]
    if (!file) return
    const id = ++request.current
    e.target.value = ''
    show(null)
    setError('')
    try {
      if (file.size > 1024 * 1024) throw Error()
      const text = await file.text()
      if (request.current !== id) return
      show(reportSchema.parse(JSON.parse(text)))
    } catch {
      if (request.current === id) setError('Choose a valid RELAY comparison JSON file under 1 MB.')
    }
  }
  return (
    <section className="panel coordination">
      <div className="panelHead">
        <h2>Local branch comparison</h2>
      </div>
      <p>
        Open a report from <code>bin/inspect.js</code> or <code>bin/compare.js</code>. It stays in this
        tab and cannot approve a pull request.
      </p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Open local comparison"
        onChange={load}
      />
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <p role="status">
            <b>Unverified local report</b> · {report.outcome} · {report.runs} test runs
          </p>
          {report.cases.map((c, i) => {
            const pr = pulls.find((p) => p.branch === c.ref)
            return (
              <div className="caseRow" key={i}>
                <b>
                  {i === 0 ? 'Base · ' : ''}
                  {c.ref}
                </b>{' '}
                · {c.sha.slice(0, 10)} · test {c.test}
                {i > 0 && (
                  <span>
                    {' '}
                    ·{' '}
                    {!pr
                      ? 'No matching open branch'
                      : pr.sha === c.sha
                        ? 'Head matches #' + pr.num
                        : 'Stale or different head for #' + pr.num}
                  </span>
                )}
                {c.notes.map((n, j) => (
                  <p key={j}>
                    {n.path}
                    {n.line ? ':' + n.line : ''} · {n.kind}
                  </p>
                ))}
                {c.skipped.map((s, j) => (
                  <p key={j}>Incomplete analysis · {s}</p>
                ))}
              </div>
            )
          })}
          {report.pairs.map((p, i) => (
            <div className="caseRow" key={i}>
              <b>{p.refs.join(' + ')}</b> · {p.outcome}
              {p.paths.length > 0 && <p>{p.paths.join(', ')}</p>}
              {p.dependencies.map((d, j) => (
                <p key={j}>
                  Check{' '}
                  <code>
                    {d.caller}:{d.line}
                  </code>{' '}
                  against {d.provider} ({d.op} <code>{d.name}</code> in {d.path}).
                </p>
              ))}
              {p.omitted > 0 && <p>{p.omitted} additional matches omitted.</p>}
            </div>
          ))}
          <button type="button" onClick={() => show(null)}>
            Clear report
          </button>
        </>
      )}
    </section>
  )
}
