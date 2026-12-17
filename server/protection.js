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
  const checks = rules
    .filter((x) => x.type === 'required_status_checks')
    .flatMap((r) => r.parameters?.required_status_checks || [])
  return {
    check: checks.some((c) => c.context === checkName && c.integration_id === Number(app)),
    pull: rules.some((r) => r.type === 'pull_request'),
    queue: rules.some((r) => r.type === 'merge_queue'),
  }
}
