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

// Recognize a repeated numeric transformation across identifier changes.
// Preserve function names, operators, constants, and repeated operands.
// It is a review signal, not a proof that the programs are equivalent.
export function calculation(line) {
  if (line.length > 480) return
  const match = /^\+\s*(?:return\s+|(?:const|let|var)\s+\w+\s*=\s*)([^;]+);?\s*$/.exec(line)
  if (!match) return
  const expr = match[1].trim()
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
