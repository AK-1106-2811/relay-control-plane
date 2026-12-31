#!/usr/bin/env node
// RELAY adaptation of Gitta's changed-definition / reference summaries and
// test notes. Babel parses committed blobs. Project configuration never loads.
import { parse } from '@babel/parser'
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compare } from './compare.js'

const js = /\.[cm]?[jt]sx?$/i
const tests = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\./i
const extensions = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.cjs', '.cts']
function names(node, depth = 0) {
  if (!node || depth > 6) return []
  if (node.type === 'Identifier') return [node.name]
  if (node.type === 'MemberExpression' && !node.computed)
    return [...names(node.object, depth + 1), node.property.name]
  if (node.type === 'CallExpression') return names(node.callee, depth + 1)
  return []
}

function testCase(node, head, prop) {
  if (
    !['test', 'it', 'describe', 'suite', 'xit', 'xdescribe', 'xtest', 'fit', 'fdescribe'].includes(head)
  )
    return
  const [title, options] = node.arguments
  const name = title?.type === 'StringLiteral' ? title.value : '<dynamic>'
  let flag = ['skip', 'only', 'todo'].includes(prop)
    ? prop
    : head.startsWith('x')
      ? 'skip'
      : head.startsWith('f')
        ? 'only'
        : null
  for (const field of options?.properties || []) {
    const key = field.key?.name ?? field.key?.value
    if (
      ['skip', 'todo', 'only'].includes(key) &&
      (field.value?.value === true || typeof field.value?.value === 'string')
    )
      flag = key
  }
  return { name, flag }
}

// Multiset comparison preserves duplicate names and ignores line movement.
function unmatched(items, baseline) {
  const counts = new Map()
  for (const item of baseline) counts.set(item.key, (counts.get(item.key) || 0) + 1)
  return items.filter((item) => {
    const count = counts.get(item.key) || 0
    if (!count) return true
    counts.set(item.key, count - 1)
    return false
  })
}

export function summarize(path, source) {
  const tree = parse(source, {
    sourceType: 'unambiguous',
    plugins: [
      ...(/\.([cm]?ts|tsx)$/i.test(path) ? ['typescript'] : []),
      ...(/x$|\.js$/i.test(path) ? ['jsx'] : []),
    ],
  })
  const exports = new Map(),
    imports = new Map(),
    calls = [],
    skips = [],
    assertions = [],
    timing = []
  const locals = new Map()
  for (const node of tree.program.body) {
    const decl = node.declaration || node
    for (const item of decl.declarations || [decl]) {
      if (item.id?.name) locals.set(item.id.name, source.slice(item.start, item.end))
    }
  }
  const definition = (node) => locals.get(node.name) ?? source.slice(node.start, node.end)
  for (const node of tree.program.body) {
    // Direct CommonJS exports and literal requires. Never resolve or load a module.
    const expr = node.expression
    if (expr?.type === 'AssignmentExpression' && expr.operator === '=') {
      const target = names(expr.left).join('.')
      if (target === 'module.exports') {
        exports.set('default', definition(expr.right))
        if (expr.right.type === 'ObjectExpression')
          for (const field of expr.right.properties) {
            if (!field.computed && field.key?.name)
              exports.set(field.key.name, definition(field.value || field))
          }
      } else if (/^(?:module\.)?exports\.\w+$/.test(target))
        exports.set(target.split('.').at(-1), definition(expr.right))
    }
    for (const decl of node.declarations || []) {
      const call = decl.init
      if (
        call?.type !== 'CallExpression' ||
        call.callee.name !== 'require' ||
        call.arguments.length !== 1
      )
        continue
      const src = call.arguments[0].value
      if (typeof src !== 'string' || !src.startsWith('.')) continue
      const from = posix.join(posix.dirname(path), src)
      if (decl.id.name) imports.set(decl.id.name, { from, name: '*' })
      for (const item of decl.id.properties || []) {
        if (!item.computed && item.key?.name && item.value?.name)
          imports.set(item.value.name, { from, name: item.key.name })
      }
    }
    if (
      node.type === 'ImportDeclaration' &&
      node.source.value.startsWith('.') &&
      node.importKind !== 'type'
    ) {
      for (const s of node.specifiers) {
        if (s.importKind === 'type') continue
        imports.set(s.local.name, {
          from: posix.join(posix.dirname(path), node.source.value),
          name: s.imported?.name ?? (s.type === 'ImportNamespaceSpecifier' ? '*' : 'default'),
        })
      }
    }
    const d = node.declaration
    if (node.type === 'ExportDefaultDeclaration') exports.set('default', definition(d))
    if (node.type === 'ExportNamedDeclaration' && !node.source) {
      for (const item of node.specifiers)
        if (item.exported?.name) exports.set(item.exported.name, definition(item.local))
    }
    if (node.type === 'ExportNamedDeclaration' && d) {
      for (const item of d.declarations || [d])
        if (item.id?.name) exports.set(item.id.name, source.slice(item.start, item.end))
    }
  }
  const stack = [[tree.program, '']]
  while (stack.length) {
    let [n, scope] = stack.pop()
    if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') {
      const parts = names(n.callee)
      const [head, prop] = parts
      const link = imports.get(head)
      if (link && (parts.length === 1 || (link.name === '*' && parts.length === 2)))
        calls.push({
          from: link.from,
          name: link.name === '*' ? (prop ?? 'default') : link.name,
          path,
          line: n.loc.start.line,
        })
      if (tests.test(path)) {
        if (['Date.now', 'Math.random', 'setTimeout'].includes(parts.join('.')))
          timing.push(n.loc.start.line)
        const test = testCase(n, head, prop)
        if (test) {
          scope += '/' + JSON.stringify(test.name)
          if (test.flag) skips.push({ key: scope + ':' + test.flag, line: n.loc.start.line })
        }
        if (
          head === 'assert' ||
          (head === 'expect' && parts.length > 1 && n.callee.object?.type !== 'Identifier')
        ) {
          const method = parts.at(-1)
          const subject = head === 'expect' ? n.callee.object?.arguments?.[0] : n.arguments[0]
          const equality = /^(toBe|toEqual|toStrictEqual|strictEqual|deepStrictEqual|equal)$/.test(
            method,
          )
          const predicate =
            subject?.type === 'BinaryExpression' &&
            ['<', '>', '<=', '>=', '!=', '!=='].includes(subject.operator)
          assertions.push({
            key: JSON.stringify([scope, equality, predicate]),
            scope,
            equality,
            predicate,
            line: n.loc.start.line,
          })
        }
      }
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) {
        for (const child of v) if (child?.type) stack.push([child, scope])
      } else if (v?.type && typeof v.type === 'string') stack.push([v, scope])
    }
  }
  return { exports, calls, skips, assertions, timing }
}

