import { addAgent, reserve } from './leases.js'
import { log } from './db.js'
export async function seed(db) {
  await db.tx(async (t) => {
    if (await t.one("select id from repos where id='demo'")) return
    await t.all("insert into repos(id,name,synced) values('demo','acme / storefront',now())")
    const agents = []
    for (const name of ['Claude Code', 'Codex', 'Cursor', 'Gemini'])
      agents.push(await addAgent(t, 'demo', { name }))
    const samples = [
      [
        248,
        'Fix checkout session timeout',
        0,
        'Verified',
        'fix/checkout-timeout',
        'src/checkout/session.ts',
        'Refreshes the payment session before expiry and preserves the original cart.',
        221,
      ],
      [
        247,
        'Add OAuth refresh token rotation',
        1,
        'Overlap',
        'feat/token-rotation',
        'src/auth/refresh.ts',
        'Both changes rotate refresh tokens. Applying both can invalidate a new session. Keep one rotation path and share it between callers.',
        219,
      ],
      [
        246,
        'Optimize product image loading',
        2,
        'Verifying',
        'perf/image-loading',
        'src/media/loader.ts',
        'Comparing image loading behavior with the issue and five other pull requests.',
        217,
      ],
      [
        245,
        'Update order confirmation email',
        3,
        'Verified',
        'feat/order-email',
        'emails/order.tsx',
        'Adds the requested order summary and delivery estimate. Only email templates changed.',
        215,
      ],
      [
        244,
        'Renew expired user sessions',
        0,
        'Overlap',
        'fix/session-renewal',
        'src/session/renew.ts',
        'Session renewal rotates tokens already handled by #247. Reuse the authentication service instead.',
        210,
      ],
      [
        243,
        'Improve cart empty state',
        2,
        'Verified',
        'feat/empty-cart',
        'src/cart/empty.tsx',
        'The empty state includes the requested link and accessible heading.',
        205,
      ],
    ]
    for (const [i, [num, title, index, status, branch, file, reason, issue]] of samples.entries()) {
      const { lease } = await reserve(t, 'demo', {
        agent: agents[index].id,
        issue,
        paths: [file],
        ttl: 45 + ((i * 37) % 185),
      })
      await t.all(`update leases set branch=$1,created=now()-$2*interval '1 minute' where id=$3`, [
        branch,
        i * 8 + 13,
        lease.id,
      ])
      const peer = num === 247 ? 244 : 247
      const detail = {
        files: [file],
        reason,
        issueTitle: title,
        peers: 5,
        conflicts:
          status === 'Overlap'
            ? [
                {
                  number: peer,
                  relation: 'duplicate',
                  evidence: 'Both patches issue new refresh tokens for the same session.',
                },
              ]
            : [],
      }
      await t.all(
        `insert into pulls(repo,num,sha,title,branch,issue,agent,status,detail,updated)
    values('demo',$1,$2,$3,$4,$5,$6,$7,$8,now()-$9*interval '1 minute')`,
        [
          num,
          lease.id.replaceAll('-', ''),
          title,
          branch,
          issue,
          agents[index].name,
          status,
          JSON.stringify(detail),
          [2, 5, 8, 14, 26, 39][i],
        ],
      )
    }
    await reserve(t, 'demo', { agent: agents[1].id, issue: 231, paths: ['src/pricing/'], ttl: 120 })
    await reserve(t, 'demo', {
      agent: agents[3].id,
      issue: 232,
      paths: ['src/search/filters.ts', 'tests/search/'],
      ttl: 90,
    })
    await t.all(`update events set at=now()-interval '1 hour' where repo='demo'`)
    const kinds = ['lease', 'verified', 'collision', 'merged']
    const data = [
      [1, 0, 2, 1, 1, 2, 4, 1, 1, 0, 2, 1, 3, 1, 0, 1, 4, 2, 5, 3, 1, 1, 2, 3],
      [1, 0, 1, 2, 1, 3, 2, 1, 4, 2, 1, 0, 1, 1, 0, 1, 3, 2, 1, 2, 2, 4, 2, 3],
      [0, 0, 1, 0, 0, 0, 2, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 1, 1],
      [1, 1, 2, 1, 4, 2, 0, 1, 1, 2, 2, 1, 3, 2, 1, 1, 2, 1, 2, 4, 3, 2, 3, 4],
    ]
    const messages = [
      'Claude Code reserved the checkout module',
      'Issue and scope checks passed',
      'Overlapping lease stopped in src/auth/',
      'GitHub merged a verified change',
    ]
    for (const [i, values] of data.entries()) {
      await t.all(
        `insert into events(repo,kind,message,at) select 'demo',$1,$2,now()-((24-ord)*60+v*7)*interval '1 minute'
    from unnest($3::int[]) with ordinality as a(n,ord) cross join lateral generate_series(1,n) v`,
        [kinds[i], messages[i], values],
      )
    }
    await log(t, 'demo', 'blocked', 'Token rotation overlaps with #244')
    await log(t, 'demo', 'verified', '#248 passed all verification checks')
  })
}
