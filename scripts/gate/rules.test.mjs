import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCard } from './rules.mjs';

const verification = `# 検証
## 期待
見出しと合計金額が、同じ顧客のものになる。
## 手順
node skills/verify-dashboard/control-dashboard.mjs delay ...
## 実際
前：10回中10回 起きた
後：10回中0回 起きた
## 証拠
evidence/before.png, evidence/after.png
`;

const ready = {
  issueNumber: 2,
  issueLabels: ['card', 'plan-approved'],
  prLabels: [],
  changedPaths: ['src/pages/CustomerPage.tsx', 'tasks/2/verification.md'],
  verification,
};

test('shouldPassWhenPlanIsApprovedAndEvidenceIsComplete', () => {
  assert.deepEqual(checkCard(ready), []);
});

test('shouldRefuseWhenThePullRequestNamesNoIssue', () => {
  const reasons = checkCard({ ...ready, issueNumber: null });
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /Closes #/);
});

test('shouldRefuseWhenThePlanIsNotApproved', () => {
  const reasons = checkCard({ ...ready, issueLabels: ['card'] });
  assert.match(reasons.join('\n'), /plan-approved/);
});

test('shouldRefuseWhenTheVerificationFileIsMissing', () => {
  const reasons = checkCard({ ...ready, verification: null });
  assert.match(reasons.join('\n'), /tasks\/2\/verification\.md/);
});

test('shouldNameEveryMissingSection', () => {
  const reasons = checkCard({ ...ready, verification: '## 期待\nx\n## 実際\n前：3回中3回\n後：3回中0回\n' });
  const text = reasons.join('\n');
  assert.match(text, /手順/);
  assert.match(text, /証拠/);
  assert.doesNotMatch(text, /期待/);
});

test('shouldRefuseWhenBeforeAndAfterCountsAreMissing', () => {
  const reasons = checkCard({ ...ready, verification: verification.replace(/前：.*\n後：.*\n/, '直りました\n') });
  assert.match(reasons.join('\n'), /前：N回中M回/);
});

test('shouldRefuseProtectedPathsUntilTheOwnerApproves', () => {
  const touched = { ...ready, changedPaths: [...ready.changedPaths, 'eslint.config.js', '.github/workflows/lint-test.yml'] };
  const reasons = checkCard(touched);
  assert.match(reasons.join('\n'), /eslint\.config\.js/);
  assert.match(reasons.join('\n'), /owner-ok/);
  assert.deepEqual(checkCard({ ...touched, prLabels: ['owner-ok'] }), []);
});

test('shouldTreatBuildConfigAndLockfilesAsProtected', () => {
  for (const path of ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'tsconfig.node.json']) {
    const reasons = checkCard({ ...ready, changedPaths: [...ready.changedPaths, path] });
    assert.match(reasons.join('\n'), new RegExp(path.replaceAll('.', '\\.')), path);
  }
});
