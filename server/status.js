// Alternative reporting transport for a private lesson without an installed GitHub App.
// The context deliberately differs from the production required Check Run.
export function lessonTransport(call, branch) {
  const context = 'Relay practice / verification'
  return async (path, method = 'GET', data) => {
    if (path === '/check-runs' && method === 'POST') {
      if (!/^[0-9a-f]{40}$/.test(data.head_sha)) throw Error('Invalid head')
      await call('/statuses/' + data.head_sha, 'POST', {
        context,
        state: 'pending',
        description: 'Relay is checking this practice revision',
      })
      return { id: data.head_sha }
    }
    if (method === 'PATCH' && /^\/check-runs\/[0-9a-f]{40}$/.test(path)) {
      const text = data.output.title + ' - ' + data.output.summary
      return call('/statuses/' + path.split('/').pop(), 'POST', {
        context,
        state: data.conclusion,
        description: text.replace(/\s+/g, ' ').slice(0, 138),
      })
    }
    if (method !== 'GET' || !/^\/(pulls|issues)(\?|\/)/.test(path))
      throw Error('Unsupported lesson request')
    if (path.startsWith('/pulls?')) path += '&base=' + encodeURIComponent(branch)
    const value = await call(path)
    if (/^\/pulls\/\d+$/.test(path) && value.base.ref !== branch)
      throw Error('Incorrect practice branch')
    return value
  }
}
