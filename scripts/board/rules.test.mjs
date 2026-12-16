import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './rules.mjs';

const labeled = (label, labels) => ({ action: 'labeled', label: { name: label }, issue: { number: 2, labels: labels.map((name) => ({ name })) } });
const gate = (conclusion) => ({ workflow_run: { name: 'evidence-gate', conclusion } });

test('カードに plan-approved が付いたら In Progress', () => {
  assert.deepEqual(decide('issues', labeled('plan-approved', ['card', 'plan-approved'])), { issue: 2, to: 'In Progress', onlyFrom: ['Pending Triage', 'Backlog'] });
});

test('ほかのラベルや、card でない Issue では動かさない', () => {
  assert.equal(decide('issues', labeled('owner-ok', ['card', 'owner-ok'])), null);
  assert.equal(decide('issues', labeled('plan-approved', ['plan-approved'])), null);
});

test('PR が ready になったら、Closes のカードを In Review', () => {
  const payload = { action: 'ready_for_review', pull_request: { body: '## なぜ\n…\n\nCloses #2' } };
  assert.deepEqual(decide('pull_request_target', payload), { issue: 2, to: 'In Review', onlyFrom: ['Backlog', 'In Progress'] });
  assert.equal(decide('pull_request_target', { action: 'ready_for_review', pull_request: { body: '保守' } }), null);
});

test('ゲートが通ったら Pending Merge、落ちたら Pending Merge から In Review に戻す', () => {
  const pr = { draft: false, body: 'Closes #2' };
  assert.deepEqual(decide('workflow_run', gate('success'), pr), { issue: 2, to: 'Pending Merge', onlyFrom: ['In Progress', 'In Review'] });
  assert.deepEqual(decide('workflow_run', gate('failure'), pr), { issue: 2, to: 'In Review', onlyFrom: ['Pending Merge'] });
});

test('Draft の PR や、ゲートが見つけられない PR では動かさない', () => {
  assert.equal(decide('workflow_run', gate('success'), { draft: true, body: 'Closes #2' }), null);
  assert.equal(decide('workflow_run', gate('success'), { draft: false, body: '保守' }), null);
  assert.equal(decide('workflow_run', gate('success'), null), null);
});
