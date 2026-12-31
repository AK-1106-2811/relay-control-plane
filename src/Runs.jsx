import React, { useEffect, useState } from 'react'
import { ShieldCheck, Plus, Workflow } from 'lucide-react'
import './runs.css'

const closed = (r) => ['stopped', 'expired'].includes(r.state)
function Assignment({ agents, demo, send, busy }) {
  const active = agents.filter((a) => !a.revoked && !a.expired)
  const [open, set] = useState(false)
  if (!active.length) return <p>Add an agent on the Agents page before requesting work.</p>
  if (!open)
    return (
      <button className="btn primary" onClick={() => set(true)}>
        <Plus />
        New assignment
      </button>
    )
  return (
    <form
      className="runForm"
      onSubmit={async (e) => {
        e.preventDefault()
        const data = Object.fromEntries(new FormData(e.currentTarget))
        if (
          await send('', {
            ...data,
            issue: Number(data.issue),
            paths: data.paths
              .trim()
              .split(/\r?\n/)
              .map((p) => p.trim()),
          })
        )
          set(false)
      }}
    >
      <label>
        Agent
        <select name="agent">
          {active.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        GitHub issue
        <input name="issue" required min="1" type="number" defaultValue={demo ? 810 : ''} />
      </label>
      <label className="wide">
        Goal
        <input
          required
          name="goal"
          minLength={6}
          maxLength={300}
          defaultValue={demo ? 'Apply a loyalty discount once' : ''}
        />
      </label>
      <label>
        Plan
        <textarea
          required
          name="plan"
          minLength={6}
          maxLength={1000}
          defaultValue={demo ? 'Update the cart total calculation.' : ''}
        />
      </label>
      <label>
        Expected result
        <textarea
          required
          name="outcome"
          minLength={6}
          maxLength={500}
          defaultValue={demo ? 'A total of 100 becomes 90.' : ''}
        />
      </label>
      <label className="wide">
        Files to read and edit
        <textarea
          required
          name="paths"
          placeholder="src/cart.js"
          defaultValue={demo ? 'src/cart.js' : ''}
        />
        <small>
          One exact path per line. Up to six existing source or documentation files, 32 KB each. Exclude
          secrets.
        </small>
      </label>
      <div className="runRow wide">
        <button className="btn primary" disabled={busy}>
          Request approval
        </button>
        <button className="btn" type="button" onClick={() => set(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}
function Run({ r, send, busy, repo, demo }) {
  const [view, show] = useState(null)
  const [ask, setAsk] = useState('')
  const current = view?.revision === r.revision ? view : null
  async function act(action, extra = {}) {
    const result = await send('/' + r.id + '/' + action, { revision: r.revision, ...extra })
    if (!result) return
    setAsk('')
    if (result.files || result.draft) show({ revision: r.revision, ...result })
    if (result.patch) {
      const url = URL.createObjectURL(new Blob([result.patch], { type: 'text/plain' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'relay-' + r.issue + '-' + r.id.slice(0, 8) + '.patch'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  }
  const block = repo.paused || r.held || !r.active
  function button(action, label, primary = false, extra) {
    return (
      <button
        disabled={busy || block}
        className={'btn' + (primary ? ' primary' : '')}
        onClick={() => act(action, extra)}
      >
        {label}
      </button>
    )
  }
  return (
    <article className="panel runBox">
      <div className="runRow">
        <span className={'runBadge ' + r.state}>{r.state}</span>
        <strong>
          {r.name} · #{r.issue}
        </strong>
        <small>
          {r.id.slice(0, 8)} · {new Date(r.updated).toLocaleString()}
        </small>
      </div>
      <h2>{r.goal}</h2>
      <p>{r.reason}</p>
      <div className="runRow">
        {r.paths.map((p) => (
          <code key={p}>{p}</code>
        ))}
      </div>
      <details open={!closed(r)}>
        <summary>Assignment details</summary>
        <p>
          <b>Plan</b> {r.plan}
        </p>
        <p>
          <b>Expected</b> {r.outcome}
        </p>
        <small>
          Requested by {r.actor} · {r.provider}
          {r.expires ? ' · Reservation ends ' + new Date(r.expires).toLocaleString() : ''}
        </small>
        {r.branch && (
          <p>
            Branch <code>{r.branch}</code> · Fixes #{r.issue}
          </p>
        )}
        {r.base && (
          <p>
            Starting version <code>{r.base}</code>
          </p>
        )}
      </details>
      {!closed(r) && (
        <>
          {block && (
            <p role="alert">
              {!r.active
                ? 'Access or reservation ended.'
                : r.held
                  ? 'Issue on hold. See Conflicts.'
                  : 'Reservations paused in Settings.'}
            </p>
          )}
          {current?.files && (
            <>
              <p>
                Review everything this run will send to {r.provider}. Remove sensitive files by stopping
                and requesting a new assignment.
              </p>
              {current.files.map((f) => (
                <details key={f.path} open>
                  <summary>{f.path}</summary>
                  <pre>{f.content}</pre>
                </details>
              ))}
              {!demo && (
                <p>
                  Starting sends the goal, plan, expected result and these files to the configured coding
                  provider. Separate provider charges may apply.
                </p>
              )}
            </>
          )}
          {current?.draft && (
            <>
              {current.draft.map((f) => (
                <section key={f.path}>
                  <strong>{f.path}</strong>
                  <div className="runDiff">
                    <div>
                      Before<pre>{f.before}</pre>
                    </div>
                    <div>
                      Proposed<pre>{f.after}</pre>
                    </div>
                  </div>
                </section>
              ))}
              <p>
                Download only after checking the edits. Apply on the assigned branch at the starting
                version, run tests and open a pull request before expiry. RELAY does not push changes.
              </p>
            </>
          )}
          {r.state === 'running' && (
            <p role="status">
              Waiting for one draft. Pausing rejects late results. A provider may finish an already sent
              request.
            </p>
          )}
          <div className="runRow">
            {r.state === 'requested' && button('approve', 'Approve & reserve', true)}
            {r.state === 'ready' &&
              (current?.files
                ? button('start', demo ? 'Start simulation' : 'Start managed run', true, {
                    base: current.base,
                  })
                : button('prepare', 'Preview files', true))}
            {['review', 'exported'].includes(r.state) &&
              (current?.draft
                ? button(
                    'export',
                    r.state === 'review' ? 'Approve & download patch' : 'Download patch',
                    true,
                  )
                : button('inspect', 'Review changes', true))}
            {r.state === 'paused' && button('resume', 'Resume', true)}
            {['ready', 'running', 'review'].includes(r.state) && (
              <button className="btn" onClick={() => setAsk('pause')}>
                Pause
              </button>
            )}
            <button className="btn runStop" onClick={() => setAsk('stop')}>
              {r.state === 'requested' ? 'Decline' : 'Stop'}
            </button>
          </div>
          {ask && (
            <form
              key={ask}
              onSubmit={(e) => {
                e.preventDefault()
                act(ask, { reason: new FormData(e.currentTarget).get('reason') })
              }}
            >
              <label>
                Reason for {ask === 'stop' ? 'ending' : 'pausing'} this run
                <input required name="reason" minLength={3} maxLength={180} />
              </label>
              <p>
                {ask === 'stop'
                  ? 'Ending releases the files, deletes the draft and revokes the run’s approval.'
                  : 'The reservation clock continues. Restart interrupted generation manually.'}
              </p>
              <div className="runRow">
                <button className="btn" disabled={busy}>
                  Confirm {ask}
                </button>
                <button type="button" className="btn" onClick={() => setAsk('')}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </article>
  )
}
export function Runs({ repo, user, runs, runProvider, mutate, busy, agents, refresh }) {
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [q, search] = useState('')
  const [filter, choose] = useState('open')
  const [confirm, confirmMode] = useState(false)
  const running = runs.some((r) => r.state === 'running')
  useEffect(() => {
    if (running) {
      const id = setInterval(refresh, 2000)
      return () => clearInterval(id)
    }
  }, [running, refresh])
  async function send(path, data) {
    setError('')
    setNotice('')
    try {
      const result = await mutate('/runs' + path, data)
      if (result?.reused) {
        search('')
        choose('open')
        setNotice(
          'This assignment already exists for issue #' +
            data.issue +
            ' (' +
            result.state +
            '). No second run was created.',
        )
      }
      if (result?.blocked) setError(result.blocked)
      return result
    } catch (e) {
      setError(e.message)
    }
  }
  const visible = runs.filter(
    (r) =>
      (filter === 'all' || (filter === 'open' ? !closed(r) : filter === r.state)) &&
      [r.name, r.goal, r.issue, ...r.paths].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <div className="stack runPage">
      <section className="panel runBox">
        <div className="runRow">
          <ShieldCheck />
          <h2>{repo.managed_only ? 'Managed only' : 'Managed assignments'}</h2>
        </div>
        <p>
          Approve the plan, reserve files, then preview what the agent can see. Each run creates a
          private text draft without shell access or a GitHub key.
        </p>
        {user.demo ? (
          <p>
            <strong>Simulation</strong> · Sample input and a fixed discount edit. No GitHub or model
            requests.
          </p>
        ) : (
          <p>
            {runProvider ||
              'Your host must configure a coding provider and allow this repository. See docs/managed-runs.md.'}
          </p>
        )}
        {runProvider && <Assignment agents={agents} demo={user.demo} send={send} busy={busy} />}
        <details>
          <summary>
            Repository policy · {repo.managed_only ? 'Managed only' : 'Ordinary reservations allowed'}
          </summary>
          <p>
            Managed only blocks ordinary reservations and outside proposals from passing RELAY checks.
            Clear ordinary reservations and the queue first. Require the check in GitHub separately. This
            cannot control independent clones.
          </p>
          {confirm ? (
            <div className="runRow">
              <button
                className="btn"
                disabled={busy}
                onClick={async () => {
                  if (await send('/policy', { enabled: !repo.managed_only })) confirmMode(false)
                }}
              >
                Confirm policy change
              </button>
              <button className="btn" onClick={() => confirmMode(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn" onClick={() => confirmMode(true)}>
              {repo.managed_only ? 'Allow ordinary reservations' : 'Require managed runs'}
            </button>
          )}
        </details>
      </section>
      <div className="runRow">
        <Workflow />
        <strong>
          {visible.length} {visible.length === 1 ? 'assignment' : 'assignments'}
        </strong>
        <input
          aria-label="Search runs"
          placeholder="Agent, issue, file or goal"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Filter runs" value={filter} onChange={(e) => choose(e.target.value)}>
          {[
            'open',
            'requested',
            'ready',
            'running',
            'paused',
            'review',
            'exported',
            'stopped',
            'expired',
            'all',
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!visible.length && <p>No matching runs. Use All to include recently closed work.</p>}
      {visible.map((r) => (
        <Run key={r.id} r={r} {...{ send, busy, repo, demo: user.demo }} />
      ))}
    </div>
  )
}
