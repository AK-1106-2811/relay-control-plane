import { posix } from 'node:path'
import { hash } from './db.js'

// Read only the old and new sides of each hunk. Never join unrelated lines,
// evaluate a patch, or store source in the check report.
function hunks(patch) {
  const sections = []
  let section, line
  for (const raw of patch.split('\n')) {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    if (header) {
      line = Number(header[1])
      section = { before: [], after: [] }
      sections.push(section)
    } else if (section && /^[ +-]/.test(raw)) {
      const row = { text: raw.length > 601 ? null : raw.slice(1).trim(), line, changed: raw[0] !== ' ' }
      if (raw[0] !== '+') section.before.push(row)
      if (raw[0] !== '-') {
        section.after.push(row)
        line++
      }
    }
  }
  return sections
}

// Deliberately narrow grammar. Arithmetic is performed on parsed finite
// decimal constants only. No identifiers other than the input are allowed.
function multiplier(arg, expression) {
  const expr = expression.replace(/;$/, '').trim()
  const simple = /^([\w$]+)\s*\*\s*(\d*\.?\d+)$/.exec(expr)
  const subtract = /^([\w$]+)\s*-\s*\1\s*\*\s*(\d*\.?\d+)$/.exec(expr)
  const match = simple || subtract
  if (!match || match[1] !== arg || match[2].length > 14) return
  const value = Number(match[2])
  const factor = subtract ? 1 - value : value
  if (factor >= 0 && factor <= 10000) return factor
}

