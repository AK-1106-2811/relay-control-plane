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
