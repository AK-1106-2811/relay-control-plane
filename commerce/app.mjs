import { verify, release, format, labels, usable, money, policy, delivery } from './assurance.mjs'
import { fields } from './language.mjs'
import { cases, example, draft, benchmark } from './scenarios.mjs'

const $ = (id) => document.getElementById(id)
const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
let offers,
  config,
  last,
  serial = 0,
  active,
  history = []
const times = (t) => new Date(t).toLocaleTimeString('en-IN')
const keys = ['price', 'stock', 'delivery', 'returns', 'size', 'color', 'online']
const names = ['Price (₹)', 'Pairs left', 'Delivery (days)', 'Returns', 'UK size', 'Colour', 'Source']
function renderOffers() {
  const input = (o, i, key, j) => {
    const attrs =
      'aria-label="' + o.store + ' ' + names[j] + '" data-i="' + i + '" data-key="' + key + '"'
    const options = { color: ['black', 'white'], online: [true, false], returns: [0, 7, 14, 30] }[key]
    return options
      ? '<select ' +
          attrs +
          '>' +
          options
            .map(
              (v) =>
                '<option value="' +
                v +
                '" ' +
                (v === o[key] ? 'selected' : '') +
                '>' +
                (key === 'returns' ? policy(v) : key === 'online' ? (v ? 'Online' : 'Offline') : v) +
                '</option>',
            )
            .join('') +
          '</select>'
      : '<input ' +
          attrs +
          ' type="number" required min="' +
          (key === 'stock' ? 0 : 1) +
          '" max="' +
          { delivery: 90, price: 999999, stock: 999, size: 15 }[key] +
          '" value="' +
          (o[key] ?? '') +
          '">'
  }
  $('stores').innerHTML =
    '<div></div>' +
    offers.map((o) => '<b>' + o.store + '</b>').join('') +
    keys
      .map((k, j) => '<span>' + names[j] + '</span>' + offers.map((o, i) => input(o, i, k, j)).join(''))
      .join('')
  versions()
}
function versions() {
  $('revision').textContent = offers.map((o) => 'v' + o.version).join(' / ')
  $('sell').disabled = !offers[1].online || offers[1].stock !== 1
}
function load() {
  config = example($('scenario').selectedIndex)
  offers = config.offers
  $('pin').value = '560001'
  $('draft').value = exampleDraft()
  $('run').textContent = config.sell ? 'Verify and simulate sale' : 'Verify promise'
  renderOffers()
  if (config.sell) {
    last = null
    $('verdict').innerHTML =
      '<h2>One pair left at Koramangala</h2><p>Run the check to sell the last pair between approval and display. Watch what changes when RELAY checks again.</p>'
    $('reply').hidden = true
  } else run()
}
function exampleDraft() {
  const language = $('language').value
  const o = config.claim
  const text =
    language === 'English'
      ? 'The black sneakers in size 9 are available for ' +
        money(o.price) +
        ', with delivery tomorrow and a 14-day return policy.'
      : draft(o, language)
  return text + (config.unclear ? ' Free delivery.' : '')
}
function stale() {
  if (last) {
    $('verdict').innerHTML =
      '<h2>Recheck needed</h2><p>The draft or store data changed. The previous result is in Receipts.</p>'
    $('reply').hidden = true
    last = null
  }
}
function sell() {
  if (offers[1].stock === 1 && offers[1].online) {
    offers[1].stock = 0
    offers[1].version++
    renderOffers()
  }
}
function run(sale = false) {
  if (!$('stores').reportValidity()) return
  const first = verify($('draft').value, $('pin').value.trim(), offers)
  if (sale || config.sell) sell()
  config.sell = false
  $('run').textContent = 'Verify promise'
  last = { ...release(first, offers), id: 'PRM-' + String(++serial).padStart(4, '0') }
  history.unshift(last)
  history.length = Math.min(history.length, 50)
  $('count').textContent = history.length
  present(last, 'verdict', 'reply')
}
function cell(o, k) {
  return {
    price: money(o.price),
    delivery: delivery(o.delivery),
    returns: policy(o.returns),
    stock: o.stock + ' left',
    product: format.product(o),
  }[k]
}
function present(t, verdict, reply) {
  const blocked = t.status === 'Blocked',
    ok = t.status === 'Verified'
  const mark = ok ? '✓' : blocked ? '×' : '?'
  const name = ok ? 'Promise verified' : blocked ? 'Promise blocked' : 'Needs review'
  const results = t.rows
    .map((r, i) => '<th>' + r.store + '<small>v' + t.records[i].version + '</small></th>')
    .join('')
  const grid = fields
    .map(
      (k) =>
        '<tr><th scope="row">' +
        labels[k] +
        '<small>' +
        (t.claims[k] === undefined ? 'Unclear' : format[k](t.claims[k])) +
        '</small></th>' +
        t.rows
          .map((r, i) => {
            const check = r.checks[k],
              o = t.records[i]
            return (
              '<td><span class="' +
              (check === true ? 'yes' : check === false ? 'no' : 'unknown') +
              '">' +
              (check === null ? '–' : check ? '✓' : '×') +
              '</span> ' +
              (!usable(o) ? 'Offline' : !r.eligible ? 'Outside PIN' : cell(o, k)) +
              '</td>'
            )
          })
          .join('') +
        '</tr>',
    )
    .join('')
  $(verdict).innerHTML =
    '<div class="decision ' +
    t.status +
    '"><i>' +
    mark +
    '</i><div><h2>' +
    name +
    '</h2><p>' +
    escape(t.reason) +
    '</p></div></div>' +
    (t.changed
      ? '<div class="changed">Stock changed during verification. Koramangala went from 1 to 0 pairs. First check <b>' +
        t.previous.status +
        '</b>. Final check <b>' +
        t.status +
        '</b>.</div>'
      : '') +
    '<div class="row"><h2>Claim evidence</h2><small>' +
    t.supported.length +
    ' of 5 individually supported</small></div>' +
    '<div class="scroll"><table><thead><tr><th>Draft claim</th>' +
    results +
    '</tr></thead><tbody>' +
    grid +
    '</tbody></table></div>' +
    '<div class="joint"><span>Stores matching all claims</span><strong>' +
    (t.issues.length ? 'Unclear' : t.rows.filter((r) => r.complete).length + ' of 2') +
    '</strong></div>' +
    '<details><summary>How RELAY read the draft</summary><p>The local classifier compares phrases with labelled examples. Similarity measures wording overlap, not factual accuracy. Strict rules check each value.</p>' +
    t.evidence
      .map(
        (e) =>
          '<div class="extraction"><span>' +
          escape(e.phrase) +
          '</span><b>' +
          escape(e.field) +
          ' · ' +
          e.similarity.toFixed(2) +
          '</b></div>',
      )
      .join('') +
    t.issues.map((s) => '<p>' + escape(s) + '</p>').join('') +
    '</details>'
  $(reply).hidden = false
  $(reply).innerHTML =
    '<div class="row"><h2>Shopper preview</h2><span class="tag">' +
    (t.alternatives.length ? 'Corrected' : ok ? 'Verified' : 'Safe reply') +
    '</span></div>' +
    t.reply
      .split('\n')
      .map((s) => '<p class="quote">' + escape(s) + '</p>')
      .join('') +
    '<div class="row end"><small>' +
    t.id +
    ' · ' +
    times(t.checkedAt) +
    '</small><button class="link download">Download receipt ↓</button></div>'
  $(reply).querySelector('.download').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }))
    a.download = t.id + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
  }
}
function showHistory(t) {
  active = t
  $('list').innerHTML =
    history
      .map(
        (item, i) =>
          '<button data-record="' +
          i +
          '" class="' +
          (item === active ? 'selected' : '') +
          '"><strong>' +
          item.id +
          ' · ' +
          item.status +
          '</strong><small>' +
          times(item.checkedAt) +
          '</small><p>' +
          escape(item.text) +
          '</p></button>',
      )
      .join('') || '<p>No receipts yet. Check a draft first.</p>'
  $('record').hidden = !t
  $('preview').hidden = !t
  $('clear').disabled = !t
  if (t) present(t, 'record', 'preview')
  else {
    $('record').replaceChildren()
    $('preview').replaceChildren()
  }
}
$('list').onclick = (e) => {
  const b = e.target.closest('button')
  if (b) showHistory(history[b.dataset.record])
}
$('clear').onclick = () => {
  history = []
  $('count').textContent = '0'
  showHistory()
}
document.querySelectorAll('nav button').forEach(
  (b) =>
    (b.onclick = () => {
      for (const tab of document.querySelectorAll('nav button')) {
        $(tab.dataset.tab).hidden = b !== tab
        if (b === tab) tab.setAttribute('aria-current', 'page')
        else tab.removeAttribute('aria-current')
      }
      if (b.dataset.tab === 'history') showHistory(history[0])
    }),
)
$('bench').onclick = () => {
  $('bench').disabled = true
  $('scores').textContent = 'Checking all cases…'
  setTimeout(() => {
    const groups = benchmark()
    let unsafe = 0,
      early = 0,
      missed = 0
    const body = Object.entries(groups)
      .map(([name, c]) => {
        if (name !== 'Valid') {
          unsafe += c.independent
          early += c.oneStore
          missed += c.combined
        }
        return (
          '<tr><th>' +
          name +
          '</th><td>' +
          c.cases +
          '</td><td>' +
          c.unchecked +
          '</td><td>' +
          c.independent +
          '</td><td>' +
          c.oneStore +
          '</td><td><b>' +
          c.combined +
          '</b></td></tr>'
        )
      })
      .join('')
    $('scores').innerHTML =
      '<table><thead><tr><th>Scenario</th><th>Cases</th><th>Unchecked</th><th>Separate checks</th><th>One store</th><th>RELAY</th></tr></thead><tbody>' +
      body +
      '</tbody></table><p>Separate checks passed ' +
      unsafe +
      ' unsupported drafts. Requiring one store reduced that to ' +
      early +
      '. After the final recheck, RELAY passed ' +
      missed +
      ' unsupported drafts and ' +
      groups.Valid.combined +
      ' valid ones. It flagged ' +
      groups['Missing data'].review +
      ' incomplete cases for review.</p>'
    $('bench').disabled = false
  }, 40)
}
$('stores').oninput = (e) => {
  const { i, key } = e.target.dataset
  const v = e.target.value
  offers[i][key] = key === 'online' ? v === 'true' : key === 'color' ? v : v === '' ? null : Number(v)
  offers[i].version++
  stale()
  versions()
}
$('stores').onsubmit = (e) => {
  e.preventDefault()
  run()
}
function checkAndShow(sale) {
  run(sale)
  if (last && window.matchMedia('(max-width:1000px)').matches)
    $('verdict').scrollIntoView({ block: 'start' })
}
$('sell').onclick = () => checkAndShow(true)
$('run').onclick = () => checkAndShow(false)
$('draft').oninput = $('pin').oninput = stale
$('language').onchange = () => {
  $('draft').value = exampleDraft()
  stale()
  if (!config.sell) run()
}
$('reset').onclick = $('scenario').onchange = load
$('scenario').innerHTML = cases.map((c) => '<option>' + c + '</option>').join('')
load()
