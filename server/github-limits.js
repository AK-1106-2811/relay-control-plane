// https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
// A 403 can mean ordinary missing permissions. Only treat it as a rate limit
// if GitHub signals one. Never put the upstream response body in our logs.
export async function githubDelay(response, now = Date.now()) {
  const { headers, status } = response
  const seconds = Number(headers.get('retry-after'))
  const exhausted = headers.get('x-ratelimit-remaining') === '0'
  const reset = exhausted ? Number(headers.get('x-ratelimit-reset')) - now / 1000 : 0
  const delay = Math.max(...[seconds, reset, 0].filter(Number.isFinite))
  if (delay > 0) return Math.min(86400, Math.ceil(delay) + 1)
  if (status === 429 || exhausted) return 60
  if (status === 403) {
    const body = await response.json().catch(() => null)
    if (
      /secondary rate limit|api rate limit exceeded|abuse detection mechanism/i.test(body?.message || '')
    )
      return 60
  }
  return 0
}

const remaining = 'ceil(extract(epoch from (retry_at-clock_timestamp())))::int as seconds'
function delayed(seconds) {
  return Object.assign(new Error('GitHub HTTP 429'), {
    http: 429,
    after: Math.max(1, seconds),
    limited: true,
  })
}

// Persist the delay independently of a particular job. A webhook may supersede
// a running job and clear its retry counter before the HTTP response arrives.
async function defer(db, installation, seconds) {
  const row = await db.one(
    `insert into github_limits(installation,retry_at)
    values($1,now()+$2*interval '1 second')
    on conflict(installation) do update set
      retry_at=greatest(github_limits.retry_at,excluded.retry_at,
        case when github_limits.retry_at between now()-interval '5 minutes' and now()
          then now()+least(3600,60*power(2,github_limits.failures))*interval '1 second' end),
      failures=case when github_limits.retry_at>now() then github_limits.failures
        when github_limits.retry_at<now()-interval '5 minutes' then 1
        else least(6,github_limits.failures+1) end
    returning ${remaining}`,
    [installation, seconds],
  )
  return delayed(row.seconds)
}

export function installationRequests(db, repo, call) {
  if (!repo.installation) return call
  return async (...args) => {
    const wait = await db.one(
      `select ${remaining} from github_limits
      where installation=$1 and retry_at>clock_timestamp()`,
      [repo.installation],
    )
    if (wait) throw delayed(wait.seconds)
    try {
      return await call(...args)
    } catch (error) {
      if ([429, 403].includes(error.http) && (error.http === 429 || error.after > 0)) {
        const seconds =
          Number.isFinite(error.after) && error.after > 0 ? Math.min(86400, Math.ceil(error.after)) : 60
        throw await defer(db, repo.installation, seconds)
      }
      throw error
    }
  }
}
