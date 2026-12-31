import { Plans, LocalReport } from './Coordination.jsx'
import React, { useState, useEffect, useRef, useContext, createContext } from 'react'
import { createRoot } from 'react-dom/client'
import { Runs } from './Runs.jsx'
import {
  LayoutDashboard,
  GitPullRequest,
  LockKeyhole,
  Bot,
  Activity,
  Settings,
  BookOpen,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  Search,
  Bell,
  Plus,
  Menu,
  X,
  ShieldCheck,
  Check,
  GitBranch,
  Expand,
  Shrink,
  Copy,
  RefreshCw,
  Pause,
  TriangleAlert,
  Info,
  CircleCheck,
  Layers,
  Link2,
  LoaderCircle,
  ExternalLink,
  Workflow,
  Shield,
  Download,
  Eye,
  Waypoints,
  CirclePlay,
} from 'lucide-react'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import codex from '@lobehub/icons-static-svg/icons/openai.svg'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg'
import antigravity from '@lobehub/icons-static-svg/icons/antigravity-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import github from '@lobehub/icons-static-svg/icons/github.svg'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './style.css'
import { Billing, Subscriptions } from './Billing.jsx'
import { ActivityLog } from './ActivityLog.jsx'
import {
  VerificationChoice,
  VerifySettings,
  ReviewActions,
  ReviewInbox,
  policyBody,
} from './Verification.jsx'

