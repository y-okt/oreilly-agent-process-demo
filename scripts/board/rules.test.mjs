import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './rules.mjs';

const labeled = (label, labels) => ({ action: 'labeled', label: { name: label }, issue: { number: 2, labels: labels.map((name) => ({ name })) } });
const gate = { workflow_run: { name: 'evidence-gate' } };
const pr = (draft, result, body = 'Closes #2', open = true) => ({ open, draft, body, gate: result });

test('カードに plan-approved が付いたら In Progress', () => {
  assert.deepEqual(decide('issues', labeled('plan-approved', ['card', 'plan-approved'])), { issue: 2, to: 'In Progress', onlyFrom: ['Pending Triage', 'Backlog'] });
});

test('ほかのラベルや、card でない Issue では動かさない', () => {
  assert.equal(decide('issues', labeled('owner-ok', ['card', 'owner-ok'])), null);
  assert.equal(decide('issues', labeled('plan-approved', ['plan-approved'])), null);
});

test('レビューに出ていてゲートが落ちていれば In Review、通っていれば Pending Merge', () => {
  assert.deepEqual(decide('workflow_run', gate, pr(false, 'failure')), { issue: 2, to: 'In Review', onlyFrom: ['Backlog', 'In Progress', 'Pending Merge'] });
  assert.deepEqual(decide('workflow_run', gate, pr(false, 'success')), { issue: 2, to: 'Pending Merge', onlyFrom: ['In Progress', 'In Review'] });
});

test('Draft、閉じた PR、カードの無い PR、ゲートがまだ終わっていない PR では動かさない', () => {
  assert.equal(decide('workflow_run', gate, pr(false, 'success', 'Closes #2', false)), null);
  assert.equal(decide('workflow_run', gate, pr(true, 'success')), null);
  assert.equal(decide('workflow_run', gate, pr(false, 'success', '保守')), null);
  assert.equal(decide('workflow_run', gate, pr(false, null)), null);
  assert.equal(decide('workflow_run', gate, null), null);
});

test('ほかの workflow の終わりでは動かさない', () => {
  assert.equal(decide('workflow_run', { workflow_run: { name: 'lint-test' } }, pr(false, 'success')), null);
});
