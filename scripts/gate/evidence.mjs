// カードを「入れる判断」へ進めてよいかを確かめる。名前を変えたファイルは、元の名前でも数える。通さないときは、理由と次にすることを出して終了コード 1。
//   node scripts/gate/evidence.mjs --pr <PR 番号>      CI から。PR の中身は GitHub から読むだけで、実行しない
//   node scripts/gate/evidence.mjs --local <Issue 番号> 手元から。今の作業コピーを main と比べる
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { checkCard } from './rules.mjs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const lines = (text) => text.split('\n').filter(Boolean);
const issueIn = (body) => {
  const m = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/i.exec(body ?? '');
  return m ? Number(m[1]) : null;
};

function fromPullRequest(number) {
  const repo = process.env.GITHUB_REPOSITORY ?? gh('repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner').trim();
  const pr = JSON.parse(gh('api', `repos/${repo}/pulls/${number}`));
  const issueNumber = issueIn(pr.body);
  const issueLabels = issueNumber === null ? [] : lines(gh('api', `repos/${repo}/issues/${issueNumber}`, '--jq', '.labels[].name'));
  let verification = null;
  if (issueNumber !== null) {
    try {
      verification = gh('api', '-H', 'Accept: application/vnd.github.raw', `repos/${repo}/contents/tasks/${issueNumber}/verification.md?ref=${pr.head.sha}`);
    } catch {
      verification = null;
    }
  }
  return {
    issueNumber,
    issueLabels,
    prLabels: pr.labels.map((l) => l.name),
    changedPaths: lines(gh('api', '--paginate', `repos/${repo}/pulls/${number}/files`, '--jq', '.[] | .filename, (.previous_filename // empty)')),
    verification,
  };
}

function fromWorkingCopy(issueNumber) {
  const file = `tasks/${issueNumber}/verification.md`;
  let prLabels;
  try {
    prLabels = lines(gh('pr', 'view', '--json', 'labels', '--jq', '.labels[].name'));
  } catch {
    prLabels = [];
  }
  return {
    issueNumber,
    issueLabels: lines(gh('issue', 'view', String(issueNumber), '--json', 'labels', '--jq', '.labels[].name')),
    prLabels,
    changedPaths: [...new Set([...lines(git('diff', '--name-only', '--no-renames', 'origin/main')), ...lines(git('ls-files', '--others', '--exclude-standard'))])],
    verification: existsSync(file) ? readFileSync(file, 'utf8') : null,
  };
}

const [mode, value] = process.argv.slice(2);
const number = Number(value);
if (!['--pr', '--local'].includes(mode) || !Number.isInteger(number)) {
  console.error('使い方: node scripts/gate/evidence.mjs --pr <PR 番号> | --local <Issue 番号>');
  process.exit(2);
}
const reasons = checkCard(mode === '--pr' ? fromPullRequest(number) : fromWorkingCopy(number));
if (reasons.length === 0) {
  console.log('通します。人が証拠と差分を読んで、入れるかを決めます。');
} else {
  console.log(`通しません（${reasons.length}件）。`);
  for (const r of reasons) console.log(`- ${r}`);
  process.exit(1);
}