const Store = createContext()
const useApp = () => useContext(Store)
const nav = [
  ['Overview', LayoutDashboard],
  ['Pull requests', GitPullRequest],
  ['Conflicts', Waypoints],
  ['File leases', LockKeyhole],
  ['Agents', Bot],
  ['Runs', Workflow],
  ['Activity log', Activity],
  ['Settings', Settings],
  ['Quick start', BookOpen],
]
const logos = {
  'Claude Code': claude,
  Codex: codex,
  Cursor: cursor,
  Antigravity: antigravity,
  Gemini: gemini,
}
const gh = <img src={github} width="20" alt="GitHub" />
const colors = {
  Verified: 'green',
  Verifying: 'blue',
  Overlap: 'orange',
  Blocked: 'red',
  'Spec drift': 'red',
  'Needs review': 'orange',
  'Changes requested': 'red',
  Error: 'red',
}
const blocked = (p) => !['Verified', 'Verifying'].includes(p.status)
const ago = (t) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(t)) / 60000))
  return m < 1
    ? 'Just now'
    : m < 60
      ? m + 'm ago'
      : m < 1440
        ? Math.floor(m / 60) + 'h ago'
        : Math.floor(m / 1440) + 'd ago'
}
function reviewDelay(repo, jobs) {
  if (repo.github_retry_at)
    return (
      'GitHub is limiting requests. Relay will retry queued checks automatically after ' +
      new Date(repo.github_retry_at).toLocaleString() +
      (repo.paused ? '.' : '. You can still reserve files.')
    )
  const failed = jobs.find((j) => j.error && !j.running)
  if (failed)
    return (
      'Verification delayed. ' +
      failed.error +
      '. ' +
      (new Date(failed.due) > new Date()
        ? 'Next retry after ' + new Date(failed.due).toLocaleString() + '.'
        : 'Waiting for a worker to retry.')
    )
  if (jobs.some((j) => j.abandoned || j.overdue))
    return 'Review delayed. A check is waiting for a worker. If this continues, ask the service operator to check the queue.'
  return ''
}
const remaining = (t) => {
  const m = Math.max(0, Math.ceil((new Date(t) - Date.now()) / 60000))
  return m > 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'
}
const owner = (r) => r.name.split('/').map((x) => x.trim())
async function api(url, data, signal) {
  const response = await fetch(
    url,
    data === undefined
      ? { signal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) },
  )
  const json = await response.json().catch(() => {
    throw Object.assign(
      new Error('RELAY did not return a valid reply. Check the connection and retry.'),
      { status: response.status },
    )
  })
  if (!response.ok)
    throw Object.assign(new Error(json.error || 'Request failed'), {
      status: response.status,
      publicFree: json.publicFree === true,
      conflict: json.conflict,
    })
  return json
}
// A sleeping host may return an HTML loading page or a gateway error.
// Retry only the initial read. Never replay a user's approval or other writes.
async function loadSession(report) {
  for (const delay of [1000, 2000, 4000, 8000, 16000, 0]) {
    try {
      return await api('/api/me', undefined, AbortSignal.timeout(12000))
    } catch (e) {
      if (e.status >= 400 && e.status < 500) throw e
      if (!delay) throw Error('RELAY is still unavailable. Reload this page to try again.')
      report('Waiting for RELAY to respond. Retrying…')
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}
function Logo() {
  return (
    <div className="logo">
      <img src="/icon.svg" width="33" alt="" />
      Relay
    </div>
  )
}
function Agent({ name, size = 21 }) {
  return (
    <span className="agent">
      {logos[name] ? <img src={logos[name]} width={size} height={size} alt="" /> : <Bot size={size} />}
      <span>{name}</span>
    </span>
  )
}
function Badge({ status }) {
  const Icon =
    status === 'Verified' ? CircleCheck : status === 'Verifying' ? LoaderCircle : TriangleAlert
  return (
    <span className={'badge ' + colors[status]}>
      <Icon size={14} className={status === 'Verifying' ? 'spin' : ''} />
      {status}
    </span>
  )
}
function CopyBox({ value }) {
  const [done, set] = useState(false)
  return (
    <div className="copy">
      <code>{value}</code>
      <button
        className="icon"
        aria-label="Copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set(true)
            setTimeout(() => set(false), 1500)
          } catch {
            set(false)
          }
        }}
      >
        {done ? <Check /> : <Copy />}
      </button>
    </div>
  )
}
function Empty({ children }) {
  return (
    <div className="empty">
      <Layers />
      {children}
    </div>
  )
}
function Button({ children, primary, ...props }) {
  return (
    <button className={primary ? 'btn primary' : 'btn'} {...props}>
      {children}
    </button>
  )
}
const signInMessages = new Map([
  ['expired', 'This sign-in link expired or was already used. Start again from this tab.'],
  ['cancelled', 'You cancelled GitHub sign-in. You can try again when you’re ready.'],
  [
    'restricted',
    'This workspace is private. Use an authorized GitHub account with access to the repository.',
  ],
  ['unavailable', 'Relay could not finish signing you in. Wait a moment and try again.'],
])
function SessionControls({ user }) {
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  if (user.demo || (user.practice && !user.hosted)) return null
  async function logout(everywhere) {
    setPending(true)
    try {
      await api('/api/logout', { everywhere })
      location.replace('/')
    } catch (e) {
      if (e.status === 401) return location.replace('/')
      setError('Could not confirm sign-out. Check your connection and try again.')
      setPending(false)
    }
  }
  return (
    <div className="session-actions">
      {confirm ? (
        <>
          <p>
            Sign @{user.login} out of Relay on all devices, including this one? Connected agents will
            keep working.
          </p>
          <Button primary disabled={pending} onClick={() => logout(true)}>
            Confirm sign out everywhere
          </Button>
          <Button disabled={pending} onClick={() => setConfirm(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <>
          <Button disabled={pending} onClick={() => logout(false)}>
            Sign out
          </Button>
          {user.userId && (
            <Button disabled={pending} onClick={() => setConfirm(true)}>
              Sign out everywhere
            </Button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
    </div>
  )
}
function Login({ user, error, publicFree = user?.publicFree, afterInstall = false }) {
  const [method, setMethod] = useState('core')
  const [mixed, setMixed] = useState(false)
  const [selected, choose] = useState('')
  const [failure, setFailure] = useState('')
  const [pending, setPending] = useState(false)
  const [filter, setFilter] = useState('')
  const choices = (user?.repos || []).filter((r) =>
    r.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  const githubSignIn = (
    <a
      className={user && (publicFree || user.repos.length) ? 'btn' : 'btn primary'}
      href={publicFree && user ? '/auth/github?setup=1' : '/auth/github'}
      aria-describedby={publicFree && !user ? 'github-sign-in-notice' : undefined}
    >
      <img src={github} width="20" alt="" />
      {user ? 'Refresh GitHub access' : publicFree ? 'Sign in on github.com' : 'Continue with GitHub'}
    </a>
  )
  const selectedRepo = choices.find((r) => r.id === selected)
  async function connect() {
    setPending(true)
    try {
      await api('/api/repos/' + selected + '/connect', policyBody(method, user.provider, mixed))
      localStorage.repo = selected
      if (publicFree) return location.replace('/')
      if (user.billing && method === 'model') location.hash = 'Settings'
      location.reload()
    } catch (e) {
      setFailure(e.message)
      setPending(false)
    }
  }
  return (
    <div className={publicFree ? 'entry free-entry' : 'entry'}>
      <section className="panel">
        <Logo />
        <h1>
          {publicFree
            ? !user
              ? 'Coordinate your coding agents'
              : user.repos.length
                ? 'Choose a repository'
                : 'Connect GitHub to Relay'
            : user?.stagingReviewer
              ? 'Review access pending'
              : user
                ? 'Connect a repository'
                : 'Keep coding agents in sync'}
        </h1>
        {error && (
          <div role="alert" className="warn">
            {error}
          </div>
        )}
        {publicFree ? (
          <>
            <p className="free-intro">
              {!user
                ? 'Help AI agents share files, spot duplicate work and review changes together before you merge.'
                : user.repos.length
                  ? 'Choose one repository you administer. Each has its own agents, file reservations and reviews.'
                  : user.installationState === 'suspended'
                    ? 'GitHub reports that your installation is suspended. Ask its owner to restore access, then refresh.'
                    : user.installationState === 'present'
                      ? 'No new repositories are available. Check the app’s repository selection and your GitHub administrator access. Reviewers need a team invitation.'
                      : 'Install Relay on a personal or organization account. Choose “Only select repositories” on GitHub.'}
            </p>
            {!pending && (
              <a className="demo-invite" href="/demo">
                <CirclePlay size={26} aria-hidden="true" />
                <span>
                  <strong>Try Relay · Fix a double discount</strong>
                  <small>
                    Two agents turned $100 into $81. Can you get it back to $90? No sign-in needed.
                  </small>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            {!user && (
              <>
                <p id="github-sign-in-notice">
                  Relay is independent of GitHub. You’ll sign in on github.com and return to Relay. Relay
                  never asks for your GitHub password or verification code.
                </p>
                {githubSignIn}
                <ol className="free-steps">
                  <li>Review the access Relay requests on GitHub.</li>
                  <li>Install the app on one repository.</li>
                  <li>Connect one project and add your first agent.</li>
                </ol>
              </>
            )}
            <div className="free-explain">
              <strong>Use a private test repository only for now.</strong>
              <p>Keep production code, secrets and customer data out of it.</p>
              <p>
                Relay reads code, issues and pull requests, publishes checks and stores activity and
                review history. It cannot push or merge. Checks run without an external AI provider.
              </p>
            </div>
            <p className="free-choice">
              Pause stops new reservations and renewals. Connected agents must follow stop signals.
              Require the Relay check in GitHub to block merges.
            </p>
          </>
        ) : (
          <p>
            {!user
              ? 'Reserve files, catch duplicate fixes and check each pull request against its issue.'
              : user.stagingReviewer
                ? 'Ask the owner to turn on team access. Then refresh GitHub access to open your review inbox.'
                : user.practice
                  ? 'Install the app on your training repository, then refresh GitHub access. The Git lesson verifier runs without an external model.'
                  : 'Choose a GitHub repository you administer. Each repository has its own agents, reservations and review policy.'}
          </p>
        )}
        {!!user?.repos.length && (
          <>
            {publicFree && user.repos.length > 5 && (
              <label>
                Find a repository
                <input
                  type="search"
                  value={filter}
                  placeholder="Owner or repository name"
                  onChange={(e) => {
                    setFilter(e.target.value)
                    choose('')
                    setFailure('')
                  }}
                />
                <small role="status">
                  {choices.length} of {user.repos.length} available
                </small>
              </label>
            )}
            <label>
              GitHub repository
              <select
                disabled={pending || !choices.length}
                value={selected}
                onChange={(e) => {
                  choose(e.target.value)
                  setFailure('')
                }}
              >
                <option value="">Select a repository</option>
                {choices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {publicFree && selectedRepo && (
              <p className="free-choice">
                Relay will check open pull requests in <strong>{selectedRepo.name}</strong>. GitHub
                branch rules stay unchanged.
              </p>
            )}
            {!user.practice && (
              <VerificationChoice
                publicFree={publicFree}
                billing={user.billing}
                value={method}
                onChange={setMethod}
                provider={user.provider}
                mixed={mixed}
                onMixed={setMixed}
              />
            )}
            {failure && (
              <div role="alert" className="warn">
                {failure}
              </div>
            )}
            <Button primary disabled={!selectedRepo || pending} onClick={connect}>
              {gh}
              {pending ? 'Connecting…' : 'Connect repository'}
            </Button>
          </>
        )}
        <Subscriptions api={api} user={user} />
        {publicFree && user && (
          <details className="free-help">
            <summary>Missing a repository?</summary>
            <p>
              Check that you signed in with the right GitHub account. Add the repository to Relay’s
              installation and check that it is active and unarchived. An organization owner may need to
              approve your request. Then refresh GitHub access.
            </p>
            <p>
              Joining as a reviewer? Ask the administrator to enable team access. You need GitHub write
              access and a fresh sign-in.
            </p>
          </details>
        )}
        {user?.install && (
          <a className={publicFree && !user.repos.length ? 'btn primary' : 'btn'} href={user.install}>
            Install the GitHub App <ExternalLink />
          </a>
        )}
        {(!publicFree || user) && githubSignIn}
        {afterInstall && user?.connected.length > 0 && (
          <a className="btn" href="/">
            Open existing workspace
          </a>
        )}
        {publicFree && (
          <small>
            For help or data removal, message the author of the RELAY launch post on LinkedIn. Removing
            the app archives history. Never send keys or code.
          </small>
        )}
        {user ? (
          <>
            <small>Signed in as @{user.login}</small>
            <SessionControls user={user} />
          </>
        ) : publicFree ? null : (
          <small>
            Sign in on github.com. Relay will never ask for your GitHub password or a verification code.
          </small>
        )}
      </section>
    </div>
  )
}
function Shell() {
  const [free, setFree] = useState(false)
  const [afterInstall, setAfterInstall] = useState(false)
  const [user, setUser] = useState(),
    [data, setData] = useState(),
    [err, setErr] = useState(''),
    [id, setId] = useState()
  const [page, setPage] = useState(
    nav.find(([name]) => name === decodeURIComponent(location.hash.slice(1)))?.[0] || 'Overview',
  )
  const [modal, open] = useState(null),
    [menu, setMenu] = useState(false),
    [toast, setToast] = useState(''),
    [busy, setBusy] = useState(false)
  const seq = useRef(0)
  const base = '/api/repos/' + id
  async function refresh() {
    const n = ++seq.current
    try {
      const d = await api(base + '?activity=latest')
      if (seq.current === n) {
        setData(d)
        setErr('')
      }
    } catch (e) {
      if (seq.current !== n) return
      if ([401, 403, 404].includes(e.status)) {
        setId(undefined)
        setData(null)
        setUser(null)
        open(null)
        setErr(
          e.status === 401
            ? 'Your Relay session ended. Sign in again to continue.'
            : 'Repository access changed. Refresh GitHub access to continue.',
        )
      } else setErr('Connection interrupted. Retrying…')
    }
  }
  useEffect(() => {
    const result = signInMessages.get(new URLSearchParams(location.search).get('signin'))
    if (result) history.replaceState(null, '', '/')
    loadSession(setErr)
      .then((u) => {
        setErr('')
        setUser(u)
        setFree(u.publicFree)
        if (u.publicFree && new URLSearchParams(location.search).get('setup') === 'github') {
          setAfterInstall(true)
          return
        }
        if (result) {
          setToast(result + ' Still signed in as @' + u.login + '.')
          if (!u.connected.length) setErr(result)
        }
        const returning = new URLSearchParams(location.search).get('billing')
        if (returning && u.connected.includes(returning)) {
          localStorage.repo = returning
          window.history.replaceState(null, '', '/#Settings')
        }
        setId(u.connected.includes(localStorage.repo) ? localStorage.repo : u.connected[0])
      })
      .catch((e) => {
        setUser(null)
        setFree(e.publicFree)
        if (result) setErr(result)
        else setErr(e.status === 401 ? '' : e.message)
      })
  }, [])
  useEffect(() => {
    if (id) {
      refresh()
      const timer = setInterval(refresh, 8000)
      return () => clearInterval(timer)
    }
  }, [id])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 3000)
      return () => clearTimeout(t)
    }
  }, [toast])
  useEffect(() => {
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        open({ type: 'Search' })
      }
      if (e.key === 'Escape') {
        open(null)
        setMenu(false)
      }
    }
    function back() {
      setPage(nav.find(([n]) => n === decodeURIComponent(location.hash.slice(1)))?.[0] || 'Overview')
      open(null)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('hashchange', back)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('hashchange', back)
    }
  }, [])
  const go = (p) => {
    location.hash = p
    setPage(p)
    open(null)
    setMenu(false)
    window.scrollTo(0, 0)
  }
  async function mutate(path, body = {}, success) {
    if (busy) return
    setBusy(true)
    try {
      const r = await api(base + path, body)
      await refresh()
      if (success) setToast(success)
      return r
    } finally {
      setBusy(false)
    }
  }
  if (user && afterInstall)
    return (
      <Login
        afterInstall
        user={{ ...user, repos: user.repos.filter((r) => !user.connected.includes(r.id)) }}
      />
    )
  if (user === null || (user && !user.connected.length))
    return <Login user={user} publicFree={free} error={err} />
  if (!data)
    return (
      <div className="entry">
        <Logo />
        {err ? <p role="status">{err}</p> : <LoaderCircle className="spin" />}
      </div>
    )
  if (data.reviewOnly)
    return (
      <ReviewInbox
        subscriptions={<Subscriptions api={api} user={user} />}
        data={data}
        user={user}
        mutate={mutate}
        busy={busy}
        error={err || toast}
        sessionControls={<SessionControls user={user} />}
        connect={
          <Login user={{ ...user, repos: user.repos.filter((r) => !user.connected.includes(r.id)) }} />
        }
      />
    )
  const { repo, pulls, agents, leases, events, jobs } = data
  const delayed = reviewDelay(repo, jobs)
  const attention = pulls.filter(blocked)
  const popup = (type, item) => open({ type, item })
  const pr = (item) => popup('Pull request', item)
  const newLease = () => (repo.managed_only ? go('Runs') : popup('New lease'))
  const values = {
    ...data,
    user,
    go,
    open,
    popup,
    pr,
    mutate,
    busy,
    setToast,
    attention,
    newLease,
    refresh,
  }
  return (
    <Store.Provider value={values}>
      {menu && <button aria-label="Close menu" className="shade" onClick={() => setMenu(false)} />}
      <aside className={menu ? 'show' : ''}>
        <Logo />
        <div className="navlist">
          {nav
            .slice(0, 7)
            .filter(([name]) => name !== 'Runs' || data.runs)
            .map(([name, Icon]) => (
              <button
                className={page === name ? 'nav active' : 'nav'}
                key={name}
                onClick={() => go(name)}
              >
                <Icon />
                {name}
                {name === 'Pull requests' && <span className="count">{pulls.length}</span>}
              </button>
            ))}
        </div>
        <div className="bottom">
          {user.demo && (
            <button className="sandbox" onClick={() => popup('Connect GitHub')}>
              <span>
                <span className="dot" />
                Demo workspace
              </span>
              <small>
                Connect GitHub <ArrowRight size={14} />
              </small>
            </button>
          )}
          {nav
            .slice(7)
            .reverse()
            .map(([name, Icon]) => (
              <button
                key={name}
                className={page === name ? 'nav active' : 'nav'}
                onClick={() => go(name)}
              >
                <Icon />
                {name}
                {name === 'Quick start' && <ArrowUpRight className="end" size={15} />}
              </button>
            ))}
        </div>
        <button className="profile" onClick={() => popup('Account')}>
          <span className="avatar">{user.demo ? 'AM' : user.login.slice(0, 2).toUpperCase()}</span>
          <span>
            {user.login}
            <small>Administrator</small>
          </span>
          <ChevronsUpDown className="end" size={16} />
        </button>
      </aside>
      <div className="body">
        <header>
          <button className="icon mobile" aria-label="Menu" onClick={() => setMenu(true)}>
            <Menu />
          </button>
          <button className="repo" onClick={() => popup('Repositories')}>
            {gh}
            <span>{owner(repo)[0]}</span>
            <i>/</i>
            <b>{owner(repo)[1]}</b>
            <ChevronDown size={15} />
          </button>
          <div className="tools">
            <button className="search" onClick={() => popup('Search')}>
              <Search size={16} />
              <span>Search...</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon bell"
              aria-label="Notifications"
              onClick={() => popup('Notifications')}
            >
              <Bell size={19} />
              {attention.length > 0 && <i />}
            </button>
          </div>
        </header>
        <main>
          {user.practice && (
            <div className="labHint">
              <span>
                <b>Private practice</b> · {user.practice} · Main is untouched. Select a PR to see the
                review.
              </span>
              <a
                className="link"
                href={'https://github.com/' + repo.name + '/pulls'}
                target="_blank"
                rel="noreferrer"
              >
                View on GitHub <ExternalLink size={14} />
              </a>
            </div>
          )}
          {err && <div className="warn">{err}</div>}
          {delayed && (
            <div className="warn" role="status">
              {delayed} <button onClick={() => popup('System status')}>View queue</button>
            </div>
          )}
          {repo.paused && (
            <div className="warn">
              Lease requests are paused. <button onClick={() => go('Settings')}>Manage settings</button>
            </div>
          )}
          <div className="pageTitle">
            <h1>{page}</h1>
            <div className="actions">
              {page === 'Overview' && (
                <button className="health" onClick={() => popup('System status')}>
                  <span className={err || delayed ? 'dot delayed' : 'dot'} />
                  {err
                    ? 'Reconnecting'
                    : delayed
                      ? 'Review delayed'
                      : user.practice
                        ? 'Practice mode'
                        : 'System online'}
                </button>
              )}
              {['Overview', 'File leases'].includes(page) && (
                <Button primary disabled={repo.paused} onClick={newLease}>
                  <Plus />
                  {repo.managed_only ? 'Manage runs' : 'New lease'}
                </Button>
              )}
              {page === 'Agents' && (
                <Button primary onClick={() => popup('Add agent')}>
                  <Plus />
                  Add agent
                </Button>
              )}
              {page === 'Pull requests' && !user.demo && (
                <Button
                  onClick={() =>
                    mutate('/sync', {}, 'Verification requested').catch((e) => setToast(e.message))
                  }
                >
                  <RefreshCw />
                  Recheck all
                </Button>
              )}
            </div>
          </div>
          {page === 'Overview' ? (
            <>
              <ConflictSummary />
              {user.publicFree ? (
                <FirstSteps key={repo.id} />
              ) : (
                !user.demo &&
                !user.practice &&
                agents.filter((a) => canWork(a) && a.last_contact).length < 2 && <SetupProgress />
              )}
              <Metrics />
              <MapPanel />
              <Pulls summary />
            </>
          ) : page === 'Pull requests' ? (
            <Pulls />
          ) : page === 'Conflicts' ? (
            <Conflicts />
          ) : page === 'File leases' ? (
            <div className="stack">
              <Plans leases={leases} />
              <Leases />
              <WaitingList />
            </div>
          ) : page === 'Agents' ? (
            <Agents />
          ) : page === 'Runs' && data.runs ? (
            <Runs key={repo.id} {...values} />
          ) : page === 'Activity log' ? (
            <>
              <ConflictSummary />
              <ActivityLog key={repo.id} repo={repo.id} latest={events[0]?.id} />
            </>
          ) : page === 'Settings' ? (
            <SettingsPage />
          ) : (
            <Guide />
          )}
        </main>
      </div>
      {modal && <WindowFrame key={modal.type + (modal.item?.num || '')} {...modal} />}
      {toast && (
        <div className="toast" role="status">
          <Info size={17} />
          {toast}
        </div>
      )}
    </Store.Provider>
  )
}
function Spark({ values, color, name }) {
  const points = values.map((v, i) => [
    i * (96 / (values.length - 1)),
    34 - (v / Math.max(...values, 1)) * 28,
  ])
  const d = points.reduce((s, [x, y], i) => {
    if (!i) return 'M0 ' + y
    const [a, b] = points[i - 1]
    return s + ` C${(a + x) / 2},${b} ${(a + x) / 2},${y} ${x},${y}`
  }, '')
  return (
    <svg className="spark" viewBox="-2 0 100 39" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={name} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".2" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + ' V39 H0Z'} fill={'url(#' + name + ')'} />
      <path
        d={d}
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
function Metrics() {
  const { leases, pulls, series, go, history, user } = useApp()
  const values = (kind) =>
    Array.from({ length: 12 }, (_, i) =>
      series
        .filter((x) => x.kind === kind && Math.floor(x.hour / 2) === 11 - i)
        .reduce((n, x) => n + x.n, 0),
    )
  const items = [
    [Bot, 'Active agents', new Set(leases.map((l) => l.agent)).size, '#7560f6', 'lease', 'Agents'],
    [LockKeyhole, 'Active leases', leases.length, '#3787f5', 'held', 'File leases'],
    [GitPullRequest, 'Open PRs', pulls.length, '#16b085', 'merged', 'Pull requests'],
    [
      ShieldCheck,
      'Collisions stopped',
      values('collision').reduce((a, b) => a + b, 0),
      '#f38b36',
      'collision',
      'Activity log',
    ],
  ]
  const chart = (kind) =>
    user.demo
      ? values(kind === 'held' ? 'verified' : kind)
      : kind === 'held'
        ? history.map((x) => x.held)
        : kind === 'lease'
          ? history.map((x) => x.workers)
          : values(kind)
  return (
    <div className="metrics">
      {items.map(([Icon, name, num, color, kind, page]) => (
        <button
          key={name}
          className="panel metric"
          onClick={() => go(page)}
          title={`${name} · ${user.demo ? 'sample trend' : kind === 'merged' ? 'merges' : name.toLowerCase()} over 24 hours`}
        >
          <div>
            <span style={{ background: color + '17', color }}>
              <Icon size={18} />
            </span>
            {name}
          </div>
          <strong>{num}</strong>
          {kind === 'collision' && <small>24h</small>}
          <Spark name={kind} color={color} values={chart(kind)} />
        </button>
      ))}
    </div>
  )
}
function MapPanel({ expanded = false }) {
  const { pulls, leases, agents, repo, pr, popup, open, go, user } = useApp()
  const lanes = agents
    .filter(canWork)
    .map((a) => ({
      a,
      p: pulls.find((p) => p.agent === a.name),
      l: leases.find((l) => l.agent === a.id),
    }))
    .filter((x) => x.p || x.l)
    .sort((a, b) => (b.p?.num || 0) - (a.p?.num || 0))
    .slice(0, expanded ? 30 : 4)
  const n = lanes.length
  const [focus, setFocus] = useState(null)
  return (
    <section className={'panel map' + (expanded ? ' expanded' : '')}>
      <div className="panelHead">
        <h2>Agent map</h2>
        <span className="live">
          <span className="dot" />
          Live
        </span>
        <div className="legend">
          {['Verified', 'Verifying', 'Blocked'].map((label, i) => (
            <span key={label}>
              <i style={{ background: ['#17b47f', '#5980f7', '#f5a044'][i] }} />
              {label}
            </span>
          ))}
        </div>
        <button
          className="icon expand"
          aria-label={expanded ? 'Close map' : 'Expand map'}
          onClick={() => (expanded ? open(null) : popup('Agent map'))}
        >
          {expanded ? <Shrink /> : <Expand />}
        </button>
      </div>
      {!n ? (
        <Empty>
          <span>No work in progress</span>
          {user.publicFree ? (
            <a className="link" href="/demo#map">
              Explore a sample agent map <ArrowRight size={14} />
            </a>
          ) : (
            <Button onClick={() => go('Agents')}>Set up agents</Button>
          )}
        </Empty>
      ) : (
        <div className="canvas" style={{ '--rows': n }}>
          {lanes.map(({ a, p, l }, i) => {
            const y = (i + 0.5) * 60,
              mid = n * 30
            const color = ['#8963ee', '#4987fa', '#f4a144', '#23b795'][i % 4]
            const state = p?.status === 'Verified' ? 0 : p && blocked(p) ? 2 : 1
            const bend = (i % 2 ? 1 : -1) * 10
            const d = `M 0 ${y} H 50 C 110 ${y} 104 ${y + bend} 158 ${y + bend} S 195 ${y} 255 ${y} H 520 C 590 ${y} 626 ${y} 683 ${y}`
            const tail = `M 683 ${y} C 825 ${y} 765 ${mid} 945 ${mid} H 1000`
            const select = () => (p ? pr(p) : popup('Lease details', l))
            const tint = ['#13ae79', '#497cf3', '#ed9129'][state]
            return (
              <div
                key={a.id}
                className={'lane' + (focus !== null && focus !== i ? ' fade' : '')}
                style={{ '--y': ((i + 0.5) / n) * 100 + '%', '--color': color, '--tint': tint }}
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(null)}
              >
                <div className="tracks">
                  <svg
                    width="100%"
                    height="100%"
                    viewBox={`0 0 1000 ${n * 60}`}
                    preserveAspectRatio="none"
                  >
                    <path
                      d={tail}
                      stroke={state ? '#c8ccdb' : color}
                      strokeDasharray={state ? '4 6' : undefined}
                    />
                    <path d={d} stroke={color} />
                    <circle r="3" fill={color}>
                      <animateMotion dur={4 + i + 's'} path={d} repeatCount="indefinite" />
                    </circle>
                  </svg>
                  <span
                    className="commit"
                    style={{ left: '15.8%', top: `calc(var(--y) + ${bend}px)` }}
                  />
                  {i % 2 === 0 && <span className="commit" style={{ left: '6%' }} />}
                  <span className="commit" style={{ left: '57%' }} />
                  <button className="state" title={p?.status || 'Leased'} onClick={select}>
                    {state === 0 ? (
                      <Check />
                    ) : state === 1 ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      <TriangleAlert />
                    )}
                  </button>
                </div>
                <button className="node" onClick={() => popup('Agent details', a)}>
                  <Agent name={a.name} size={20} />
                </button>
                <button className="prnode" onClick={select}>
                  <GitPullRequest size={15} />
                  {p && <b>#{p.num}</b>}
                  <span>{p?.branch || l?.paths[0]}</span>
                </button>
              </div>
            )
          })}
          <button className="mainnode" onClick={() => popup('System status')}>
            {gh}
            {user.practice ? 'practice' : repo.branch}
          </button>
        </div>
      )}
    </section>
  )
}

function Pulls({ summary }) {
  const { pulls, pr, go } = useApp()
  const [filter, set] = useState('All'),
    [q, query] = useState('')
  const list = pulls.filter(
    (p) =>
      (filter === 'All' || (filter === 'Blocked' ? blocked(p) : p.status === filter)) &&
      [p.title, p.agent, p.num, p.branch, p.issue]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase().replace(/^#/, '')),
  )
  return (
    <section className="panel">
      {summary ? (
        <div className="panelHead">
          <h2>Pull requests</h2>
          <span className="count">{pulls.length}</span>
          <button className="link end" onClick={() => go('Pull requests')}>
            View all <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <div className="toolbar">
          <div className="filters">
            {['All', 'Verified', 'Verifying', 'Blocked'].map((f) => (
              <button key={f} className={f === filter ? 'selected' : ''} onClick={() => set(f)}>
                {f}
              </button>
            ))}
          </div>
          <input value={q} placeholder="Find a pull request" onChange={(e) => query(e.target.value)} />
        </div>
      )}
      <div className="table prtable">
        <div className="trow th">
          <span>Pull request</span>
          <span>Agent</span>
          <span>Verification</span>
          <span>Updated</span>
          <span />
        </div>
        {(summary ? list.slice(0, 5) : list).map((p) => (
          <button key={p.num} className="trow" onClick={() => pr(p)}>
            <span className="prtitle">
              <GitPullRequest size={17} />
              <span>{p.title}</span>
              <small>#{p.num}</small>
            </span>
            <Agent name={p.agent} size={17} />
            <Badge status={p.status} />
            <span className="muted">{ago(p.updated)}</span>
            <ChevronRight size={16} />
          </button>
        ))}
        {!list.length && (
          <Empty>{pulls.length ? 'No matching PRs' : 'Open pull requests will appear here.'}</Empty>
        )}
      </div>
    </section>
  )
}
function WaitingList() {
  const { waiting, mutate, busy, setToast, repo } = useApp()
  const [confirm, set] = useState(null)
  return (
    <section className="panel">
      <div className="panelHead">
        <h2>Waiting for files</h2>
        <span className="count">{waiting.length}</span>
      </div>
      {waiting.map((w) => (
        <div key={w.id} className="listitem">
          <div>
            <b>
              {w.name} · #{w.issue}
            </b>
            <small>
              {w.paths.join(', ')}
              {w.section && ' · ' + w.section}
            </small>
            <small>
              Wait expires in {remaining(w.expires)} · {w.ttl} min once reserved
            </small>
          </div>
          <Button
            className="btn end"
            disabled={busy}
            onClick={() => {
              if (confirm !== w.id) return set(w.id)
              mutate('/leases/' + w.id + '/cancel', {}, 'Waiting request cancelled').catch((e) =>
                setToast(e.message),
              )
            }}
          >
            {confirm === w.id ? 'Confirm' : 'Cancel'}
          </Button>
        </div>
      ))}
      <p className="explain">
        {repo.paused
          ? 'Handoffs are paused. Waiting requests still expire.'
          : 'When a file becomes available, Relay reserves it for the first eligible agent in line. Unrelated work can start immediately.'}
      </p>
    </section>
  )
}
function Leases({ subset }) {
  const { leases, popup } = useApp()
  return (
    <section className="panel">
      {!subset && (
        <div className="panelHead">
          <h2>Reserved files</h2>
          <span className="count">{leases.length}</span>
        </div>
      )}
      {(subset || leases).map((l) => (
        <button className="listitem" key={l.id} onClick={() => popup('Lease details', l)}>
          <LockKeyhole />
          <div>
            <b>
              {l.paths[0]} {l.paths.length > 1 ? ' +' + (l.paths.length - 1) : ''}
            </b>
            <small>
              Issue #{l.issue} · {l.name}
              {l.section && ' · ' + l.section}
            </small>
          </div>
          <span className="end">{remaining(l.expires)} left</span>
          <ChevronRight />
        </button>
      ))}
      {!(subset || leases).length && <Empty>No active leases</Empty>}
    </section>
  )
}
function FirstSteps() {
  const { agents, leases, pulls, repo, go, popup } = useApp()
  const active = agents.filter(canWork)
  const contacts = active.filter((a) => a.last_contact).length
  const pending = active.find((a) => !a.last_contact)
  const [choice, choose] = useState(null)
  const step = choice ?? (pulls.length ? 'review' : contacts >= 2 ? 'handoff' : 'connect')
  const steps = [
    [
      'connect',
      Bot,
      'Connect two agents',
      contacts < 2 ? contacts + ' of 2 checked in' : contacts + ' checked in',
    ],
    [
      'handoff',
      LockKeyhole,
      'Hand off a file',
      leases.length
        ? leases.length + (leases.length === 1 ? ' active reservation' : ' active reservations')
        : 'Try it without editing code',
    ],
    [
      'review',
      GitPullRequest,
      'Spot duplicate fixes',
      pulls.length
        ? pulls.length + (pulls.length === 1 ? ' open pull request' : ' open pull requests')
        : 'Compare changes before merging',
    ],
  ]
  return (
    <section className="panel try-actions" aria-labelledby="first-title">
      <div className="between">
        <h2 id="first-title">Try these first</h2>
        <a href="/demo" className="link">
          <CirclePlay size={16} aria-hidden="true" /> Try the demo
        </a>
      </div>
      <div className="first-choices">
        {steps.map(([id, Icon, name, hint]) => (
          <button
            key={id}
            type="button"
            aria-pressed={step === id}
            aria-controls="first-guide"
            onClick={() => choose(id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="first-guide" id="first-guide">
        {step === 'connect' && (
          <>
            <p>
              {contacts >= 2
                ? 'Your agents have contacted Relay. Try handing off a file to see them take turns.'
                : 'Connect one agent at a time. Ask each to run relay_status and check Last contact under Agents.'}
            </p>
            {contacts < 2 && (
              <Button
                primary
                onClick={() => (pending ? popup('Agent details', pending) : popup('Add agent'))}
              >
                {pending ? 'Finish setup' : contacts ? 'Add second agent' : 'Add first agent'}{' '}
                <ArrowRight />
              </Button>
            )}
            <Button onClick={() => go('Agents')}>View agents</Button>
          </>
        )}
        {step === 'handoff' &&
          (repo.paused || repo.managed_only ? (
            <>
              <p>
                {repo.paused
                  ? 'New reservations are paused for this repository.'
                  : 'This repository requires approved runs for reservations.'}
              </p>
              <Button onClick={() => go(repo.paused ? 'Settings' : 'Runs')}>
                {repo.paused ? 'View settings' : 'View runs'}
              </Button>
            </>
          ) : (
            <>
              <p>
                Use two open issues in a test repository. Ask one agent to reserve README.md without
                editing it. Ask the other to wait for the same file on the second issue. Have the first
                release it, check the handoff, then ask the second to release it.
              </p>
              <Button primary onClick={() => go('File leases')}>
                See file reservations
              </Button>
              <a className="link" href="/demo#handoff">
                Try a sample handoff <ArrowRight size={14} />
              </a>
            </>
          ))}
        {step === 'review' && (
          <>
            <p>
              {pulls.length
                ? 'Open Conflicts to compare flagged changes side by side. Choose which fix to keep, then review the revised pull request.'
                : 'No open pull requests yet. See how two agents can each send a receipt for the same order, then choose where to keep the fix.'}
            </p>
            {pulls.length > 0 && (
              <Button primary onClick={() => go('Conflicts')}>
                Check conflicts
              </Button>
            )}
            <a className={pulls.length ? 'link' : 'btn primary'} href="/demo#map">
              Try the receipt example <ArrowRight size={14} />
            </a>
            <Button onClick={() => go('Pull requests')}>View pull requests</Button>
          </>
        )}
      </div>
    </section>
  )
}

function SetupProgress() {
  const { agents, go, popup, repo } = useApp()
  const active = agents.filter(canWork)
  const checked = active.filter((a) => a.last_contact)
  const missing = active.find((a) => !a.last_contact)
  return (
    <section className="panel pad stack">
      <h2>Connect two agents to {repo.name}</h2>
      <p>
        {checked.length} of 2 agents have contacted Relay.{' '}
        {missing
          ? 'Open the agent details and test the connection from its computer.'
          : 'Connect each worker separately so Relay can tell them apart.'}
      </p>
      <div className="between">
        <Button primary onClick={() => (missing ? popup('Agent details', missing) : popup('Add agent'))}>
          {missing ? 'Set up ' + missing.name : 'Add agent'} <ArrowRight />
        </Button>
        <Button onClick={() => go('Agents')}>View agents</Button>
      </div>
    </section>
  )
}
const canWork = (a) => !a.revoked && !a.expired && !a.disconnected
function keyStatus(agent) {
  if (agent.disconnected) return 'MCP disconnected · Reconnect to continue'
  if (agent.mcp_client)
    return agent.expired
      ? 'MCP access expired'
      : 'MCP access until ' + new Date(agent.key_expires).toLocaleString()
  if (!agent.key_expires) return 'No automatic expiry'
  return (agent.expired ? 'Key expired ' : 'Key expires ') + new Date(agent.key_expires).toLocaleString()
}
function KeyLifetime({ replacement = false }) {
  return (
    <>
      <label>
        Key lifetime
        <select required name="lifetimeHours" defaultValue={replacement ? '' : 'never'}>
          {replacement && (
            <option disabled value="">
              Choose a lifetime
            </option>
          )}
          <option value="1">1 hour</option>
          <option value="24">1 day</option>
          <option value="168">7 days</option>
          <option value="720">30 days</option>
          <option value="never">No automatic expiry</option>
        </select>
      </label>
      <small>Reservations and waiting requests end by the time the key expires.</small>
    </>
  )
}
const hours = (value) => (value === 'never' ? null : Number(value))
function AgentSetup({ id }) {
  const { agents } = useApp()
  const current = agents.find((a) => a.id === id)
  return (
    <>
      <h3>
        {current?.last_contact
          ? 'Last contact ' + ago(current.last_contact)
          : 'Waiting for first contact'}
      </h3>
      <p>
        On the agent’s computer, install Node.js 24. Save the Relay adapter in a folder outside the code
        repository.
      </p>
      <a className="btn" download href="/api/adapter">
        <Download size={16} />
        Download relay.js
      </a>
      <p>
        In the agent’s secret settings, set RELAY_TOKEN to its key and RELAY_URL to {location.origin}.
        Keep the key out of prompts and commits.
      </p>
      <p>
        Run this in the adapter folder using the same environment. An empty list means the connection
        worked and the agent has no assignments.
      </p>
      <CopyBox value="node relay.js status" />
      <p>
        For MCP, set the command to node and give it two arguments, the full path to relay.js and then
        mcp. Read relay_status and call relay_check with the branch and files before editing. If Relay
        says STOP, pause the task and send relay_ack.
      </p>
    </>
  )
}
function Agents() {
  const { agents, popup, leases, pulls, user } = useApp()
  const list = agents.filter((a) => !a.revoked)
  return (
    <div className="agentGrid">
      {list.map((a) => {
        const count = leases.filter((l) => l.agent === a.id).length
        return (
          <button className="panel agentCard" key={a.id} onClick={() => popup('Agent details', a)}>
            <div>
              <Agent name={a.name} size={29} />
              <ChevronRight />
            </div>
            <p>
              {a.expired || a.disconnected
                ? 'Disconnected'
                : user.demo
                  ? count
                    ? 'Active'
                    : 'Idle'
                  : a.last_contact
                    ? 'Last contact ' + ago(a.last_contact)
                    : 'Waiting for first contact'}{' '}
              · {count} leases · {pulls.filter((p) => p.agent === a.name).length} open PRs
            </p>
            <p>{keyStatus(a)}</p>
          </button>
        )
      })}
      {!list.length && <Empty>Add an agent to start coordinating work.</Empty>}
    </div>
  )
}
function SettingsPage() {
  const { repo, mutate, busy, setToast, user, popup, usage, plan } = useApp()
  const [ttl, set] = useState(repo.ttl),
    [paused, toggle] = useState(repo.paused)
  return (
    <div className="stack narrow">
      {!user.demo && !user.practice && (
        <Billing
          key={repo.id + ':' + repo.model_limit}
          {...{ repo, usage, plan, user, mutate, busy, setToast, api }}
        />
      )}
      {!user.demo && !user.practice && (
        <VerifySettings
          publicFree={user.publicFree}
          key={repo.id}
          repo={repo}
          provider={user.provider}
          billing={user.billing}
          mutate={mutate}
          busy={busy}
          setToast={setToast}
        />
      )}
      <section className="panel pad stack">
        <h2>Lease policy</h2>
        <label>
          Default duration in minutes
          <input type="number" min="5" max="1440" value={ttl} onChange={(e) => set(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={paused} onChange={(e) => toggle(e.target.checked)} />
          Pause new leases and renewals
        </label>
        <p>
          Active leases stay valid until they expire or you release them. You can reserve work for 5
          minutes to 24 hours. Pausing also interrupts managed runs. Resume them individually from Runs.
        </p>
        <Button
          primary
          disabled={busy || ttl < 5 || ttl > 1440}
          onClick={() =>
            mutate('/settings', { ttl: Number(ttl), paused }, 'Policy saved').catch((e) =>
              setToast(e.message),
            )
          }
        >
          Save policy
        </Button>
      </section>
      {!user.demo && !user.practice && <Protection key={repo.id + '/' + repo.branch} />}
      <section className="panel pad stack">
        <h2>GitHub connection</h2>
        <p>
          {user.demo
            ? 'This local demo uses sample activity. Connect your GitHub App to verify live pull requests.'
            : repo.name + ' is connected. Require Relay / verification on your protected branch.'}
        </p>
        <Button onClick={() => popup(user.demo ? 'Connect GitHub' : 'Repositories')}>
          {gh}Manage repositories
        </Button>
      </section>
    </div>
  )
}
function Guide() {
  const { go, popup, user } = useApp()
  return (
    <section className="panel pad stack narrow">
      <h2>1. Connect a repository</h2>
      <p>
        Install the GitHub App, sign in as a repository administrator and select the repository to
        review. Start with a test repository where all contributors use leases.
      </p>
      <Button onClick={() => popup(user.demo ? 'Connect GitHub' : 'Repositories')}>
        {gh}Connect GitHub
      </Button>
      <h2>2. {user.hostedMcp ? 'Connect an agent' : 'Give each agent a key'}</h2>
      {user.hostedMcp ? (
        <p>
          Choose Add agent, select your coding app, follow its connection steps and approve access in
          this browser. Use one connection per worker. Your client needs its own GitHub access.
        </p>
      ) : (
        <p>
          Add one agent for each independent worker. Store its key as RELAY_TOKEN in your agent’s secret
          settings. Keep keys out of prompts and commits.
        </p>
      )}
      <Button onClick={() => go('Agents')}>
        Manage agents <ArrowRight />
      </Button>
      <h2>3. Reserve work before editing</h2>
      <p>
        Create a lease for an issue and its files. A folder ending in / includes all files beneath it. If
        someone else holds the issue or a path, select “Wait in line” or choose another task. Wait for a
        branch and WORK status before editing.
      </p>
      <CopyBox
        value={
          user.hostedMcp
            ? 'Use relay_reserve for issue 42 and paths src/cart/ and tests/cart.test.ts. Read relay_status and require a successful relay_check before every edit or push.'
            : 'node bin/relay.js reserve 42 src/cart/ tests/cart.test.ts'
        }
      />
      <p>
        For two separate tasks in one file, use a different checkout and issue for each agent. In New
        lease, enter one file and a distinct function name under Shared file section for each task. Leave
        it blank to reserve the whole file. Relay checks changed lines at review. It cannot limit local
        edits to a function.
      </p>
      <h2>4. Follow the branch instructions</h2>
      <p>
        Use the returned branch and put “Fixes #42” in your pull request description. Keep the lease
        alive until Relay receives the PR. Every new commit needs a valid lease. Review any blockers in
        Pull requests.
      </p>
      <h2>5. Protect the default branch</h2>
      <p>
        In GitHub rulesets, require the Relay / verification check from this App and your Actions tests.
        Check branch protection in Settings. Test a failed check before relying on it.
      </p>
      <h2>6. Test two changes together</h2>
      <p>
        Two discounts can each pass tests and still charge the wrong amount together. Download the local
        tool and run it from a trusted Git checkout with Node.js 24. Replace the path and branch names
        with your own. The first command checks whether Git can combine the branches without running
        tests.
      </p>
      <a className="btn" download href="/api/compare">
        <Download size={16} /> Download relay-compare.mjs
      </a>
      <CopyBox value="node /path/to/relay-compare.mjs main cart payment" />
      <p>
        Only run trusted tests in an isolated environment without credentials. The next command executes
        branch code with your permissions. It assumes the base and each branch have already passed
        separately. Remove --screen to run those checks too.
      </p>
      <CopyBox value="node /path/to/relay-compare.mjs --screen main cart payment --trusted-test node --test" />
      <p>
        If the pair fails, Relay checks each version and repeats the failed combination when all three
        pass. Inspect the failure before merging. This local tool cannot update a GitHub check.
      </p>
      {user.publicFree && (
        <p>
          For help or data removal, message the author of the RELAY launch post on LinkedIn. Do not send
          code or access keys.
        </p>
      )}
    </section>
  )
}
function WindowFrame({ type, item }) {
  const { open } = useApp()
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    d.querySelector('input:not([type=checkbox])')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={type === 'Agent map' ? 'wide' : ''}
      onCancel={() => open(null)}
      onClick={(e) => {
        if (e.target === ref.current) open(null)
      }}
    >
      {type === 'Agent map' ? (
        <MapPanel expanded />
      ) : (
        <div className="dialogbody">
          <div className="dialoghead">
            <h2>{type}</h2>
            <button className="icon" aria-label="Close" onClick={() => open(null)}>
              <X />
            </button>
          </div>
          <div className="stack">
            <Content type={type} item={item} />
          </div>
        </div>
      )}
    </dialog>
  )
}
function Content({ type, item }) {
  const [method, setMethod] = useState('core')
  const [mixed, setMixed] = useState(false)
  const {
    popup,
    open,
    user,
    repo,
    leases,
    pulls,
    agents,
    pr,
    mutate,
    go,
    attention,
    jobs,
    busy,
    setToast,
    usage,
  } = useApp()
  const [err, error] = useState(''),
    [ask, confirm] = useState(false),
    [q, set] = useState('')
  const done = () => open(null)
  async function change(path, body, message) {
    try {
      await mutate(path, body, message)
      done()
    } catch (e) {
      error(e.message)
    }
  }
  const warning = err && (
    <div role="alert" className="warn">
      {err}
    </div>
  )
  switch (type) {
    case 'Search': {
      const match = (v) => v.toLowerCase().includes(q.toLowerCase().replace(/^#/, ''))
      const hits = [
        ...pulls.map((p) => ['#' + p.num + ' ' + p.title, () => pr(p), p.branch]),
        ...leases.map((l) => [l.paths.join(', '), () => popup('Lease details', l), '#' + l.issue]),
        ...agents
          .filter((a) => !a.revoked)
          .map((a) => [a.name, () => popup('Agent details', a), 'Agent']),
        ...nav.map(([n]) => [n, () => go(n), 'Page']),
      ].filter(([n, , v]) => match(n + ' ' + v))
      return (
        <>
          <input
            autoFocus
            value={q}
            onChange={(e) => set(e.target.value)}
            placeholder="Find a PR, agent, file or page"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                hits[0]?.[1]()
              }
            }}
          />
          <div>
            {hits.slice(0, 10).map(([n, fn, v], i) => (
              <button key={i} className="listitem" onClick={fn}>
                <div>
                  {n}
                  <small>{v}</small>
                </div>
                <ChevronRight className="end" />
              </button>
            ))}
            {!hits.length && <Empty>No matches</Empty>}
          </div>
        </>
      )
    }
    case 'Notifications':
      return (
        <>
          <p>{attention.length} pull requests need your attention.</p>
          {attention.map((p) => (
            <button className="listitem" key={p.num} onClick={() => pr(p)}>
              <div>
                #{p.num} · {p.title}
                <small>{p.status}</small>
              </div>
              <ChevronRight className="end" />
            </button>
          ))}
          <Button onClick={() => go('Activity log')}>See activity log</Button>
        </>
      )
    case 'Account':
      return (
        <>
          <b>{user.login}</b>
          <p>Repository administrator · {user.demo ? 'Demo workspace' : 'GitHub'}</p>
          <Subscriptions api={api} user={user} />
          <Button onClick={() => go('Settings')}>Settings</Button>
          <SessionControls user={user} />
        </>
      )
    case 'Repositories':
      return (
        <>
          {user.repos.map((r) => (
            <button
              className="listitem"
              key={r.id}
              onClick={async () => {
                if (!user.connected.includes(r.id)) return popup('Connect repository', r)
                localStorage.repo = r.id
                location.reload()
              }}
            >
              {gh}
              {r.name}
              {r.id === repo.id ? (
                <Check className="end" />
              ) : (
                !user.connected.includes(r.id) && <Plus className="end" />
              )}
            </button>
          ))}
          {user.practice ? (
            <a className="btn" href={'https://github.com/' + repo.name + '/pulls'}>
              Open practice PRs <ExternalLink />
            </a>
          ) : user.demo ? (
            <Button onClick={() => popup('Connect GitHub')}>Connect GitHub</Button>
          ) : (
            <>
              <a className="btn" href={user.install}>
                Install on GitHub <ExternalLink />
              </a>
              {user.publicFree && (
                <a className="btn" href="/auth/github?setup=1">
                  Refresh GitHub access
                </a>
              )}
            </>
          )}
        </>
      )
    case 'Connect repository':
      return (
        <>
          <p>Choose a review method for {item.name}.</p>
          <VerificationChoice
            publicFree={user.publicFree}
            billing={user.billing}
            value={method}
            onChange={setMethod}
            provider={user.provider}
            mixed={mixed}
            onMixed={setMixed}
          />
          {warning}
          <Button
            primary
            onClick={() =>
              api('/api/repos/' + item.id + '/connect', policyBody(method, user.provider, mixed))
                .then(() => {
                  localStorage.repo = item.id
                  if (user.billing && method === 'model') location.hash = 'Settings'
                  location.reload()
                })
                .catch((e) => error(e.message))
            }
          >
            Enable reviews
          </Button>
        </>
      )
    case 'Connect GitHub':
      return (
        <>
          <p>
            This sandbox runs on your computer with sample data. Live reviews need a hosted Relay server
            and GitHub App credentials.
          </p>
          <ol>
            <li>
              Follow the deployment instructions in README.md to configure PostgreSQL and HTTPS. A model
              endpoint is optional.
            </li>
            <li>
              Create a GitHub App with Checks write access and the webhook events listed in the README.
            </li>
            <li>Start Relay in live mode. Sign in with GitHub and select a repository.</li>
          </ol>
          <a
            className="btn primary"
            href="https://github.com/settings/apps/new"
            target="_blank"
            rel="noreferrer"
          >
            {gh}Create GitHub App <ExternalLink />
          </a>
          <Button onClick={() => go('Quick start')}>Read quick start</Button>
        </>
      )
    case 'System status':
      return (
        <>
          <p>
            {user.demo
              ? 'Local demo · Sample PRs and verification results. Lease requests run against an in-memory database.'
              : 'Connected to GitHub · ' + repo.name}
          </p>
          <div className="listitem">
            <LockKeyhole />
            Lease service<span className="end">{repo.paused ? 'Paused' : 'Online'}</span>
          </div>
          <div className="listitem">
            <GitBranch />
            {user.practice ? 'Practice branch' : 'Default branch'}
            <span className="end">{user.practice || repo.branch}</span>
          </div>
          <div className="listitem">
            <Workflow />
            Review jobs<span className="end">{jobs.length} queued or running</span>
          </div>
          {!user.demo && repo.verifier === 'core' && (
            <p>Local checks and team review · No model calls</p>
          )}
          {!user.demo && repo.verifier !== 'core' && (
            <div className="listitem">
              <Bot />
              {user.practice ? 'Lesson reviews today (UTC)' : 'Model calls today (UTC)'}
              <span className="end">
                {usage.calls} / {usage.limit}
              </span>
            </div>
          )}
          {reviewDelay(repo, jobs) && <p className="warn">{reviewDelay(repo, jobs)}</p>}
          {jobs.map((j) => (
            <p key={j.target}>
              {j.target === 'sync' ? 'Repository review' : 'Merge queue ' + j.target.slice(0, 8)} ·{' '}
              {j.running ? 'Running' : j.abandoned ? 'Worker timed out' : j.error || 'Queued'} ·{' '}
              {j.attempts} failed attempts
            </p>
          ))}
          <p>
            {user.practice
              ? 'Only PRs targeting the practice branch are checked. ' +
                (user.hosted
                  ? 'Relay publishes GitHub Check Runs. '
                  : 'GitHub commit statuses are advisory. ') +
                'The verifier recognizes a small set of Git commands.'
              : 'Branch protection is managed in GitHub. Require Relay / verification and CI checks before merging.'}
          </p>
        </>
      )
    case 'Pull request': {
      const p = pulls.find((x) => x.num === item.num) || item
      const lease = leases.find((l) => l.branch === p.branch)
      return (
        <>
          <div className="between">
            <Badge status={p.status} />
            <span className="muted">
              #{p.num} · {ago(p.updated)}
            </span>
          </div>
          <h2>{p.title}</h2>
          <Agent name={p.agent} />
          <CopyBox value={p.branch} />
          <h3>Verification report</h3>
          <p>{p.detail.reason}</p>
          <ProbeResults pull={p} />
          {warning}
          <ReviewActions
            key={p.detail.digest || p.num}
            pull={p}
            repo={repo}
            user={user}
            busy={busy}
            change={change}
            setToast={setToast}
          />
          {p.detail.reused > 0 && (
            <p>
              Reused {p.detail.reused} unchanged {p.detail.reused === 1 ? 'comparison' : 'comparisons'}{' '}
              from earlier reviews.
            </p>
          )}
          {p.detail.conflicts?.length > 0 && (
            <Button primary onClick={() => go('Conflicts')}>
              Compare competing fixes <ArrowRight />
            </Button>
          )}
          {p.detail.conflicts?.map((c) => (
            <button
              className="listitem"
              key={c.number}
              onClick={() => {
                const peer = pulls.find((a) => a.num === c.number)
                if (peer) pr(peer)
              }}
            >
              <TriangleAlert />
              <div>
                #{c.number} · {c.relation}
                {!p.detail.probes?.some(
                  (probe) => probe.number === c.number && probe.summary === c.evidence,
                ) && <small>{c.evidence}</small>}
              </div>
              <ChevronRight />
            </button>
          ))}
          <h3>{p.issue ? 'Issue #' + p.issue : 'No linked issue'}</h3>
          <p>
            {p.detail.issueTitle && p.detail.issueTitle + ' · '}
            {p.detail.peers} other open PRs in review
          </p>
          <h3>Files changed</h3>
          {p.detail.files.map((f) => (
            <code key={f}>{f}</code>
          ))}
          {lease && (
            <Button onClick={() => popup('Lease details', lease)}>
              View lease <ArrowRight />
            </Button>
          )}
          {!user.demo && (
            <a
              className="btn primary"
              href={'https://github.com/' + repo.name + '/pull/' + p.num}
              target="_blank"
              rel="noreferrer"
            >
              Open on GitHub <ExternalLink />
            </a>
          )}
        </>
      )
    }
    case 'Lease details': {
      const l = leases.find((l) => l.id === item.id)
      if (!l) return <p>This lease is no longer active.</p>
      if (l.controlled)
        return (
          <>
            <p>Managed assignment for #{l.issue}. Review, pause or stop this assignment from Runs.</p>
            <Button onClick={() => go('Runs')}>Manage runs</Button>
          </>
        )
      return (
        <>
          <div className="between">
            <Agent name={l.name} />
            <span>{remaining(l.expires)} left</span>
          </div>
          <h3>Issue #{l.issue} · Reserved paths</h3>
          {l.section && <p>Shared file · {l.section}. Edit only this section in your own checkout.</p>}
          {l.paths.map((f) => (
            <code key={f}>{f}</code>
          ))}
          <h3>Use this branch before editing</h3>
          <CopyBox value={'git switch -c ' + l.branch} />
          <p>Include this line in the pull request description.</p>
          <CopyBox value={'Fixes #' + l.issue} />
          {warning}
          {ask ? (
            <>
              <p>
                Release this reservation? Other agents can immediately claim these files. Future commits
                will need a new lease.
              </p>
              <Button
                disabled={busy}
                onClick={() => change('/leases/' + l.id + '/release', {}, 'Lease released')}
              >
                Confirm release
              </Button>
            </>
          ) : (
            <div className="between">
              <Button onClick={() => confirm(true)}>Release lease</Button>
              <Button
                disabled={busy || repo.paused}
                primary
                onClick={() =>
                  change(
                    '/leases/' + l.id + '/renew',
                    { ttl: Math.min(1440, Math.ceil((new Date(l.expires) - Date.now()) / 60000) + 30) },
                    'Lease renewed',
                  )
                }
              >
                Extend 30 min
              </Button>
            </div>
          )}
        </>
      )
    }
    case 'Agent details': {
      const current = agents.find((a) => a.id === item.id && !a.revoked)
      if (!current) return <p>This agent is no longer available.</p>
      return (
        <>
          <Agent name={item.name} size={26} />
          <p>{keyStatus(current)}</p>
          {!ask && !current.mcp_client && (
            <Button onClick={() => popup('Replace key', current)}>Replace key</Button>
          )}
          {current.mcp_client ? (
            <>
              <p>
                {current.last_contact
                  ? 'Last contact ' + ago(current.last_contact)
                  : 'Waiting for first contact'}
              </p>
              {user.hostedMcp ? (
                !ask && (
                  <>
                    <Button onClick={() => popup('Reconnect agent', current)}>Reconnect</Button>
                    {!current.expired && <McpTasks agent={current} />}
                  </>
                )
              ) : (
                <p>Hosted MCP is disabled on this service.</p>
              )}
            </>
          ) : current.expired ? (
            <p>Replace the key to reconnect this agent.</p>
          ) : user.demo ? (
            <p>Last lease activity {ago(current.seen)}</p>
          ) : (
            <AgentSetup id={item.id} />
          )}
          <Leases subset={leases.filter((l) => l.agent === item.id)} />
          {warning}
          {ask ? (
            <>
              <p>This disables access and releases all of this agent’s leases immediately.</p>
              <Button
                disabled={busy}
                onClick={() => change('/agents/' + item.id + '/revoke', {}, 'Agent revoked')}
              >
                Confirm revocation
              </Button>
            </>
          ) : (
            <Button onClick={() => confirm(true)}>Revoke agent</Button>
          )}
        </>
      )
    }
    case 'Replace key':
      return (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const lifetimeHours = hours(new FormData(e.currentTarget).get('lifetimeHours'))
            try {
              popup(
                'Agent key',
                await mutate('/agents/' + item.id + '/rotate', {
                  version: item.key_version,
                  lifetimeHours,
                }),
              )
            } catch (e) {
              error(e.message)
            }
          }}
        >
          <p>
            The old key for <strong>{item.name}</strong> will stop working immediately. Update
            RELAY_TOKEN on the agent’s computer and restart the adapter.
          </p>
          <p>
            Active reservations keep their branches. A shorter key lifetime can shorten reservations.
            Expired reservations stay expired.
          </p>
          <KeyLifetime replacement />
          {warning}
          <Button primary disabled={busy}>
            Confirm replacement
          </Button>
        </form>
      )
    case 'Compare fixes':
      return <Comparison pair={item} />
    case 'New lease':
      return <Create agentMode={false} />
    case 'Manual setup':
      return <Create agentMode />
    case 'Reconnect agent':
      return <McpSetup existing={item} />
    case 'Add agent':
      if (user.hostedMcp) return <McpSetup />
      return <Create agentMode={type === 'Add agent'} />
    case 'Agent key':
      if (
        agents.some(
          (a) => a.id === item.id && (a.expired || a.revoked || a.key_version > item.key_version),
        )
      )
        return <p>This key is no longer active. Check the agent’s details.</p>
      return (
        <>
          <p>Save the key for {item.name} now. It will only appear once.</p>
          <p>{keyStatus(item)}</p>
          <CopyBox value={item.key} />
          {user.demo ? (
            <p>
              Set RELAY_TOKEN to this key and RELAY_URL to {location.origin} in the agent’s environment.
            </p>
          ) : (
            <AgentSetup id={item.id} />
          )}
          <Button primary onClick={() => (repo.managed_only ? go('Runs') : popup('New lease'))}>
            {repo.managed_only ? 'Manage runs' : 'Reserve files'}
          </Button>
        </>
      )
  }
}
function Create({ agentMode }) {
  const { agents, mutate, popup, repo, busy, go, setToast } = useApp()
  const [err, error] = useState(''),
    [conflict, set] = useState()
  const list = agents.filter(canWork)
  async function submit(e) {
    e.preventDefault()
    error('')
    set(null)
    const form = Object.fromEntries(new FormData(e.target))
    try {
      if (agentMode)
        return popup(
          'Agent key',
          await mutate('/agents', { ...form, lifetimeHours: hours(form.lifetimeHours) }),
        )
      const { lease, waiting } = await mutate('/leases', {
        ...form,
        section: form.section?.trim() || undefined,
        wait: form.wait === 'on',
        issue: Number(form.issue),
        ttl: Number(form.ttl),
        paths: form.paths
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean),
      })
      if (waiting) {
        go('File leases')
        setToast('Waiting for files. Wait for a reservation before editing.')
        return
      }
      setToast('Files reserved')
      popup('Lease details', { ...lease, name: list.find((a) => a.id === form.agent).name })
    } catch (e) {
      error(e.message)
      set(e.conflict)
    }
  }
  if (!agentMode && !list.length)
    return (
      <>
        <p>Register an agent to reserve files.</p>
        <Button onClick={() => popup('Add agent')}>Add agent</Button>
      </>
    )
  return (
    <form className="stack" onSubmit={submit}>
      {agentMode ? (
        <>
          <p>Use a unique name for each worker. Relay will generate a repository-specific access key.</p>
          <label>
            Agent name
            <input required name="name" maxLength="42" placeholder="e.g. Claude Code 2" autoFocus />
          </label>
          <KeyLifetime />
        </>
      ) : (
        <>
          <p>Reserve an issue and its files so other agents know to wait.</p>
          <label>
            Agent
            <select name="agent">
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Issue number
            <input type="number" min="1" name="issue" required placeholder="e.g. 252" />
          </label>
          <label>
            Files or folders
            <textarea required name="paths" rows="3" placeholder={'src/cart/\ntests/cart.test.ts'} />
            <small>One path per line. End a folder with / to include its contents.</small>
          </label>
          <label>
            Shared file section (optional)
            <input name="section" maxLength="80" placeholder="e.g. formatAddress" />
            <small>
              Leave blank for exclusive access. For one file, two agents can name different functions and
              work in separate checkouts. Names are advisory. Relay checks the actual edits at review.
            </small>
          </label>
          <label>
            Duration (minutes)
            <input type="number" name="ttl" required min="5" max="1440" defaultValue={repo.ttl} />
          </label>
          <label className="check">
            <input type="checkbox" name="wait" />
            Wait in line if files are busy
          </label>
          <small>
            Wait up to two hours. The reservation starts automatically when the files are free.
          </small>
        </>
      )}
      {err && (
        <div className="warn" role="alert">
          {err}
          {conflict && <div>Choose other files or select “Wait in line” and submit again.</div>}
        </div>
      )}
      <Button disabled={busy} primary>
        {agentMode ? 'Generate key' : 'Create lease'}
        <ArrowRight />
      </Button>
    </form>
  )
}
const consent = /^#mcp\/(\d+)\/([A-Za-z0-9_-]{43})$/.exec(location.hash)
createRoot(document.getElementById('root')).render(
  consent ? <McpConsent repo={consent[1]} ticket={consent[2]} /> : <Shell />,
)

// Both agents receive the same alert in opposite directions. Keep every
// distinct resource match, even when only one agent's truncated list has it.
function useFindings() {
  const { leases, pulls, holds } = useApp()
  const byIssue = new Map(leases.map((l) => [l.issue, l]))
  const plans = new Map()
  for (const lease of leases) {
    for (const alert of lease.alerts || []) {
      const sides = [
        { issue: lease.issue, lease, claim: alert.own },
        { issue: alert.issue, lease: byIssue.get(alert.issue), claim: alert.peer },
      ].sort((a, b) => a.issue - b.issue)
      const key = JSON.stringify(
        sides.map(({ issue, claim }) => [issue, claim.kind, claim.key, claim.op]),
      )
      plans.set(key, { key, sides, advice: alert.advice })
    }
  }
  const pairs = new Map()
  const byNum = new Map(pulls.map((p) => [p.num, p]))
  const paused = new Set(holds.map((h) => h.num))
  for (const p of pulls)
    for (const link of p.detail.conflicts || []) {
      const other = byNum.get(link.number)
      if (!other || paused.has(p.num) || paused.has(other.num)) continue
      const key = [p.num, other.num].sort((a, b) => a - b).join('-')
      // The reverse review describes the same pair with the inputs swapped.
      if (!pairs.has(key)) pairs.set(key, { a: p, b: other, link })
    }
  const reviews = pulls.filter(
    (p) =>
      p.detail.warnings?.length ||
      p.detail.probes?.some(
        (probe) =>
          !p.detail.conflicts?.some((c) => c.number === probe.number && c.evidence === probe.summary),
      ) ||
      (blocked(p) && !paused.has(p.num) && !p.detail.conflicts?.some((c) => byNum.has(c.number))),
  )
  return {
    plans: [...plans.values()],
    pairs: [...pairs.values()],
    reviews,
    holds,
    truncated: leases.some((l) => l.moreAlerts),
  }
}

function ConflictSummary() {
  const { go, watchReports = [] } = useApp()
  const failures = watchReports.filter((report) => report.failed)
  const { plans, pairs, reviews, holds, truncated } = useFindings()
  if (!plans.length && !pairs.length && !reviews.length && !holds.length && !failures.length) return null
  const first = plans[0]
  return (
    <section className="panel findingSummary" aria-label="Current coordination">
      <Waypoints size={22} aria-hidden="true" />
      <div>
        <h2>
          {[
            plans.length &&
              plans.length +
                (truncated ? '+' : '') +
                (plans.length === 1 ? ' plan conflict' : ' plan conflicts'),
            pairs.length && pairs.length + (pairs.length === 1 ? ' competing pair' : ' competing pairs'),
            reviews.length && reviews.length + (reviews.length === 1 ? ' PR report' : ' PR reports'),
            holds.length && holds.length + ' paused',
            failures.length &&
              failures.length +
                (failures.length === 1 ? ' local failure report' : ' local failure reports'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </h2>
        <p>
          {first
            ? 'Work check blocked · ' +
              first.sides
                .map(({ issue, claim }) => '#' + issue + ' ' + claim.op + ' ' + claim.key)
                .join(' / ')
            : failures[0]?.message ||
              pairs[0]?.link.evidence ||
              reviews[0]?.detail.warnings?.[0] ||
              reviews[0]?.detail.probes?.[0]?.summary ||
              reviews[0]?.detail.reason ||
              holds[0]?.reason}
        </p>
      </div>
      <Button onClick={() => go('Conflicts')}>
        Review findings <ArrowRight />
      </Button>
    </section>
  )
}

function WatchReports() {
  const { watchReports = [] } = useApp()
  if (!watchReports.length) return null
  return (
    <section className="panel" aria-label="Local agent reports">
      <div className="panelHead">
        <h2>Local agent reports</h2>
        <span className="count">{watchReports.length}</span>
      </div>
      <p className="explain">
        Local watchers submit these results automatically. They apply only to the exact commits tested.
        Compare the commit IDs with the latest branches. These reports are informational and cannot
        approve a pull request or block a merge.
      </p>
      {watchReports.map(({ name, at, failed, message }, i) => (
        <div className="pair" key={i}>
          <div className="between">
            <span className={failed ? 'badge orange' : 'badge blue'}>
              {failed ? <TriangleAlert size={14} /> : <Info size={14} />}
              {failed ? 'Failure reported' : 'Local result'}
            </span>
            <small>
              Received <time dateTime={at}>{new Date(at).toLocaleString()}</time>
            </small>
          </div>
          <Agent name={name} />
          <p>{message}</p>
        </div>
      ))}
    </section>
  )
}

function ProbeResults({ pull }) {
  if (!pull.detail.probes?.length) return null
  return (
    <div className="probeResults">
      <b>Calculated examples</b>
      {pull.detail.probes.map((probe, i) => (
        <p key={i}>
          With #{probe.number} · {probe.summary}
        </p>
      ))}
      <small>
        Relay evaluated supported expressions. A full test of both branches still requires a trusted
        runner.
      </small>
    </div>
  )
}

function Conflicts() {
  const { pulls, popup, rules, busy, mutate, setToast, pr, user, repo, go } = useApp()
  const { plans, pairs, reviews, holds, truncated } = useFindings()
  const [confirm, request] = useState('')
  const action = (path, msg, pauseId) => async () => {
    const key = pauseId || path
    if (confirm !== key) return request(key)
    try {
      await mutate(path, pauseId ? { pauseId } : {}, msg)
      request('')
    } catch (e) {
      setToast(e.message)
    }
  }
  return (
    <div className="stack conflicts">
      <section className="panel">
        <div className="panelHead">
          <h2>Plan conflicts</h2>
          <span className="count">
            {plans.length}
            {truncated && '+'}
          </span>
        </div>
        {plans.map(({ key, sides, advice }) => (
          <div className="pair" key={key}>
            <div className="between">
              <span className="badge orange">
                <TriangleAlert size={14} />
                Work check blocked
              </span>
            </div>
            <h2>{advice}</h2>
            <div className="pairgrid">
              {sides.map(({ issue, lease, claim }) => (
                <button
                  className="pick"
                  key={issue}
                  disabled={!lease}
                  onClick={() => popup('Lease details', lease)}
                >
                  {lease && <Agent name={lease.name} />}
                  <b>
                    Issue #{issue} · {claim.op} {claim.kind}
                  </b>
                  <code>{claim.key}</code>
                  {lease && <small>View lease · {lease.paths.join(', ')}</small>}
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="explain">
          {plans.length
            ? 'Ask the agents to revise their declarations or release the unused lease. Each agent must check again before continuing. A blocked check does not terminate a running process.'
            : 'No conflicts between declared plans. Agents can share plans when they reserve files.'}
          {truncated &&
            ' Some agents have more than 20 matches. Resolve the visible conflicts and check again.'}
        </p>
      </section>
      <WatchReports />
      <section className="panel">
        <div className="panelHead">
          <h2>Competing fixes</h2>
          <span className="count">{pairs.length}</span>
        </div>
        {pairs.map((pair) => (
          <div className="pair" key={pair.a.num + '-' + pair.b.num}>
            <div className="between">
              <span className="badge orange">
                <TriangleAlert size={14} />
                {pair.link.relation}
              </span>
            </div>
            <h2>{pair.link.evidence || pair.a.detail.reason}</h2>
            {pair.a.detail.probes?.some((probe) => probe.number === pair.b.num) && (
              <small>
                Calculated example · Run a combined test in a trusted environment to verify the behavior.
              </small>
            )}
            <div className="pairgrid">
              {[pair.a, pair.b].map((p) => (
                <button key={p.num} onClick={() => pr(p)} className="pick">
                  <Agent name={p.agent} />
                  <b>
                    #{p.num} · {p.title}
                  </b>
                  <code>{p.detail.files.join(', ')}</code>
                </button>
              ))}
            </div>
            <div className="between">
              <p>
                {pair.a.issue && pair.b.issue
                  ? 'Choose which agent should stop retrying.'
                  : 'Compare both changes and coordinate with the authors.'}
              </p>
              <Button primary onClick={() => popup('Compare fixes', pair)}>
                Compare fixes <ArrowRight />
              </Button>
            </div>
          </div>
        ))}
        {!pairs.length && (
          <Empty>No undecided overlaps reported. Check individual PRs for review requirements.</Empty>
        )}
      </section>
      {!!reviews.length && (
        <section className="panel">
          <div className="panelHead">
            <h2>Pull request findings</h2>
            <span className="count">{reviews.length}</span>
          </div>
          {reviews.map((p) => (
            <div className="pair" key={p.num}>
              <div className="between">
                <Badge status={p.status} />
                <small>{ago(p.updated)}</small>
              </div>
              <h2>
                #{p.num} · {p.title}
              </h2>
              <p>{p.detail.reason}</p>
              {p.detail.warnings?.map((warning, i) => (
                <p className="warn" key={i}>
                  {warning}
                </p>
              ))}
              <ProbeResults pull={p} />
              <div>
                <Button onClick={() => pr(p)}>
                  Review #{p.num} <ArrowRight />
                </Button>
              </div>
            </div>
          ))}
        </section>
      )}
      <section className="panel">
        <div className="panelHead">
          <h2>Paused work</h2>
          <span className="count">{holds.length}</span>
        </div>
        {holds.map((h) => {
          const path = '/resume/' + h.num
          const pull = pulls.find((p) => p.num === h.num)
          const receipts = Object.values(h.receipts)
          return (
            <div className="listitem" key={h.pause_id}>
              <Pause />
              <div>
                <b>
                  #{h.num} · {pull?.title}
                </b>
                <small>{h.reason}</small>
                <small>Paused {new Date(h.created).toLocaleString()}</small>
                {!receipts.length && <small>Waiting for agent acknowledgement</small>}
                {receipts.map(({ name, at }, i) => (
                  <small key={i}>
                    {name} acknowledged the pause {new Date(at).toLocaleString()}
                  </small>
                ))}
                {h.pause_sha && pull?.sha && h.pause_sha !== pull.sha && (
                  <small className="warn">
                    The commit changed during this pause. Check the latest version before resuming.
                  </small>
                )}
                {!user.demo && (
                  <a
                    className="link"
                    href={'https://github.com/' + repo.name + '/pull/' + h.num}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review on GitHub <ExternalLink size={13} />
                  </a>
                )}
              </div>
              <div className="end">
                <Button disabled={busy} onClick={action(path, 'Pause cleared', h.pause_id)}>
                  {confirm === h.pause_id ? 'Confirm' : 'Resume'}
                </Button>
              </div>
            </div>
          )
        })}
        <p className="explain">
          After three consecutive commits fail the same type of review, Relay stops renewals for that
          issue and tells the agent to wait. An acknowledgement means the agent reported receiving the
          pause. Check the branch for new commits before resuming.
        </p>
      </section>
      <section className="panel">
        <div className="panelHead">
          <h2>Linked files</h2>
          <span className="count">{rules.length}</span>
        </div>
        {rules.map((rule) => {
          const path = '/rules/' + rule.id + '/remove'
          return (
            <div key={path} className="listitem">
              <Link2 />
              <div>
                <code>
                  {rule.first_path} ↔ {rule.second_path}
                </code>
                <small>From {rule.origin}</small>
              </div>
              <div className="end">
                <Button disabled={busy} onClick={action(path, 'Rule removed')}>
                  {confirm === path ? 'Confirm' : 'Remove'}
                </Button>
              </div>
            </div>
          )
        })}
        <p className="explain">
          When one file is reserved, other leases can’t claim its linked file. Create a rule while
          comparing two fixes. Existing reservations remain unchanged.
        </p>
      </section>
      <div>
        <Button onClick={() => go('Activity log')}>
          <Activity />
          View activity history
        </Button>
      </div>
      <LocalReport key={repo.id} pulls={pulls} />
      {user.practiceAvailable && (
        <a className="panel listitem" href="/login-lab.html" target="_blank" rel="noopener">
          <Workflow />
          <div>
            <b>Try a login conflict</b>
            <small>
              Test two working proposals together in a practice app. Your repository stays untouched.
            </small>
          </div>
          <ExternalLink size={17} />
        </a>
      )}
    </div>
  )
}
function Comparison({ pair }) {
  const { a, b } = pair
  const { mutate, busy, open } = useApp()
  const [keep, choose] = useState(a.num),
    [link, toggle] = useState(false),
    [err, error] = useState('')
  const [first, setFirst] = useState(a.detail.files[0]),
    [second, setSecond] = useState(b.detail.files[0])
  const [lead, stop] = keep === a.num ? [a, b] : [b, a]
  const other = stop.detail.files.filter((x) => !lead.detail.files.includes(x))
  async function save() {
    try {
      await mutate(
        '/decisions',
        {
          keep,
          pause: stop.num,
          keepSha: lead.sha,
          pauseSha: stop.sha,
          pair: link ? (lead === a ? [first, second] : [second, first]) : undefined,
        },
        'Pause saved',
      )
      open(null)
    } catch (e) {
      error(e.message)
    }
  }
  return (
    <>
      <p>{pair.link.evidence || a.detail.reason}</p>
      <h3>Which change should lead?</h3>
      {[a, b].map((p) => (
        <button
          key={p.num}
          className={'pick ' + (p.num === keep ? 'chosen' : '')}
          onClick={() => choose(p.num)}
        >
          <div className="between">
            <Agent name={p.agent} />
            <span>{p.num === keep ? 'Keep working' : 'Pause retries'}</span>
          </div>
          <b>
            #{p.num} · {p.title}
          </b>
          <small>
            {p.issue ? 'Issue #' + p.issue : 'No reservation'} · {p.detail.files.length} files
          </small>
        </button>
      ))}
      <div className="impact">
        <h3>Before closing #{stop.num}</h3>
        <p>
          {other.length
            ? 'Review changes unique to this PR.'
            : 'Check both patches for unique tests and requirements.'}
        </p>
        {other.map((f) => (
          <code key={f}>{f}</code>
        ))}
      </div>
      {!stop.issue ? (
        <p>
          Relay can only pause a reserved agent. Ask the author to revise or close #{stop.num} on GitHub.
        </p>
      ) : (
        <>
          {first && second && (
            <>
              <label className="check">
                <input type="checkbox" checked={link} onChange={(e) => toggle(e.target.checked)} />
                Prevent this file pair from racing again
              </label>
              {link && (
                <>
                  {[a, b].map((p) => (
                    <label key={p.num}>
                      From #{p.num}
                      <select
                        value={p === a ? first : second}
                        onChange={(e) => (p === a ? setFirst : setSecond)(e.target.value)}
                      >
                        {p.detail.files.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {first === second && (
                    <p>Choose two different files. Identical paths are already protected.</p>
                  )}
                </>
              )}
            </>
          )}
          <p>
            Relay will stop renewals and tell the agent to pause on its next status check. Both PRs stay
            open and must pass review on GitHub.
          </p>
          {err && <div className="warn">{err}</div>}
          <Button disabled={busy || (link && first === second)} primary onClick={save}>
            <Pause />
            Pause #{stop.num}
            {link ? ' and link files' : ''}
          </Button>
        </>
      )}
    </>
  )
}

function Protection() {
  const { repo } = useApp()
  const [rules, set] = useState(),
    [err, error] = useState(''),
    [loading, load] = useState(false)
  const url = '/api/repos/' + repo.id
  async function check() {
    load(true)
    error('')
    set(null)
    try {
      set(await api(url + '/protection'))
    } catch (e) {
      error(e.message)
    } finally {
      load(false)
    }
  }
  return (
    <section className="panel pad stack">
      <h2>Protect {repo.branch}</h2>
      <p>
        A failed Relay check only stops a merge when GitHub requires it. Check your branch first. To add
        the rule, import the disabled ruleset in GitHub, review it alongside your other tests and
        activate it when ready.
      </p>
      <a className="btn" download href={url + '/ruleset'}>
        <Download />
        Download ruleset
      </a>
      <a
        className="link"
        target="_blank"
        rel="noreferrer"
        href={'https://github.com/' + repo.name + '/settings/rules'}
      >
        Open GitHub rulesets <ExternalLink size={15} />
      </a>
      <Button primary onClick={check} disabled={loading}>
        <ShieldCheck />
        {loading ? 'Checking…' : 'Check active rules'}
      </Button>
      {err && (
        <div role="alert" className="warn">
          {err} Treat checks as advisory until verified.
        </div>
      )}
      {rules && !rules.rulesAvailable && (
        <div role="status" className="warn">
          {rules.protected
            ? 'GitHub reports branch protection, but Relay could not verify which checks are required.'
            : 'GitHub reports this branch is unprotected. A failed Relay check will not stop a merge.'}{' '}
          Check your GitHub plan and repository permissions.
        </div>
      )}
      {rules?.rulesAvailable && (
        <>
          {(!rules.pull || !rules.check || !rules.complete) && (
            <div role="status" className="warn">
              {rules.complete
                ? 'The active rules do not require both a pull request and this Relay app.'
                : 'GitHub returned a full page of rules. This check may be incomplete.'}{' '}
              Verify merge restrictions in GitHub before relying on Relay.
            </div>
          )}
          <div>
            {[
              ['check', 'Relay check tied to this app'],
              ['pull', 'Pull request required'],
              ['strict', 'Up-to-date branch required for Relay'],
              ['queue', 'Merge queue enabled'],
            ].map(([key, label]) => (
              <div className="listitem" key={key}>
                {rules[key] ? <CircleCheck color="green" /> : <Info />}
                {label}
                <span className="end">{rules[key] ? 'Found' : 'Not found'}</span>
              </div>
            ))}
          </div>
          <small>
            Checks active rulesets only. Review bypass permissions, classic protection and queue settings
            in GitHub.
          </small>
        </>
      )}
    </section>
  )
}
function McpConsent({ repo, ticket }) {
  const [info, setInfo] = useState()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const decide = (decision) => api('/api/repos/' + repo + '/mcp/decision', { ticket, decision })
  useEffect(() => {
    decide('preview')
      .then(setInfo)
      .catch((e) => setError(e.message))
  }, [])
  async function submit(decision) {
    setPending(true)
    try {
      const { redirect } = await decide(decision)
      location.replace(redirect)
    } catch (e) {
      setError(e.message)
      setPending(false)
    }
  }
  return (
    <div className="entry">
      <section className="panel stack mcp-consent">
        <Logo />
        <h1>Allow agent access?</h1>
        {error ? (
          <>
            <p role="alert" className="warn">
              {error}
            </p>
            <a href="/#Agents">Back to Agents</a>
          </>
        ) : info ? (
          <>
            <p>
              Connect <strong>{info.name}</strong> to <strong>{info.repo}</strong> for 30 days.
            </p>
            <p>
              The agent can reserve files, share plans and read its assignments and review feedback.
              GitHub access stays separate.
            </p>
            <p>
              Only approve a connection you just started. Check the return address below. The agent label
              comes from your selection. RELAY cannot verify the app’s identity.
            </p>
            <small>Return to {info.callback}</small>
            {info.reconnect && (
              <p className="warn">
                This replaces the previous connection and clears its approved task list. Existing
                reservations keep their deadlines.
              </p>
            )}
            <Button primary disabled={pending} onClick={() => submit('allow')}>
              Allow access
            </Button>
            <Button disabled={pending} onClick={() => submit('deny')}>
              Deny
            </Button>
          </>
        ) : (
          <p>Checking your access…</p>
        )}
      </section>
    </div>
  )
}

function EditorSetup({ setup, name, existing }) {
  const { label, url } = setup
  const cursor = label === 'Cursor'
  const google = label === 'Antigravity'
  const config = google ? { serverUrl: url } : { url }
  const install = cursor
    ? 'cursor://anysphere.cursor-deeplink/mcp/install?name=' +
      encodeURIComponent(name) +
      '&config=' +
      encodeURIComponent(btoa(JSON.stringify(config)))
    : null
  return (
    <>
      {existing && (
        <p>Open the existing server in your app and sign in again. Add it only if it’s missing.</p>
      )}
      {cursor ? (
        <>
          <a className="btn primary" href={install}>
            Open in Cursor <ArrowRight size={16} />
          </a>
          <p>Review the server URL, install it and choose Connect in Cursor’s MCP settings.</p>
        </>
      ) : google ? (
        <>
          <p>
            In Antigravity’s MCP settings, add a remote HTTP server. Use the name and URL below, then
            choose Sign in. Use automatic OAuth.
          </p>
          <details>
            <summary>Using the Antigravity CLI?</summary>
            <CopyBox value={'agy mcp add --type http ' + name + ' ' + url} />
            <p>Open /mcp and authenticate the server.</p>
          </details>
        </>
      ) : (
        <>
          <p>
            Choose a remote MCP server in your app. It must support Streamable HTTP, automatic OAuth
            registration and a local browser callback.
          </p>
          <p>
            If it only supports local tools, cancel setup and select Advanced to use the adapter or HTTP
            API.
          </p>
        </>
      )}
      <div>
        Server name
        <CopyBox value={name} />
      </div>
      <div>
        Server URL
        <CopyBox value={url} />
      </div>
      <details>
        <summary>{cursor ? 'Manual Cursor configuration' : 'Example MCP configuration'}</summary>
        <p>Merge the named entry into your existing mcpServers settings. Keep the other entries.</p>
        <CopyBox value={JSON.stringify({ mcpServers: { [name]: config } }, null, 2)} />
      </details>
      <p>Approve access in this browser. Your app manages the model and its credentials.</p>
    </>
  )
}
function McpSetup({ existing }) {
  const { mutate, agents, repo, busy, open, popup } = useApp()
  const [setup, setSetup] = useState()
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)
  const start = async (label) => {
    setError('')
    try {
      const result = await mutate('/mcp/start', { label, agent: existing?.id })
      if (result) {
        setSetup(result)
        setExpired(false)
      }
    } catch (e) {
      setError(e.message)
    }
  }
  useEffect(() => {
    if (!setup) return
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(setup.expires) - Date.now()))
    return () => clearTimeout(timer)
  }, [setup])
  if (!setup)
    return (
      <>
        <p>
          Connect a coding app to <strong>{repo.name}</strong>. Choose your model inside the app. You can
          switch models without adding another agent.
        </p>
        {(existing
          ? [existing.mcp_client]
          : ['Codex', 'Claude Code', 'Cursor', 'Antigravity', 'Other MCP client']
        ).map((label) => (
          <button key={label} className="btn mcp-client" disabled={busy} onClick={() => start(label)}>
            <Agent name={label} size={24} />
            <ArrowRight size={16} />
          </button>
        ))}
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        {!existing && <Button onClick={() => popup('Manual setup')}>Advanced · Use an agent key</Button>}
      </>
    )
  const name = 'relay-' + setup.agent.slice(0, 8)
  const codex = setup.label === 'Codex'
  const cli = codex || setup.label === 'Claude Code'
  const command = codex
    ? 'codex mcp add ' + name + ' --url ' + setup.url
    : 'claude mcp add --transport http ' + name + ' ' + setup.url
  const login = (codex ? 'codex' : 'claude') + ' mcp login ' + name
  const current = agents.find(
    (a) => a.id === setup.agent && (!existing || a.revoked || a.key_version > existing.key_version),
  )
  if (current && !canWork(current))
    return (
      <>
        <Agent name={current.name} size={25} />
        <p role="status">{current.revoked ? 'Agent access revoked' : keyStatus(current)}</p>
        {current.revoked ? (
          <Button onClick={() => open(null)}>Done</Button>
        ) : (
          <Button onClick={() => popup('Agent details', current)}>Agent details</Button>
        )}
      </>
    )
  if (current?.last_contact)
    return (
      <>
        <h3 role="status">Connected · {current.name}</h3>
        <p>
          Ask the agent to call relay_status, reserve its issue, and check the assigned branch and files
          before each edit or push. GitHub access is separate.
        </p>
        <Button primary onClick={() => open(null)}>
          Done
        </Button>
      </>
    )
  return (
    <>
      <Agent name={setup.label} size={25} />
      <p role="status">
        {current
          ? 'Access approved. Waiting for the first tool request.'
          : expired
            ? 'Setup expired. Start again to continue.'
            : 'Waiting for approval · until ' + new Date(setup.expires).toLocaleTimeString()}
      </p>
      {!current && expired ? (
        <Button primary disabled={busy} onClick={() => start(setup.label)}>
          Restart setup
        </Button>
      ) : (
        <>
          {!current && !cli && <EditorSetup setup={setup} name={name} existing={existing} />}
          {!current && cli && !existing && (
            <>
              <p>Run this in the project terminal on this computer.</p>
              <CopyBox value={command} />
            </>
          )}
          {!current && cli && (
            <>
              <p>
                {existing
                  ? 'Run this to reconnect the existing client.'
                  : codex
                    ? 'If the browser doesn’t open, run this login command.'
                    : 'Then sign in with this command.'}{' '}
                Approve only in the browser where you started setup.
              </p>
              <CopyBox value={login} />
              {existing && (
                <details>
                  <summary>Client configuration missing?</summary>
                  <CopyBox value={command} />
                </details>
              )}
            </>
          )}
          <p>
            Open a new client session and ask it to call <code>relay_status</code>. This window updates
            automatically.
          </p>
          <small>
            If the service is waking up, wait a minute and retry sign-in. Keep work paused until the
            agent confirms access.
          </small>
        </>
      )}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {current ? (
        <Button onClick={() => popup('Agent details', current)}>Agent details</Button>
      ) : (
        <Button
          disabled={busy}
          onClick={async () => {
            try {
              await mutate('/mcp/cancel', { agent: setup.agent })
              open(null)
            } catch (e) {
              setError(e.message)
            }
          }}
        >
          Cancel setup
        </Button>
      )}
    </>
  )
}

function McpTasks({ agent }) {
  const { mutate, busy } = useApp()
  const [message, setMessage] = useState('')
  const save = async (file) => {
    try {
      if (file?.size > 60000) throw Error('Use a JSON file smaller than 60 KB.')
      const tasks = file ? JSON.parse(await file.text()) : null
      if (file && (!tasks || typeof tasks !== 'object')) throw Error('Select an approved task list.')
      await mutate('/mcp/tasks', { agent: agent.id, tasks }, file ? 'Tasks saved' : 'Tasks cleared')
      setMessage(file ? 'Approved list saved. Ask the agent to call relay_next.' : 'List cleared.')
    } catch (e) {
      setMessage(e instanceof SyntaxError ? 'Choose a valid JSON file.' : e.message)
    }
  }
  return (
    <details>
      <summary>Approved tasks for relay_next</summary>
      <p>
        Optional. Replace the list with up to eight independent issues. Use a fresh requestKey for each
        round. Include only paths, issues and shared identifiers. Ordinary reservations remain available.
      </p>
      <CopyBox
        value={
          '{"requestKey":"round1","tasks":[{"issue":42,"paths":["cart.js"],"claims":[{"kind":"symbol","key":"total","op":"change"}]}]}'
        }
      />
      <label>
        Replace approved tasks
        <input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files[0]
            if (file) save(file)
            e.target.value = ''
          }}
        />
      </label>
      <Button disabled={busy} onClick={() => save(null)}>
        Clear list
      </Button>
      <p role="status">{message}</p>
    </details>
  )
}
