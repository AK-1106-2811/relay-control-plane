import { extract, fields } from './language.mjs'
export const money = (n) => '₹' + n.toLocaleString('en-IN')
export const delivery = (n) => (n === 1 ? 'Tomorrow' : n + ' days')
export const policy = (n) => (n === 0 ? 'Exchange only' : n + '-day returns')
export const labels = {
  product: 'Sneakers',
  price: 'Price',
  stock: 'In stock',
  delivery: 'Delivery',
  returns: 'Returns',
}
export const format = {
  product: (p) => p.color + ' · UK ' + p.size,
  price: money,
  stock: (b) => (b ? 'Yes' : 'No'),
  delivery,
  returns: policy,
}
export const initial = () => [
  {
    store: 'Indiranagar',
    pin: '560001',
    color: 'black',
    size: 9,
    price: 3999,
    stock: 2,
    delivery: 4,
    returns: 0,
    version: 1,
    online: true,
  },
  {
    store: 'Koramangala',
    pin: '560001',
    color: 'black',
    size: 9,
    price: 4499,
    stock: 1,
    delivery: 1,
    returns: 14,
    version: 1,
    online: true,
  },
]
const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
export function usable(o) {
  return (
    o?.online === true &&
    typeof o.store === 'string' &&
    !!o.store.trim() &&
    /^[1-9]\d{5}$/.test(o.pin) &&
    ['black', 'white'].includes(o.color) &&
    integer(o.size, 1, 15) &&
    integer(o.stock, 0, 999) &&
    integer(o.price, 1, 999999) &&
    integer(o.delivery, 1, 90) &&
    integer(o.returns, 0, 90) &&
    integer(o.version, 1, Number.MAX_SAFE_INTEGER)
  )
}
const matches = {
  product: (o, v) => o.color === v.color && o.size === v.size,
  price: (o, v) => o.price === v,
  stock: (o, v) => o.stock > 0 && v === true,
  delivery: (o, v) => o.delivery === v,
  returns: (o, v) => o.returns === v,
}

function quote(o) {
  return {
    product: { color: o.color, size: o.size },
    price: o.price,
    stock: true,
    delivery: o.delivery,
    returns: o.returns,
  }
}
function wording(o) {
  return (
    o.store +
    ' lists ' +
    o.color +
    ' sneakers in UK ' +
    o.size +
    ' for ' +
    money(o.price) +
    '. Estimated delivery ' +
    (o.delivery === 1 ? 'tomorrow' : 'in ' + o.delivery + ' days') +
    '. ' +
    policy(o.returns) +
    '.'
  )
}
// This layer also accepts structured claims. One row is one atomic offer
// for one pair, including its serviceable PIN and current policy.
export function compare(claims, pin, offers) {
  const rows = offers.map((o) => {
    const eligible = usable(o) && o.pin === pin
    const checks = Object.fromEntries(
      fields.map((f) => [f, eligible && claims[f] !== undefined ? matches[f](o, claims[f]) : null]),
    )
    return { store: o.store, eligible, checks, complete: fields.every((f) => checks[f] === true) }
  })
  const supported = fields.filter((f) => rows.some((r) => r.checks[f] === true))
  return { rows, supported, match: rows.findIndex((r) => r.complete) }
}
export function verify(text, pin, offers) {
  const { claims, evidence, issues } = extract(text)
  const result = compare(claims, pin, offers)
  if (typeof pin !== 'string' || !/^[1-9]\d{5}$/.test(pin)) issues.push('Enter a six-digit PIN code.')
  const usableData = offers.length > 0 && offers.every(usable)
  const matched = result.match >= 0
  const allSeparate = result.supported.length === fields.length
  let status, reason
  if (issues.length || (!matched && !usableData)) {
    status = 'Review'
    reason = issues[0] || 'A store record is missing or unavailable. Check again before quoting.'
  } else if (matched) {
    status = 'Verified'
    reason = offers[result.match].store + ' supports all five claims for ' + pin + '.'
  } else {
    status = 'Blocked'
    const absent = fields
      .filter((f) => !result.supported.includes(f))
      .map((f) => labels[f].toLowerCase())
    reason = allSeparate
      ? 'Each claim checks out separately. No single store can fulfil them together.'
      : !result.rows.some((r) => r.eligible)
        ? 'No offer covers this PIN code.'
        : 'No matching offer for ' + absent.join(', ') + '.'
  }
  const alternatives = []
  if (status === 'Blocked') {
    for (const [i, o] of offers.entries()) {
      if (!result.rows[i].checks.product || o.stock < 1) continue
      const candidate = quote(o)
      if (compare(candidate, pin, [o]).match === 0)
        alternatives.push({ store: o.store, version: o.version, claims: candidate, reply: wording(o) })
    }
  }
  const reply =
    matched && status === 'Verified'
      ? wording(offers[result.match])
      : alternatives.length
        ? alternatives.map((a) => a.reply).join('\n')
        : 'I can’t confirm this offer yet. Let me check with the store.'
  return {
    status,
    reason,
    pin,
    text,
    claims,
    issues,
    evidence,
    ...result,
    independent: !issues.length && allSeparate,
    alternatives,
    reply,
    records: structuredClone(offers),
    checkedAt: new Date().toISOString(),
  }
}

// Final display is synchronous with the second read in this local simulator.
// Never publish the preliminary answer, even if a version counter was missed.
export function release(ticket, latest) {
  const final = verify(ticket.text, ticket.pin, latest)
  const changed = JSON.stringify(ticket.records) !== JSON.stringify(final.records)
  return { ...final, changed, previous: changed ? ticket : undefined }
}
