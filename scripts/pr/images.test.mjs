import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localImages } from './images.mjs';

test('手元の画像だけを、出てくる順に1回ずつ取り出す', () => {
  const body = '| 前 | 後 |\n|---|---|\n| ![前](before.png) | ![後](./after.png "後") |\n\n![前](before.png)';
  assert.deepEqual(localImages(body), ['before.png', './after.png']);
});

test('URL と絶対パスは取り出さない', () => {
  const body = '![a](https://github.com/user-attachments/assets/x) ![b](/tmp/b.png) ![c](data:image/png;base64,AA)';
  assert.deepEqual(localImages(body), []);
});
