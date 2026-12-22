export const checkName = 'Relay / verification'
export function template(app) {
  return {
    name: 'Require Relay verification',
    target: 'branch',
    enforcement: 'disabled',
    bypass_actors: [],
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    rules: [
      {
        type: 'pull_request',
        parameters: {
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_approving_review_count: 0,
          required_review_thread_resolution: false,
        },
      },
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: [{ context: checkName, integration_id: Number(app) }],
        },
      },
    ],
  }
}
export function inspect(rules, app) {
  const matching = rules.filter(
    (rule) =>
      rule.type === 'required_status_checks' &&
      rule.parameters?.required_status_checks?.some(
        (check) => check.context === checkName && check.integration_id === Number(app),
      ),
  )
  return {
    check: matching.length > 0,
    strict: matching.some((r) => r.parameters.strict_required_status_checks_policy === true),
    pull: rules.some((r) => r.type === 'pull_request'),
    queue: rules.some((r) => r.type === 'merge_queue'),
  }
}

export async function inspectBranch(call, branch, app) {
  const ref = encodeURIComponent(branch)
  let rules
  try {
    rules = await call('/rules/branches/' + ref + '?per_page=100')
  } catch (error) {
    if (![403, 404].includes(error.http) || error.after > 0) throw error
    // A private repo can be readable even when rulesets are unavailable on its plan.
    const info = await call('/branches/' + ref)
    if (info.name !== branch || typeof info.protected !== 'boolean') throw error
    return { protected: info.protected, rulesAvailable: false }
  }
  return { ...inspect(rules, app), rulesAvailable: true, complete: rules.length < 100 }
}
