// Check the exact examples used in the In Sync film with disposable, in-memory inputs.
import assert from 'node:assert/strict'
import { annotate } from '../../server/intents.js'
import { changes } from '../../bin/inspect.js'
import { readFile } from 'node:fs/promises'

const declare = (issue, file, key, op) => ({
  id: issue, issue, paths: [file], intent: [{ kind: 'table', key, op }],
})
const edits = [declare(41, 'schema.sql', 'users.email', 'remove'),
  declare(42, 'receipts.ts', 'users.email', 'use')]
const plans = annotate(edits)
assert.deepEqual(plans.map(plan => plan.alerts.map(a => a.issue)), [[42], [41]])
assert.deepEqual(annotate([edits[0], declare(42, 'receipts.ts', 'users.name', 'use')])
  .map(plan => plan.alerts.length), [0, 0])
console.log('Both declared users.email plans raise an alert. Separate columns do not.')

const original = 'expect(retries).toBe(3)'
const revision = 'expect(retries > 0).toBe(true)'
const review = changes('retry.test.ts', original, revision)
assert.match(review.notes[0].kind, /equality/)
assert.equal(changes('retry.test.ts', original, original).notes.length, 0)
console.log('The proposed retry check raises a warning. Unchanged code does not.')

const subtitles = await readFile(new URL('RELAY-In-Sync.en.srt', import.meta.url), 'utf8')
const times = [...subtitles.matchAll(/00:00:(\d\d),(\d{3})/g)].map(m => Number(m[1]) + m[2]/1000)
assert.equal(times.length, 38)
assert.ok(times.every((s, i) => s >= (times[i-1] ?? 0) && s <= 40))
const plain = subtitles.replace(/^\d+.*$/gm, '').replace(/\s+/g, ' ').trim()
assert.ok(plain.endsWith('RELAY. Run more agents. Stay in control.'))
assert.doesNotMatch(plain, /discount|https?:/i)
console.log('19 caption cues checked. Original tagline confirmed.')

const direct = await readFile(new URL('RELAY-In-Sync-37s.en.srt', import.meta.url), 'utf8')
const cues = text => text.trim().split(/\r?\n\r?\n/).map(block => block.split(/\r?\n/))
const kept = cues(subtitles).filter((_, i) => i !== 1)
const revised = cues(direct)
assert.equal(revised.length, 18)
for (const [index, [number, timing, ...lines]] of revised.entries()) {
  assert.equal(Number(number), index + 1)
  assert.deepEqual(lines, kept[index].slice(2))
  const expected = index === 0 ? '00:00:00,050 --> 00:00:03,040' :
    kept[index][1].replace(/00:00:(\d\d),/g, (_, s) => '00:00:' + String(Number(s) - 3).padStart(2, '0') + ',')
  assert.equal(timing, expected)
}
assert.doesNotMatch(direct, /group chat|simulated demo|discount|https?:/i)
console.log('37-second edit checked. All 18 cues match the revised narration and timing.')

const flagship = cues(await readFile(new URL('RELAY-In-Sync-55s.en.srt', import.meta.url), 'utf8'))
const order = cues(await readFile(new URL('RELAY-One-Order-55s.en.srt', import.meta.url), 'utf8'))
assert.equal(flagship.length, 26)
assert.equal(order.length, 28)
for (const cut of [flagship, order]) {
  let previous = 0
  for (const [i, [number, timing, ...lines]] of cut.entries()) {
    assert.equal(Number(number), i + 1)
    assert.match(timing, /^00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}$/)
    const [start, end] = timing.split(' --> ').map(s => Number(s.slice(6).replace(',', '.')))
    assert.ok(start >= previous && end > start && end <= 55)
    assert.ok(lines.length && lines.length <= 2 && lines.every(s => s.length <= 42))
    previous = end
  }
}
const words = rows => rows.flatMap(row => row.slice(2)).join(' ')
assert.equal(words(flagship.slice(3,14)), words(revised.slice(1,12)))
assert.equal(words(flagship.slice(-3)), words(revised.slice(-3)))
assert.match(words(flagship), /Eighty-one dollars instead of ninety/)
assert.match(words(flagship), /potentially weaker test/)
assert.match(words(flagship), /correction request/)
assert.match(words(flagship), /rechecks it on GitHub/)
console.log('55-second film checked. 26 English cues, including the original coordination and signature lines.')

assert.equal(words(order.slice(0,3)), words(flagship.slice(0,3)))
assert.equal(words(order.slice(-5)), words(flagship.slice(-5)))
assert.match(words(order), /switching tabs, copying updates/)
assert.match(words(order), /One order\. Two emails\./)
assert.doesNotMatch(words(order), /discount|eighty-one|ninety|retry|dollars/i)
const receipts = changes('receipt.test.ts', 'expect(sent).toBe(1)', 'expect(sent > 0).toBe(true)')
assert.match(receipts.notes[0].kind, /equality/)
console.log('28 One Order cues verified. The receipt test change raises the expected warning.')

const shortOrder = cues(await readFile(new URL('RELAY-One-Order-51s.en.srt', import.meta.url), 'utf8'))
const retained = [...order.slice(0,3), ...order.slice(5)]
assert.equal(shortOrder.length, 26)
for (const [i, [number, timing, ...lines]] of shortOrder.entries()) {
  assert.equal(Number(number), i + 1)
  assert.deepEqual(lines, retained[i].slice(2))
  assert.equal(timing, retained[i][1].replace(/00:00:(\d\d),/g, (_, s) =>
    '00:00:' + String(Number(s) - (i < 3 ? 0 : 4)).padStart(2, '0') + ','))
}
assert.match(words(shortOrder), /Who keeps them in sync\? With RELAY,/)
assert.doesNotMatch(words(shortOrder), /\bMe\.|switching tabs|copying updates/i)
console.log('51-second cut verified. Only the two tab-switching cues were removed.')
