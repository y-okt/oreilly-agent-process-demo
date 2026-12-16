// どのイベントで、カード（Issue）をボードのどの列へ動かすか。入力はイベントの中身だけで、GitHub には問い合わせない。
// 返す onlyFrom は「今この列にあるときだけ動かす」。リポジトリを用意している途中や、順番が前後したイベントで、カードを戻さないため。

export const issueIn = (body) => {
  const m = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/i.exec(body ?? '');
  return m ? Number(m[1]) : null;
};

/**
 * @param {string} event GITHUB_EVENT_NAME
 * @param {any} payload イベントの中身
 * @param {{ draft: boolean, body: string } | null} pr workflow_run のときだけ、ゲートが見た PR
 * @returns {{ issue: number, to: string, onlyFrom: string[] } | null}
 */
export function decide(event, payload, pr = null) {
  if (event === 'issues' && payload.action === 'labeled') {
    const labels = (payload.issue?.labels ?? []).map((l) => l.name);
    if (payload.label?.name !== 'plan-approved' || !labels.includes('card')) return null;
    return { issue: payload.issue.number, to: 'In Progress', onlyFrom: ['Pending Triage', 'Backlog'] };
  }
  if (event === 'pull_request_target' && payload.action === 'ready_for_review') {
    const issue = issueIn(payload.pull_request?.body);
    return issue === null ? null : { issue, to: 'In Review', onlyFrom: ['Backlog', 'In Progress'] };
  }
  if (event === 'workflow_run' && payload.workflow_run?.name === 'evidence-gate') {
    if (pr === null || pr.draft) return null;
    const issue = issueIn(pr.body);
    if (issue === null) return null;
    if (payload.workflow_run.conclusion === 'success') return { issue, to: 'Pending Merge', onlyFrom: ['In Progress', 'In Review'] };
    if (payload.workflow_run.conclusion === 'failure') return { issue, to: 'In Review', onlyFrom: ['Pending Merge'] };
  }
  return null;
}
