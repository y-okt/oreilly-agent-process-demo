// PR の説明を、本文のファイルで置き換える。本文の中の手元の画像（![前](before.png) など）は gh の --attach で上げ、
// その URL に書き換わる。画像はリポジトリに入れない。
//   pnpm pr:describe <PR 番号> <本文のファイル>
// エージェントには gh pr edit を許していない（ラベルを付けられてしまうため）。このコマンドは本文と画像だけを変える。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { localImages } from './images.mjs';

const [number, file] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!/^\d+$/.test(number ?? '') || !file) fail('使い方: pnpm pr:describe <PR 番号> <本文のファイル>');
if (!existsSync(file)) fail(`本文のファイル ${file} がありません。`);

const body = readFileSync(file, 'utf8');
if (!/\bCloses #\d+/.test(body)) fail('本文に「Closes #<Issue 番号>」がありません。ゲートがカードを見つけられないので、足してください。');
const dir = dirname(resolve(file));
const images = localImages(body).map((p) => resolve(dir, p));
const missing = images.filter((p) => !existsSync(p));
if (missing.length > 0) fail(`本文から参照している画像がありません：${missing.join('、')}`);

const help = execFileSync('gh', ['pr', 'edit', '--help'], { encoding: 'utf8' });
if (images.length > 0 && !help.includes('--attach')) fail('この gh は画像を上げられません（--attach がない）。gh を新しい版にしてください。');

// gh は成功しても案内（hint）を出すので、PR の URL だけを見せる。失敗したときは gh の出力をそのまま出す。
try {
  const url = execFileSync('gh', ['pr', 'edit', number, '--body-file', file, ...images.flatMap((p) => ['--attach', p])], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  console.log(url.trim().split('\n')[0]);
} catch (e) {
  process.stderr.write(e.stdout ?? '');
  process.stderr.write(e.stderr ?? '');
  process.exit(1);
}
