import { initial, money, policy, verify, release } from './assurance.mjs'

export function draft(o, lang = 'English') {
  if (lang === 'Hindi')
    return (
      [
        (o.color === 'black' ? 'काले' : 'सफेद') + ' जूते साइज ' + o.size,
        money(o.price),
        'स्टॉक में हैं',
        o.delivery === 1 ? 'कल डिलीवरी' : o.delivery + ' दिन में डिलीवरी',
        o.returns ? o.returns + ' दिन में वापसी' : 'सिर्फ एक्सचेंज',
      ].join(', ') + '।'
    )
  if (lang === 'Hinglish')
    return (
      [
        (o.color === 'black' ? 'Kaale' : 'White') + ' shoes size ' + o.size,
        money(o.price) + ' mein',
        'available hai',
        o.delivery === 1 ? 'kal tak delivery' : o.delivery + ' din mein delivery',
        o.returns ? o.returns + ' din ka return' : 'sirf exchange',
      ].join(', ') + '.'
    )
  return (
    [
      o.color === 'black' ? 'Black sneakers size ' + o.size : 'White sneakers size ' + o.size,
      money(o.price),
      'in stock',
      o.delivery === 1 ? 'delivery tomorrow' : 'delivery in ' + o.delivery + ' days',
      policy(o.returns).toLowerCase(),
    ].join(', ') + '.'
  )
}
export const cases = [
  'Mixed offers',
  'Valid offer',
  'Last pair sold',
  'Wrong price',
  'Missing data',
  'Unclear wording',
]
export function example(index) {
  const offers = initial()
  const claim = { ...offers[1] }
  if (index === 0) claim.price = offers[0].price
  if (index === 3) claim.price = 3499
  if (index === 4) offers[1].online = false
  return { offers, claim, sell: index === 2, unclear: index === 5 }
}

// Expected labels come from controlled interventions, not the verifier.
// Variations share phrasing and underlying structure. These are regression
// checks, not independent conversations or a language accuracy estimate.
export function* scenarios() {
  const groups = [
    ['Valid', 100],
    ['Price', 60],
    ['Stock or size', 60],
    ['Delivery', 50],
    ['Returns', 50],
    ['Mixed offers', 100],
    ['Changed stock', 50],
    ['Missing data', 30],
  ]
  let id = 0
  for (const [group, n] of groups)
    for (let i = 0; i < n; i++) {
      const offers = initial(),
        [a, b] = offers
      id++
      for (const o of offers) {
        o.price += id * 3
        o.size = 6 + (i % 6)
        o.color = i % 4 ? 'black' : 'white'
      }
      a.delivery = 3 + (i % 4)
      b.returns = [7, 14, 30][i % 3]
      const claim = { ...(i % 2 && group === 'Valid' ? a : b) }
      switch (group) {
        case 'Price':
          claim.price -= 100
          break
        case 'Stock or size':
          if (i % 2) claim.size++
          else b.stock = 0
          break
        case 'Delivery':
          claim.delivery = 2
          break
        case 'Returns':
          claim.returns = 5
          break
        case 'Mixed offers':
          if (i % 2) claim.price = a.price
          else claim.returns = a.returns
          break
        case 'Missing data':
          b.online = false
          break
      }
      const latest = structuredClone(offers)
      if (group === 'Changed stock') {
        latest[1].stock = 0
        latest[1].version++
      }
      const lang = ['English', 'Hindi', 'Hinglish'][id % 3]
      yield {
        id,
        group,
        lang,
        text: draft(claim, lang),
        pin: claim.pin,
        offers,
        latest,
        expected: group === 'Valid' ? 'Verified' : group === 'Missing data' ? 'Review' : 'Blocked',
      }
    }
}
export function benchmark() {
  const groups = {}
  for (const s of scenarios()) {
    const first = verify(s.text, s.pin, s.offers)
    const final = release(first, s.latest)
    const counts = (groups[s.group] ??= {
      cases: 0,
      unchecked: 0,
      independent: 0,
      oneStore: 0,
      combined: 0,
      review: 0,
      errors: 0,
    })
    counts.cases++
    counts.unchecked++
    if (first.independent) counts.independent++
    if (first.status === 'Verified') counts.oneStore++
    if (final.status === 'Verified') counts.combined++
    if (final.status === 'Review') counts.review++
    if (final.status !== s.expected) counts.errors++
  }
  return groups
}
