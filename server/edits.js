// Lines are in the original file's coordinate space. Insertions touch their
// anchor too. If a patch is truncated or malformed, keep the normal gate.
export function editSpan(file) {
  if (file.status !== 'modified' || file.previous_filename || !file.patch) return
  let left = Infinity,
    right = -1,
    pos,
    old = 0,
    next = 0,
    added = 0,
    removed = 0
  for (const line of file.patch.split('\n')) {
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (h) {
      if (old || next) return
      pos = Number(h[1])
      old = Number(h[2] ?? 1)
      next = Number(h[4] ?? 1)
      if (!Number.isSafeInteger(pos) || pos < 1 || !old) return
      continue
    }
    if (!line || line.startsWith('\\ No newline')) continue
    if (pos == null || !['+', '-', ' '].includes(line[0])) return
    if (line[0] !== ' ') {
      left = Math.min(left, pos - (line[0] === '+' ? 1 : 0))
      right = Math.max(right, pos)
      if (line[0] === '+') added++
      else removed++
    }
    if (line[0] !== '+') {
      old--
      pos++
    }
    if (line[0] !== '-') next--
    if (old < 0 || next < 0) return
  }
  if (old || next || right < 0 || added !== file.additions || removed !== file.deletions) return
  return { left, right }
}

export function separate(a, b, x, y) {
  if (
    !a.lease?.section ||
    !b.lease?.section ||
    a.lease.section.toLowerCase() === b.lease.section.toLowerCase()
  )
    return false
  if (
    a.lease.issue === b.lease.issue ||
    !a.mergeBase ||
    a.mergeBase !== b.mergeBase ||
    a.lease.paths?.[0] !== x.path ||
    b.lease.paths?.[0] !== y.path ||
    !a.pr.base?.sha ||
    a.pr.base.sha !== b.pr.base?.sha ||
    a.pr.base.ref !== b.pr.base.ref
  )
    return false
  if (x.path !== y.path || !x.span || !y.span) return false
  return x.span.right + 1 < y.span.left || y.span.right + 1 < x.span.left
}

// Only drop complete static declarations. Keep dynamic imports, executable
// suffixes and ambiguous fragments in the edit. Paths and spans are unchanged.
export function boilerplateLines(filename, lines, index) {
  const sign = lines[index][0]
  let text = lines[index].slice(1).trim()
  const python = /\.pyi?$/i.test(filename)
  if (!python && !/\.[cm]?[jt]sx?$/i.test(filename)) return 0
  if (!python && /^(["'])use [\w -]+\1\s*;?(?:\s*\/\/.*)?$/.test(text)) return 1
  if (python ? !/^(?:from\s+[\w.]+\s+)?import\s/.test(text) : !/^import\b/.test(text)) return 0
  let count = 1
  const close = python ? ')' : '}'
  if (text.includes(python ? '(' : '{')) {
    while (!text.includes(close)) {
      const next = lines[index + count]
      if (count >= 64 || text.length > 4096 || next?.[0] !== sign) return 0
      text += ' ' + next.slice(1).trim()
      count++
    }
  }
  const declaration = python
    ? /^(?:from\s+[\w.]+\s+)?import\s[\w.,*()\s]+(?:#.*)?$/
    : /^import(?:[\w$*{},\s]+\bfrom\s*|\s*)(?:"[^"]+"|'[^']+')\s*;?(?:\s*\/\/.*)?$/
  return declaration.test(text) ? count : 0
}

// Recognize a repeated numeric transformation across identifier changes.
// Preserve function names, operators, constants, and repeated operands.
// It is a review signal, not a proof that the programs are equivalent.
export function calculation(line) {
  if (line.length > 480 || !line.startsWith('+')) return
  const statement = line
    .slice(1)
    .trim()
    .replace(/^(?:export\s+)?function\s+[\w$]+\([^()]*\)\s*\{\s*(return\s+[^{}]+)\}$/, '$1')
    .replace(/^def\s+\w+\([^()]*\):\s*(return\s+.+)$/, '$1')
    .replace(
      /^(?:export\s+)?(?:const|let|var)\s+[\w$]+\s*=\s*(?:[\w$]+|\([^()]*\))\s*=>\s*([^{}]+)$/,
      'return $1',
    )
    .trimEnd()
  const update = /^[\w$]+\s*\*=\s*([\d.]+)\s*;?$/.exec(statement)
  const match = /^(?:return\s+|(?:(?:const|let|var)\s+)?[\w$]+\s*=\s*)([^;]+);?$/.exec(statement)
  if (update) return scale(update[1])
  const expr = (match?.[1] ?? statement).trim()
  if (/^(?:apply_?)?discount\(\s*[\w$]+\s*\);?$/i.test(expr)) return 'discount-call'
  if (!match) return
  const product = /^[a-z_$][\w$]*\s*\*\s*([\d.]+)$/i.exec(expr)
  if (product) return scale(product[1])
  const difference = /^([a-zA-Z_$][\w$]*)\s*-\s*\1\s*\*\s*([\d.]+)$/.exec(expr)
  if (difference) return scale(difference[2], true)
  if (!/^[\w$\s.():?+*/%-]+$/.test(expr) || /\/\/|\/\*|\*\//.test(expr)) return
  if (!/(?:[*/]\s*(?:\d|\.\d)|\d\s*\*)/.test(expr) || !/[a-zA-Z_$]/.test(expr)) return
  const names = new Map()
  return expr
    .replace(/[A-Za-z_$][\w$]*/g, (name, i) => {
      if (expr[i - 1] === '.' || /^\s*[.(]/.test(expr.slice(i + name.length))) return name
      if (!names.has(name)) names.set(name, '@' + names.size)
      return names.get(name)
    })
    .replace(/\s/g, '')
}

function scale(decimal, subtract = false) {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal)) return
  const value = Number(decimal)
  if (!Number.isFinite(value)) return
  const factor = subtract ? 1 - value : value
  return (factor > 0 && factor < 1 ? 'reduction:' : 'scale:') + factor.toPrecision(15)
}
