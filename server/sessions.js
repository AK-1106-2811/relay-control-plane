import { createHash } from 'node:crypto'
import { enqueue, hash, token } from './db.js'
import { checkLoginGrants, lockIdentity, register, signIn } from './github.js'

const proofCookie = '__Host-relay-login'
const randomValue = /^[A-Za-z0-9_-]{43}$/

export function signInRoutes(app, db, demo, origin, cookie) {
  const env = process.env
  const free = !demo && env.MODE === 'live' && env.RELAY_PUBLIC_FREE === 'true'
  // The GitHub setup return is public. Never trust its installation ID,
  // repository names or return URL. Start a new browser-bound sign-in.
  if (free)
    app.get('/install/complete', (_req, res) =>
      res.set('Cache-Control', 'no-store').redirect(303, '/auth/github?setup=1'),
    )
  app.get('/auth/github', async (req, res) => {
    if (demo) return res.redirect('/')
    const state = token()
    const verifier = token()
    await db.all('insert into login_attempts(id,proof,after_install) values($1,$2,$3)', [
      hash(state),
      hash(verifier),
      free && req.query.setup === '1',
    ])
    res.cookie(proofCookie, verifier, { ...cookie, maxAge: 600000 })
    res.redirect(
      'https://github.com/login/oauth/authorize?' +
        new URLSearchParams({
          client_id: env.GH_CLIENT_ID,
          redirect_uri: origin + '/auth/callback',
          state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        }),
    )
  })
  app.get('/auth/callback', async (req, res) => {
    if (demo) return res.redirect('/')
    const { state, code, error } = req.query
    const verifier = req.cookies[proofCookie]
    // Only fixed outcomes may appear in the return URL. Never echo provider data.
    const back = (reason) => res.redirect(303, '/?signin=' + reason)
    if (typeof state !== 'string' || !randomValue.test(state) || !randomValue.test(verifier))
      return back('expired')
    try {
      // Consume once, before contacting GitHub. A stale tab must not clear the
      // cookie belonging to a newer attempt in the same browser.
      const attempt = await db.one(
        `delete from login_attempts where id=$1 and proof=$2
        and started > clock_timestamp()-interval '10 minutes' returning started::text as started,after_install`,
        [hash(state), hash(verifier)],
      )
      if (!attempt) return back('expired')
      res.clearCookie(proofCookie, cookie)
      if (error === 'access_denied') return back('cancelled')
      if (error !== undefined || typeof code !== 'string' || !code || code.length > 1024)
        return back('expired')
      const user = await signIn(code, verifier)
      const sid = token()
      const issued = await db.tx(async (t) => {
        await lockIdentity(t, user.userId)
        const blocked = await t.one(
          `select 1 where clock_timestamp() >= $2::timestamptz + interval '10 minutes'
           or exists(select 1 from session_revocations where user_id=$1 and revoked_at >= $2::timestamptz)`,
          [user.userId, attempt.started],
        )
        if (blocked) return false
        if (env.PRACTICE_BRANCH && env.RELAY_REPO_ID && env.RELAY_OWNER_ID) {
          user.practice = env.PRACTICE_BRANCH
          user.hosted = true
          const r = user.repos.find((x) => x.id === env.RELAY_REPO_ID)
          if (r) {
            await register(t, r)
            await enqueue(t, r.id)
          }
        }
        // Registration in the single-repo lesson already holds the exclusive
        // installation lock. Throwing here also rolls back that registration.
        await checkLoginGrants(t, user.repos, attempt.started)
        if (req.cookies.sid) await t.all('delete from sessions where id=$1', [hash(req.cookies.sid)])
        await t.all(
          "insert into sessions(id,profile,expires,login_started) values($1,$2,clock_timestamp()+interval '15 minutes',$3)",
          [hash(sid), JSON.stringify(user), attempt.started],
        )
        return true
      })
      if (!issued) return back('expired')
      res
        .cookie('sid', sid, { ...cookie, maxAge: 900000 })
        .redirect(303, free && attempt.after_install ? '/?setup=github' : '/')
    } catch (err) {
      if (err.status === 403) return back('restricted')
      if (err.status === 401) return back('expired')
      console.error('Sign-in failed', res.get('X-Request-Id'), err.http || err.name)
      return back('unavailable')
    }
  })
}
