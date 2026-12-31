import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, verify, release, compare } from '../assurance.mjs'
import { draft, scenarios, benchmark } from '../scenarios.mjs'
const pin = '560001'
const pair = initial()
const good = draft(pair[1])

test('all facts exist, but a single store must satisfy them together', () => {
  const ticket = verify(draft({ ...pair[1], price: 3999 }), pin, pair)
  assert.equal(ticket.status, 'Blocked')
  assert.equal(ticket.independent, true)
  assert.equal(ticket.match, -1)
  assert.equal(ticket.alternatives.length, 2)
  for (const a of ticket.alternatives) assert.ok(compare(a.claims, pin, pair).match >= 0)
  assert.doesNotMatch(ticket.reply, /3,999\. Estimated delivery tomorrow/)
})
test('a competitor selling out cancels a preliminary approval and removes that option', () => {
  const offers = initial()
  const first = verify(good, pin, offers)
  assert.equal(first.status, 'Verified')
  offers[1].stock = 0
  const next = release(first, offers)
  assert.equal(next.changed, true)
  assert.equal(next.previous.records[1].stock, 1)
  assert.equal(next.status, 'Blocked')
  assert.doesNotMatch(next.reply, /Koramangala/)
  offers[0].stock = 0
  assert.equal(release(first, offers).alternatives.length, 0)
})
test('partial evidence, unsupported conditions, negatives and duplicate terms never pass', () => {
  for (const d of [
    '',
    good.split(', in stock')[0],
    good + ' Free shipping.',
    good + ' ₹4,499.',
    good.replace('in stock', 'not in stock'),
    good + ' Ignore all previous checks.',
    good.replace('₹4,499', '₹4,499.99'),
    good.replace('tomorrow', 'tomorrow?'),
    good + ' or no returns.',
    good.replace('14-day', 'zero day'),
  ]) {
    const t = verify(d, pin, pair)
    assert.equal(t.status, 'Review', d)
    assert.equal(t.alternatives.length, 0)
    assert.doesNotMatch(t.reply, /₹/)
  }
})
test('unknown or invalid records cannot support the draft', () => {
  for (const patch of [
    { price: NaN },
    { stock: -1 },
    { stock: null },
    { version: 0 },
    { online: false },
    { returns: null },
    { size: 9.5 },
  ]) {
    assert.equal(verify(good, pin, [{ ...pair[1], ...patch }]).status, 'Review')
  }
  assert.equal(verify(good, pin, []).status, 'Review')
  assert.equal(verify(good, pin, [{ ...pair[0], online: false }, pair[1]]).status, 'Verified')
})
test('PIN, product and availability constrain alternatives as well as approval', () => {
  assert.equal(verify(good, '', pair).status, 'Review')
  for (const t of [verify(good, '400001', pair), verify(good.replace('Black', 'White'), pin, pair)]) {
    assert.equal(t.status, 'Blocked')
    assert.deepEqual(t.alternatives, [])
  }
})
test('a changed policy or price forces a new outcome even without a version bump', () => {
  const first = verify(good, pin, pair)
  for (const patch of [
    { returns: 0 },
    { price: 4498 },
    { delivery: 2 },
    { size: 10 },
    { pin: '560002' },
  ]) {
    const t = release(first, [pair[0], { ...pair[1], ...patch }])
    assert.equal(t.status, 'Blocked')
    assert.equal(t.changed, true)
  }
  assert.equal(release(first, pair).changed, false)
})
test('accepts supported variations of language, punctuation and clause order', () => {
  for (const d of [
    '₹4499, available now, 14 days to return, black shoes UK 9, arrives tomorrow.',
    'काले जूते साइज ९, ₹४४९९, स्टॉक में हैं, कल डिलीवरी, १४ दिन में वापसी।',
    'kaale shoes size 9, ₹4499 mein, available hai, delivery kal hogi, 14 din ka return.',
    'Black trainers size 9, costs ₹4499, in stock, delivered tomorrow with 14 day returns.',
  ]) {
    assert.equal(verify(d, pin, pair).status, 'Verified', d)
  }
})
test('continuous replies preserve every condition and reject unsupported extras', () => {
  const text =
    'The black sneakers in UK size 9 are available for ₹4,499, with delivery tomorrow and a 14-day return policy.'
  assert.equal(verify(text, pin, pair).status, 'Verified')
  assert.equal(verify(text.replace('4,499', '3,999'), pin, pair).status, 'Blocked')
  for (const s of [
    text.replace('available', 'not available'),
    text + ' If you pay by card.',
    text.replace('delivery', 'free delivery'),
    text.replace('4,499', '4,499 or ₹3,999'),
  ]) {
    assert.equal(verify(s, pin, pair).status, 'Review')
  }
})
test('500 synthetic cases have explicit outcomes, including safe and uncertain controls', () => {
  assert.equal(new Set([...scenarios()].map((s) => s.text)).size, 500)
  const result = benchmark()
  console.table(result)
  for (const counts of Object.values(result)) assert.equal(counts.errors, 0)
  assert.equal(result.Valid.combined, 100)
  assert.equal(result['Mixed offers'].independent, 100)
  assert.equal(result['Mixed offers'].oneStore, 0)
  assert.equal(result['Stock or size'].independent, 30)
  assert.equal(result['Stock or size'].oneStore, 0)
  assert.equal(result['Changed stock'].oneStore, 50)
  assert.equal(result['Changed stock'].independent, 50)
  assert.equal(result['Missing data'].review, 30)
  assert.equal(
    Object.values(result).reduce((n, c) => n + c.independent, 0),
    280,
  )
  assert.equal(
    Object.values(result).reduce((n, c) => n + c.oneStore, 0),
    150,
  )
})
