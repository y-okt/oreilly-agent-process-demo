// カードを「入れる判断」へ進めてよいかの規則。入力はすべてデータで受け取り、PR のコードは実行しない。
// 返すのは、通さない理由の一覧。空なら通す。

export const PROTECTED = [
  'AGENTS.md',
  'CLAUDE.md',
  '.claude/',
  '.github/',
  'eslint.config.js',
  'tsconfig.json',
  'vite.config.ts',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.npmrc',
  'scripts/',
  'evals/',
];

const SECTIONS = ['期待', '手順', '実際', '証拠'];

/**
 * @param {{ issueNumber: number | null, issueLabels: string[], prLabels: string[], changedPaths: string[], verification: string | null }} card
 * @returns {string[]}
 */
export function checkCard({ issueNumber, issueLabels, prLabels, changedPaths, verification }) {
  if (issueNumber === null) {
    return ['PR の本文に、カードの Issue を指す「Closes #<番号>」がありません。本文に足してください。'];
  }
  const reasons = [];
  if (!issueLabels.includes('plan-approved')) {
    reasons.push(`Issue #${issueNumber} の計画は、まだ承認されていません（plan-approved のラベルがない）。人が plan.md を読んで承認するまで待ってください。`);
  }
  const file = `tasks/${issueNumber}/verification.md`;
  if (verification === null) {
    reasons.push(`${file} がありません。期待・手順・実際・証拠を書いてください。`);
  } else {
    const missing = SECTIONS.filter((s) => !new RegExp(`^##\\s*${s}\\s*$`, 'm').test(verification));
    if (missing.length > 0) reasons.push(`${file} に、次の節がありません：${missing.join('・')}。`);
    if (!/前[：:]\s*\d+回中\d+回/.test(verification) || !/後[：:]\s*\d+回中\d+回/.test(verification)) {
      reasons.push(`${file} の「実際」に、変える前と後の件数（前：N回中M回、後：N回中M回）がありません。同じ手順を前と後で何回か流して数えてください。`);
    }
  }
  const isProtected = (p) =>
    /^tsconfig\..*json$/.test(p) || /^vite\.config\.[cm]?[jt]s$/.test(p) || PROTECTED.some((q) => (q.endsWith('/') ? p.startsWith(q) : p === q));
  const touched = [...new Set(changedPaths.filter(isProtected))];
  if (touched.length > 0 && !prLabels.includes('owner-ok')) {
    reasons.push(`合否や指示を決めるファイルに触れています：${touched.join('、')}。持ち主（CODEOWNERS）が差分を読んで owner-ok のラベルを付けるまで通しません。`);
  }
  return reasons;
}