function declaration(row, py) {
  if (!row.text) return
  const match = py
    ? /^def\s+(\w+)\(([^()]*)\)\s*:\s*(.*)$/.exec(row.text)
    : /^(?:export\s+)?function\s+([\w$]+)\(([^()]*)\)\s*\{\s*(.*)$/.exec(row.text)
  const arrow =
    !py && /^(?:export\s+)?const\s+([\w$]+)\s*=\s*(?:\(([^()]*)\)|([\w$]+))\s*=>\s*(.*)$/.exec(row.text)
  if (!match && !arrow) return
  const params = match ? match[2] : (arrow[2] ?? arrow[3])
  const args = params.trim() ? params.split(',').map((x) => x.trim()) : []
  if (args.some((x) => !/^[$a-zA-Z_][\w$]*$/.test(x))) return
  const body = match ? match[3] : arrow[4]
  return { name: (match || arrow)[1], args, body, arrow: !!arrow }
}

const ext = /\.(?:[cm]?[jt]sx?|py)$/
const modulePath = (path) => path.replace(ext, '').replace(/\/(?:index|__init__)$/, '')
function imported(path, text, py) {
  const m = py
    ? /^from\s+([.\w]+)\s+import\s+(\w+)(?:\s+as\s+(\w+))?$/.exec(text)
    : /^import\s*\{\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*\}\s*from\s*['"](\.[^'"]+)['"];?$/.exec(text)
  if (!m) return
  const name = py ? m[2] : m[1]
  const local = (py ? m[3] : m[2]) || name
  const directory = posix.dirname(path)
  const source = py ? m[1].replace(/^\./, '').replaceAll('.', '/') : m[3]
  if (py && m[1].startsWith('..')) return
  const target = py && !m[1].startsWith('.') ? source : posix.join(directory, source)
  return { local, key: modulePath(target) + '#' + name }
}

export function behavior(files) {
  const helpers = new Map(),
    rates = new Map(),
    providers = new Map(),
    calls = new Map()
  const warnings = []
  const stages = new Map()
  for (const file of files) {
    const path = file.filename
    if (!file.patch || !ext.test(path)) continue
    const py = path.endsWith('.py')
    const imports = new Map()
    const sections = hunks(file.patch)
    const location = (line) => ({ path, line })
    const tests = /(?:^|\/)(?:tests?\/|test_|__tests__\/)|[._](?:spec|test)\./i.test(path)
    for (const { before, after } of sections) {
      const prior = new Map()
      for (const row of before) {
        const def = declaration(row, py)
        if (def && row.changed) prior.set(def.name, def.args.length)
      }
      for (const [i, row] of after.entries()) {
        if (!row.text) continue
        const imp = imported(path, row.text, py)
        if (imp) imports.set(imp.local, imp.key)
        const def = declaration(row, py)
        if (!def) continue
        const { name, args, body, arrow } = def
        if (row.changed) {
          if (prior.has(name) && prior.get(name) !== args.length)
            providers.set(modulePath(path) + '#' + name, {
              ...location(row.line),
              name,
              count: args.length,
            })
          prior.delete(name)
        }
        const next = after[i + 1]
        const statement = body || next?.text
        if (!statement || !(row.changed || (!body && next.changed))) continue
        const expression = (
          arrow && !statement.startsWith('{') ? statement : /^return\s+(.+)$/.exec(statement)?.[1]
        )
          ?.replace(/\s*}\s*;?$/, '')
          .trim()
        if (!expression) continue
        const spot = location(row.changed ? row.line : next.line)
        // Match an entire short helper, not a repeated fragment of its body.
        const closed = py
          ? !expression.includes(';')
          : body
            ? arrow || /}\s*;?$/.test(body)
            : /^};?$/.test(after[i + 2]?.text)
        if (
          closed &&
          row.changed &&
          (body || next.changed) &&
          expression.length >= 5 &&
          !/^(?:true|false|null|undefined|None|False|True);?$/.test(expression)
        )
          helpers.set(hash(JSON.stringify([py, name, args, expression])), { ...spot, name })
        if (!closed || args.length !== 1 || tests) continue
        const factor = multiplier(args[0], expression)
        if (factor === undefined) continue
        const rate = { ...spot, name, factor }
        rates.set(name, rate)
        if (factor > 0 && factor < 1) {
          const stage = name.replaceAll('_', '').toLowerCase()
          if (['checkout', 'payment', 'charge', 'applydiscount', 'discount'].includes(stage))
            stages.set(stage, rate)
        }
      }
      for (const [name] of prior)
        providers.set(modulePath(path) + '#' + name, {
          ...location(before.find((r) => r.changed)?.line),
          name,
          count: null,
        })
      if (tests && warnings.length < 8) {
        const equality =
          /^(?:await\s+)?(?:assert(?:\.strict)?\.(?:strictEqual|deepStrictEqual|equal)\(|expect\(.+\)\.to(?:Be|Equal)\(|assert\s+.+==)/
        const removed = before.find((r) => r.changed && r.text && equality.test(r.text))
        const skipped = after.find(
          (r) =>
            r.changed &&
            r.text &&
            /^(?:(?:it|test|describe)\.skip\(|@(?:pytest\.mark|unittest)\.skip)/.test(r.text),
        )
        if (skipped)
          warnings.push(path + ':' + skipped.line + ' · A test was skipped. Check the lost coverage.')
        if (removed && !after.some((r) => r.changed && r.text && equality.test(r.text)))
          warnings.push(
            path +
              ':' +
              removed.line +
              ' · An equality assertion disappeared. Verify that the replacement still checks the expected value.',
          )
      }
    }
    if (imports.size)
      for (const { after } of sections)
        for (const row of after) {
          if (!row.changed || !row.text || /^(?:#|\/\/|import |from )/.test(row.text)) continue
          for (const match of row.text.matchAll(/(?<![.\w$])([\w$]+)\(([^()]*)\)/g)) {
            const key = imports.get(match[1])
            if (!key || !/^[\w$.,\s]*$/.test(match[2]) || match[2].includes('...')) continue
            const count = match[2].trim() ? match[2].replace(/,\s*$/, '').split(',').length : 0
            const counts = calls.get(key) || new Map()
            counts.set(count, location(row.line))
            calls.set(key, counts)
          }
        }
  }
  return { helpers, rates, providers, calls, stages, warnings }
}

const at = (item) => item.path + ':' + item.line
const display = (value) => Number(value.toPrecision(12))
function broken(provider, consumer, reverse) {
  for (const [key, fn] of provider.providers) {
    const counts = consumer.calls.get(key)
    if (!counts) continue
    for (const [count, call] of counts) {
      if (fn.count === count) continue
      const detail =
        fn.count === null ? 'may have been removed' : 'now declares ' + fn.count + ' arguments'
      return {
        spot: reverse ? call : fn,
        relation: 'uncertain',
        evidence:
          at(fn) +
          ' · ' +
          fn.name +
          ' ' +
          detail +
          '. ' +
          at(call) +
          ' calls it with ' +
          count +
          '. Check the caller and provider together.',
      }
    }
  }
}

// Findings are candidate shared contracts, not an assertion of business intent.
export function compareBehavior(a, b) {
  let duplicate
  for (const [key, left] of a.helpers) {
    const right = b.helpers.get(key)
    if (right && left.path !== right.path) {
      duplicate = {
        spot: left,
        relation: 'duplicate',
        evidence: `Matching helper ${left.name} at ${at(left)} and ${at(right)}. Choose one owner or verify both copies are necessary.`,
      }
      break
    }
  }
  for (const [name, left] of a.rates) {
    const right = b.rates.get(name)
    if (!right || display(left.factor) === display(right.factor)) continue
    return {
      spot: left,
      relation: 'contradiction',
      probe: true,
      evidence:
        'Possible shared rule ' +
        name +
        ' · Modeled input 100 gives ' +
        display(left.factor * 100) +
        ' at ' +
        at(left) +
        ' and ' +
        display(right.factor * 100) +
        ' at ' +
        at(right) +
        '. Confirm whether the same rate applies or separate the policies.' +
        (duplicate ? ' ' + duplicate.evidence : ''),
    }
  }
  if (duplicate) return duplicate
  const risk = broken(a, b, false) || broken(b, a, true)
  if (risk) return risk
  for (const [name, left] of a.stages)
    for (const [other, right] of b.stages) {
      if (
        name === other ||
        ![name, other].some((n) => ['payment', 'charge'].includes(n)) ||
        ![name, other].some((n) => ['checkout', 'discount', 'applydiscount'].includes(n))
      )
        continue
      return {
        spot: left,
        relation: 'uncertain',
        probe: true,
        evidence:
          'Possible double discount · ' +
          at(left) +
          ' and ' +
          at(right) +
          '. Modeled input 100 gives ' +
          display(left.factor * 100) +
          ' and ' +
          display(right.factor * 100) +
          ' separately, ' +
          display(left.factor * right.factor * 100) +
          ' if both run in sequence. Check the order flow before keeping both reductions.',
      }
    }
}
