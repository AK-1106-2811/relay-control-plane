import React, { useEffect, useRef, useState } from 'react'
import {
  Activity,
  TriangleAlert,
  Download,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react'

const initial = { days: 30, query: '', kind: '' }

// Keep search terms out of URLs and proxy access logs.
async function request(url, body, signal, download = false) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) throw Error((await response.json()).error || 'Could not load activity.')
  if (!download) return response.json()
  const blob = await response.blob()
  if (signal.aborted) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'relay-events.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function ActivityLog({ repo, latest }) {
  const url = '/api/repos/' + repo + '/activity'
  const [filter, setFilter] = useState(initial)
  const [view, setView] = useState(null)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const controller = useRef(null)
  const heading = useRef(null)
  const dirty = view && Object.keys(filter).some((k) => filter[k] !== view.filter[k])
  const newer = view && latest && BigInt(latest) > BigInt(view.window.through)
  async function load(criteria, history = [], download = false) {
    controller.current?.abort()
    const { signal } = (controller.current = new AbortController())
    setPending(download ? 'export' : 'load')
    setError('')
    try {
      if (download)
        return await request(url + '/export', { ...criteria, window: view.window }, signal, true)
      const page = await request(
        url,
        { ...criteria, ...(history.length ? { window: view.window, before: history.at(-1) } : {}) },
        signal,
      )
      if (signal.aborted) return
      if (page.items.length !== Math.min(50, page.window.count - history.length * 50))
        throw Error('Activity changed. Refresh the results to continue.')
      setView({ ...page, kinds: page.kinds ?? view.kinds, filter: criteria, history })
      if (view) heading.current?.scrollIntoView({ block: 'start' })
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof TypeError
            ? 'The request was interrupted. Refresh the results and try again.'
            : e.message,
        )
    } finally {
      if (!signal.aborted) setPending('')
    }
  }
  useEffect(() => {
    load(initial)
    return () => controller.current?.abort()
  }, [repo])
  const offset = (view?.history.length ?? 0) * 50
  const count = view?.window.count ?? 0
  const kinds = new Set(view?.kinds.map((k) => k.kind))
  if (filter.kind) kinds.add(filter.kind)
  const nav = (
    <div className="logPager">
      <button
        className="btn"
        disabled={!!pending || dirty || !offset}
        onClick={() => load(filter, view.history.slice(0, -1))}
      >
        <ChevronLeft />
        Newer
      </button>
      <button
        className="btn"
        disabled={!!pending || dirty || !view?.next}
        onClick={() => load(filter, [...view.history, view.next])}
      >
        Older
        <ChevronRight />
      </button>
    </div>
  )
  return (
    <section className="panel activityLog" ref={heading}>
      <div className="logHeading">
        <div>
          <h2>Repository activity</h2>
          <small>
            Up to 30 days of history. Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}.
          </small>
        </div>
        <button
          className="btn"
          disabled={!!pending || dirty || !count}
          onClick={() => load(filter, [], true)}
        >
          <Download />
          {pending === 'export' ? 'Exporting…' : 'Export all matches'}
        </button>
      </div>
      <form
        className="logFilters"
        onSubmit={(e) => {
          e.preventDefault()
          load(filter)
        }}
      >
        <label>
          Search messages
          <input
            type="search"
            maxLength="120"
            placeholder="Agent, file or #issue"
            value={filter.query}
            onChange={(e) => setFilter({ ...filter, query: e.target.value })}
          />
        </label>
        <label>
          Time period
          <select
            value={filter.days}
            onChange={(e) => setFilter({ ...filter, days: Number(e.target.value) })}
          >
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <label>
          Event type
          <select value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value })}>
            <option value="">All events</option>
            {[...kinds].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <button disabled={!!pending} className="btn primary">
          {dirty ? <Search /> : <RefreshCw />}
          {dirty ? 'Apply' : 'Refresh'}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!!pending}
          onClick={() => {
            setFilter(initial)
            load(initial)
          }}
        >
          Reset
        </button>
      </form>
      {error && (
        <div className="warn" role="alert">
          {error}
        </div>
      )}
      <div className="logHeading">
        <div role="status">
          {pending === 'load'
            ? 'Loading activity…'
            : !view
              ? 'Activity unavailable'
              : !count
                ? 'No matches'
                : offset +
                  1 +
                  '–' +
                  (offset + view.items.length) +
                  ' of ' +
                  count.toLocaleString() +
                  ' events'}
          {dirty ? (
            <small>Apply the filters to update these results.</small>
          ) : newer ? (
            <small>New activity is available. Refresh to include it.</small>
          ) : null}
        </div>
        {nav}
      </div>
      {view?.items.map((e) => (
        <div key={e.id} className="listitem">
          {['collision', 'error', 'blocked'].includes(e.kind) ? (
            <TriangleAlert color="#de8116" />
          ) : (
            <Activity />
          )}
          <div>
            {e.message}
            <small>
              {e.kind} · <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time>
            </small>
          </div>
        </div>
      ))}
      {(view?.next || offset > 0) && (
        <div className="logHeading">
          <small>The JSON export includes every matching page.</small>
          {nav}
        </div>
      )}
    </section>
  )
}
