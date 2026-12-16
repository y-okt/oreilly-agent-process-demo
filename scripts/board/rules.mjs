// どのイベントで、カード（Issue）をボードのどの列へ動かすか。入力はイベントと PR の今の状態だけで、GitHub には問い合わせない。
// 返す onlyFrom は「今この列にあるときだけ動かす」。リポジトリを用意している途中や、順番が前後したイベントで、カードを戻さないため。

export const issueIn = (body) => {
  const m = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/i.exec(body ?? '');
  return m ? Number(m[1]) : null;
};

/**
 * @param {string} event GITHUB_EVENT_NAME
 * @param {any} payload イベントの中身
 * @param {{ open: boolean, draft: boolean, body: string, gate: 'success' | 'failure' | null } | null} pr
 *   workflow_run のときだけ。ゲートが見た PR の今の状態。gate は、その PR の先頭のコミットで最後に終わったゲートの結果
 * @returns {{ issue: number, to: string, onlyFrom: string[] } | null}
 */
export function decide(event, payload, pr = null) {
  if (event === 'issues' && payload.action === 'labeled') {
    const labels = (payload.issue?.labels ?? []).map((l) => l.name);
    if (payload.label?.name !== 'plan-approved' || !labels.includes('card')) return null;
    return { issue: payload.issue.number, to: 'In Progress', onlyFrom: ['Pending Triage', 'Backlog'] };
  }
  // ゲートは、PR の push・説明の編集・ラベル・ready のたびに動く。終わったら、PR の今の状態で列を決める。
  // Draft はまだ作業中、閉じた PR はもう終わっているので動かさない。レビューに出ていて、ゲートが通っていれば Pending Merge、落ちていれば In Review。
  if (event === 'workflow_run' && payload.workflow_run?.name === 'evidence-gate') {
    if (pr === null || !pr.open || pr.draft) return null;
    const issue = issueIn(pr.body);
    if (issue === null) return null;
    if (pr.gate === 'success') return { issue, to: 'Pending Merge', onlyFrom: ['In Progress', 'In Review'] };
    if (pr.gate === 'failure') return { issue, to: 'In Review', onlyFrom: ['Backlog', 'In Progress', 'Pending Merge'] };
  }
  return null;
}