export function changes(path, before, after) {
  const old = summarize(path, before),
    next = summarize(path, after)
  const notes = []
  if (next.timing.length > old.timing.length)
    notes.push({
      path,
      kind: 'More clock, timer or random calls. Check repeatability.',
      line: next.timing[0],
    })
  const skipped = unmatched(next.skips, old.skips).at(-1)
  if (skipped) notes.push({ path, kind: 'New skipped, pending or exclusive test', line: skipped.line })
  const lost = unmatched(old.assertions, next.assertions)
  const added = unmatched(next.assertions, old.assertions)
  const wasExact = new Set(lost.filter((a) => a.equality && !a.predicate).map((a) => a.scope))
  const changed = added.find((a) => wasExact.has(a.scope) && (!a.equality || a.predicate))
  if (changed) notes.push({ path, kind: 'Review replacement of an equality check.', line: changed.line })
  const byTest = (items) => items.map((a) => ({ key: a.scope }))
  if (unmatched(byTest(old.assertions), byTest(next.assertions)).length)
    notes.push({ path, kind: 'Fewer assertions in a test or removed test' })
  const edits = []
  for (const [name, body] of old.exports)
    if (next.exports.get(name) !== body)
      edits.push({ path, name, op: next.exports.has(name) ? 'change' : 'remove' })
  return { notes, edits, calls: next.calls }
}

function scan(cwd, base, head) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))),
    })
  const files = git(
    'diff',
    '--no-ext-diff',
    '--no-renames',
    '--raw',
    '--no-abbrev',
    '-z',
    base,
    head,
    '--',
  ).split('\0')
  const edits = new Map(),
    calls = [],
    notes = [],
    skipped = []
  let count = 0,
    bytes = 0
  const read = (sha) => {
    if (/^0+$/.test(sha)) return ''
    const value = git('cat-file', 'blob', sha)
    bytes += Buffer.byteLength(value)
    if (value.length > 300000) throw Error('large blob')
    return value
  }
  for (let i = 0; i < files.length - 1; i += 2) {
    const path = files[i + 1]
    if (!js.test(path)) continue
    if (++count > 80 || bytes > 5000000) {
      skipped.push('Scan limit reached. Remaining files omitted.')
      break
    }
    const [, , old, next] = files[i].split(' ')
    try {
      const result = changes(path, read(old), read(next))
      for (const e of result.edits) edits.set(e.path + '\0' + e.name, e)
      for (const call of result.calls) calls.push(call)
      notes.push(...result.notes)
    } catch {
      skipped.push(path)
    }
  }
  return { edits, calls, notes, skipped, count }
}
function dependencies(provider, consumer, ref) {
  const found = []
  for (const call of consumer.calls) {
    for (const ext of extensions) {
      const key = call.from + ext
      const e =
        provider.edits.get(key + '\0' + call.name) ||
        provider.edits.get(call.from + '/index' + ext + '\0' + call.name) ||
        (ext === '' &&
          /\.([cm]?)js$/.test(call.from) &&
          provider.edits.get(call.from.replace(/\.([cm]?)js$/, '.$1ts') + '\0' + call.name))
      if (e) {
        found.push({ provider: ref, ...e, caller: call.path, line: call.line })
        break
      }
    }
  }
  return found
}
export function inspect(cwd, argv) {
  const report = compare(cwd, argv)
  const scans = new Map()
  for (const entry of report.cases.slice(1)) {
    const result = scan(cwd, report.cases[0].sha, entry.sha)
    scans.set(entry.ref, result)
    entry.notes = result.notes
    entry.skipped = result.skipped
  }
  for (const pair of report.pairs) {
    const [a, b] = pair.refs
    const left = scans.get(a),
      right = scans.get(b)
    const risks = [...dependencies(left, right, a), ...dependencies(right, left, b)]
    pair.dependencies = risks.slice(0, 50)
    pair.omitted = risks.length - pair.dependencies.length
  }
  return report
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync.native(process.argv[1])).href) {
  try {
    const report = inspect(process.cwd(), process.argv.slice(2))
    console.log(JSON.stringify(report, null, 2))
    if (['investigate', 'base failed'].includes(report.outcome)) process.exitCode = 1
  } catch (e) {
    console.error(e.message)
    process.exitCode = 2
  }
}
