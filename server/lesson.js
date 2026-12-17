// This optional classroom verifier is restricted to static Git command lessons.
// Never interpret repository code or execute any command from a PR.
const commands = new Map([
  ['git branch --show-current', 'current branch name'],
  ['git symbolic-ref --short HEAD', 'current branch name'],
  ['git rev-parse --abbrev-ref HEAD', 'current branch name'],
  ['git status --short', 'compact working tree status'],
  ['git status -s', 'compact working tree status'],
  ['git status', 'full working tree status'],
  ['git log --oneline', 'compact commit history'],
  ['git diff --stat', 'change statistics'],
])
function extract(p) {
  const results = []
  for (const f of p.files) {
    const added = f.patch
      .split('\n')
      .filter((s) => s.startsWith('+'))
      .map((s) => s.slice(1))
      .join('\n')
    const cmd = [...commands.keys()].find(
      (c) => added.includes(c) && !added.includes(c + ' --') && !added.includes(c + ' -s'),
    )
    if (cmd) results.push({ path: f.filename, added, cmd, behavior: commands.get(cmd) })
  }
  return results
}
export function lessonReview({ issue, target, peers }) {
  const found = extract(target)
  const comparable = found.length === 1 && target.files.length === 1
  const change = found[0]
  const requirements = issue.body || ''
  const names = requirements.match(/\b(?:function\s+named|named|function)\s+([A-Za-z_]\w*)\b/i)
  const file = change?.path
  const allowed =
    comparable &&
    file.startsWith('relay-lab/') &&
    requirements.includes(file) &&
    requirements.includes(change.cmd)
  const expected = change?.cmd.replace(/[*.+?^$(){}|[\]\\]/g, '\\$&')
  const valid =
    allowed &&
    ((file.endsWith('.mjs') &&
      names &&
      new RegExp(
        '^\\s*export\\s+function\\s+' +
          names[1] +
          '\\s*\\(\\s*\\)\\s*\\{\\s*return\\s+([\\x27"\\x60])' +
          expected +
          '\\1\\s*;?\\s*\\}\\s*;?\\s*$',
      ).test(change.added)) ||
      (file.endsWith('.md') &&
        change.added.split('\n').length === 1 &&
        /^Quick tip: [\w .\x60-]+$/.test(change.added) &&
        !change.added.replace(change.cmd, '').includes('git ') &&
        !target.files[0].patch.split('\n').some((l) => l.startsWith('-#'))))
  return {
    spec: valid ? 'pass' : 'uncertain',
    reason: valid
      ? `${file} teaches “${change.cmd}”, matching the requested ${change.behavior}.`
      : 'The lesson verifier could not establish that the command, file and requested output all match.',
    peers: peers.map((peer) => {
      const other = extract(peer)
      const hit = other.find((x) => x.behavior === change?.behavior)
      return {
        number: peer.number,
        relation: hit ? 'duplicate' : other.length ? 'independent' : 'uncertain',
        evidence: hit
          ? `${change.cmd} and ${hit.cmd} both give the ${hit.behavior} on an ordinary checked-out branch. Compare ${file} and ${hit.path}.`
          : other.length
            ? 'Different Git behavior.'
            : 'No recognizable Git behavior to compare.',
      }
    }),
  }
}
