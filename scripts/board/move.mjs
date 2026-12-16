// カード（Issue）を、ボード（GitHub Projects の「カード（owner/repo）」）の列へ動かす。
//   node scripts/board/move.mjs                     board の workflow から。イベント（GITHUB_EVENT_NAME と GITHUB_EVENT_PATH）で決める
//   node scripts/board/move.mjs <Issue 番号> <列>    手元から。指定した列へ動かす（ボードに無ければ足す）
// ボードへの書き込みは PROJECT_TOKEN（Projects の権限だけを持つトークン）で行う。無ければ何もしない。
// リポジトリを読むのは GH_TOKEN。PR のコードは実行しない。
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { decide } from './rules.mjs';

const projectToken = process.env.PROJECT_TOKEN;
const gh = (args, { token, input } = {}) =>
  execFileSync('gh', args, { encoding: 'utf8', input, env: token ? { ...process.env, GH_TOKEN: token } : process.env });
const graphql = (query, variables) => JSON.parse(gh(['api', 'graphql', '--input', '-'], { token: projectToken, input: JSON.stringify({ query, variables }) })).data;
const repo = process.env.GITHUB_REPOSITORY ?? gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
const [owner, name] = repo.split('/');

let prNumber = null;
function fromEvent() {
  const event = process.env.GITHUB_EVENT_NAME;
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  let pr = null;
  if (event === 'workflow_run') {
    // ゲートが見た PR。同じリポジトリのブランチなら pull_requests に入っている。無ければコミットから探す。
    const run = payload.workflow_run;
    const number = run.pull_requests?.[0]?.number ?? JSON.parse(gh(['api', `repos/${repo}/commits/${run.head_sha}/pulls`]))[0]?.number;
    if (number) {
      prNumber = number;
      const p = JSON.parse(gh(['api', `repos/${repo}/pulls/${number}`]));
      // イベントの結果ではなく、PR の先頭のコミットで最後に始まったゲートの結果を見る。イベントの届く順番が前後しても、最後は今の状態になる。
      const runs = JSON.parse(gh(['api', `repos/${repo}/commits/${p.head.sha}/check-runs?check_name=evidence-gate&filter=all`])).check_runs;
      const latest = runs.sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
      const gate = latest?.status === 'completed' && ['success', 'failure'].includes(latest.conclusion) ? latest.conclusion : null;
      pr = { open: p.state === 'open', draft: p.draft, body: p.body, gate };
    }
  }
  return decide(event, payload, pr);
}

const cli = process.argv.slice(2);
const move = cli.length === 2 ? { issue: Number(cli[0]), to: cli[1], onlyFrom: null } : fromEvent();
if (move === null) {
  console.log('このイベントでは、カードを動かしません。');
  process.exit(0);
}
if (!projectToken) {
  console.log(`::notice::PROJECT_TOKEN が無いので、#${move.issue} を「${move.to}」へは動かしません。`);
  process.exit(0);
}

const columns = `field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }`;
const data = graphql(
  `query($owner: String!, $name: String!, $issue: Int!) {
    repository(owner: $owner, name: $name) { issue(number: $issue) { id projectItems(first: 20) { nodes {
      id project { id } fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } }
    repositoryOwner(login: $owner) {
      ... on User { projectsV2(first: 100) { nodes { id title ${columns} } } }
      ... on Organization { projectsV2(first: 100) { nodes { id title ${columns} } } }
    }
  }`,
  { owner, name, issue: move.issue },
);
const title = `カード（${repo}）`;
const project = data.repositoryOwner.projectsV2.nodes.find((p) => p.title === title);
const issue = data.repository.issue;
if (!project || !issue) {
  console.log(`::notice::ボード「${title}」か Issue #${move.issue} が見つからないので、動かしません。`);
  process.exit(0);
}
const option = project.field?.options.find((o) => o.name === move.to);
if (!option) throw new Error(`ボードの Status に「${move.to}」の列がありません。`);

let item = issue.projectItems.nodes.find((i) => i.project.id === project.id);
const from = item?.fieldValueByName?.name ?? null;
if (move.onlyFrom && !(item && move.onlyFrom.includes(from))) {
  console.log(`#${move.issue} は「${from ?? 'ボードの外'}」にあるので、「${move.to}」へは動かしません。`);
  process.exit(0);
}
if (!item) {
  const added = graphql(`mutation($project: ID!, $content: ID!) { addProjectV2ItemById(input: {projectId: $project, contentId: $content}) { item { id } } }`, { project: project.id, content: issue.id });
  item = added.addProjectV2ItemById.item;
}
const setColumn = (to) =>
  graphql(
    `mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
      updateProjectV2ItemFieldValue(input: {projectId: $project, itemId: $item, fieldId: $field, value: {singleSelectOptionId: $option}}) { clientMutationId } }`,
    { project: project.id, item: item.id, field: project.field.id, option: project.field.options.find((o) => o.name === to).id },
  );
setColumn(move.to);
console.log(`#${move.issue}：${from ?? 'ボードの外'} → ${move.to}`);

// 列を読んでから書くまでの間に PR が merge されると、ボードの自動の動きが Closed にした後へ、古い列を書いてしまう。
// 書いた後に PR をもう一度見て、merge されていれば Closed に直す。これより後の merge なら、ボードの自動の動きが Closed にする。
if (prNumber && JSON.parse(gh(['api', `repos/${repo}/pulls/${prNumber}`])).merged) {
  setColumn('Closed');
  console.log(`PR #${prNumber} は merge 済みなので、#${move.issue} を Closed に直しました。`);
}
