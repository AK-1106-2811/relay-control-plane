import React, { useState } from 'react'
import { ExternalLink } from 'lucide-react'

function PortalLink({ account, api, children }) {
  const [error, report] = useState('')
  const [busy, set] = useState(false)
  async function visit() {
    set(true)
    try {
      const session = await api('/api/billing/' + account.id + '/portal', {})
      location.assign(session.url)
    } catch (e) {
      report(e.message)
      set(false)
    }
  }
  return (
    <>
      <button className="btn" disabled={busy} onClick={visit}>
        {children}
        <ExternalLink size={15} />
      </button>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
export function Subscriptions({ user, api }) {
  if (!user?.billing?.accounts.length) return null
  return (
    <details className="subscriptions">
      <summary>Manage my subscriptions</summary>
      <div className="stack">
        {user.billing.accounts.map((a) => (
          <PortalLink key={a.id} api={api} account={a}>
            {user.repos.find((r) => r.id === a.repo)?.name || 'Repository #' + a.repo} · Installation #
            {a.installation} · {a.state}
          </PortalLink>
        ))}
      </div>
    </details>
  )
}
function UsageBar({ label, calls, limit }) {
  return (
    <div>
      <div className="between">
        <b>{label}</b>
        <span>
          {calls.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <progress value={Math.min(calls, limit)} max={limit || 1} aria-label={label} />
    </div>
  )
}
function Subscription({ repo, plan, api, user, mutate, busy, setToast }) {
  const [pending, set] = useState(false)
  const accounts = user.billing.accounts.filter((a) => a.repo === repo.id)
  const account = accounts.find((a) => a.installation === repo.installation)
  const previous = accounts.filter(
    (a) =>
      a.installation !== repo.installation &&
      !['canceled', 'expired', 'incomplete_expired'].includes(a.state),
  )
  const checkout = async () => {
    set(true)
    try {
      const session = await api('/api/repos/' + repo.id + '/checkout', {})
      location.assign(session.url)
    } catch (e) {
      setToast(e.message)
      set(false)
    }
  }
  const available = ['free', 'pending', 'incomplete_expired', 'canceled', 'expired'].includes(
    plan.status,
  )
  return (
    <section className="panel pad stack usage">
      <h2>AI subscription {plan.live ? '' : '· Test mode'}</h2>
      {previous.length > 0 && (
        <>
          <p className="warn">
            You have a billing account from an earlier installation. Reinstalling Relay does not cancel a
            subscription. Check for recurring payments before starting a new plan.
          </p>
          {previous.map((a) => (
            <PortalLink key={a.id} account={a} api={api}>
              Check previous installation #{a.installation} · {a.state}
            </PortalLink>
          ))}
        </>
      )}
      <p>
        Local checks are free. A monthly subscription covers {plan.limit.toLocaleString()} AI requests
        for <b>{repo.name}</b>. Relay stops at the limit. There are no automatic top-ups.
      </p>
      {plan.active ? (
        <>
          <UsageBar label="This billing period" calls={plan.calls} limit={plan.limit} />
          <p>
            {plan.ending ? 'Access ends' : 'Next renewal'} on {new Date(plan.until).toLocaleDateString()}
            . Switching to local checks keeps this subscription. Use the billing portal to cancel.
          </p>
        </>
      ) : (
        <>
          {repo.verifier === 'model' && (
            <p role="status" className="warn">
              AI review is on hold. Activate the plan or select free local checks below.
            </p>
          )}
          {plan.claimed && (
            <p>
              Subscription status ·{' '}
              {plan.status === 'active' ? 'Awaiting renewal' : plan.status.replaceAll('_', ' ')}
            </p>
          )}
          {available && (!plan.claimed || plan.payer) && (
            <>
              <p>
                Review the price and recurring payment terms on Stripe before subscribing. The GitHub
                account starting checkout will manage billing.
              </p>
              <button className="btn primary" disabled={pending || busy} onClick={checkout}>
                Review plan on Stripe <ExternalLink size={16} />
              </button>
            </>
          )}
        </>
      )}
      {plan.claimed && !plan.payer && <p>The original billing owner manages this subscription.</p>}
      {plan.payer && (
        <>
          {account && (
            <PortalLink api={api} account={account}>
              Manage subscription and invoices
            </PortalLink>
          )}
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              mutate('/billing/refresh', {}, 'Billing status refreshed.').catch((e) =>
                setToast(e.message),
              )
            }
          >
            Refresh billing status
          </button>
        </>
      )}
    </section>
  )
}
export function Billing(props) {
  const { repo, usage, plan, user, mutate, busy, setToast } = props
  const [limit, set] = useState(String(usage.limit))
  const save = (value) =>
    mutate('/budget', { limit: value }, 'Daily limit saved.').catch((e) => setToast(e.message))
  const valid =
    limit.trim() !== '' &&
    Number.isInteger(Number(limit)) &&
    Number(limit) >= 0 &&
    Number(limit) <= usage.maximum
  if (!user.provider && !plan && !usage.days.length) return null
  const sum = (key) => usage.days.reduce((n, d) => n + Number(d[key] ?? 0), 0).toLocaleString()
  const measured = usage.days.some((d) => d.measured > 0)
  return (
    <>
      {plan && <Subscription {...props} />}
      <section className="panel pad stack usage">
        <h2>AI usage and limits</h2>
        <UsageBar label="Today · UTC" calls={usage.calls} limit={usage.limit} />
        <p>
          {sum('calls')} requests in the last 7 days. Failed attempts count. Local checks and cached
          results use no requests.
        </p>
        <p>
          {measured ? (
            <>
              <strong>
                {sum('input_tokens')} input · {sum('output_tokens')} output tokens
              </strong>
              <br />
              Provider counts available for {sum('measured')} of {sum('calls')} review requests in the
              last 7 days.
            </>
          ) : (
            'No provider token counts available for reviews in the last 7 days.'
          )}{' '}
          Excludes coding runs and unreported usage.
        </p>
        <label>
          Daily AI request limit
          <input
            type="number"
            min="0"
            max={usage.maximum}
            value={limit}
            onChange={(e) => set(e.target.value)}
          />
          <small>
            Set 0 to pause new requests. The daily counter resets at midnight UTC. The host allows up to{' '}
            {usage.maximum} a day.
          </small>
        </label>
        <button
          className="btn"
          disabled={!valid || busy || Number(limit) === usage.limit}
          onClick={() => save(Number(limit))}
        >
          Save daily limit
        </button>
        {repo.model_limit !== null && (
          <button className="link" disabled={busy} onClick={() => save(null)}>
            Use host limit
          </button>
        )}
      </section>
    </>
  )
}
