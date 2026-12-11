#!/usr/bin/env node
// 確かめるためのヘッドレスのブラウザを、エージェントの箱（サンドボックス）の外で起動する。
//   node scripts/verify/browser.mjs
// macOS の箱の中では Chromium が起動しない（OS のサービスへの登録が拒まれる）。そこで、このコマンドだけを
// .claude/settings.json の excludedCommands で箱の外に出し、ブラウザ自身は別の狭い箱に入れる。
// ブラウザが書けるのは自分の一時フォルダだけ、読めないのはホームの下（ブラウザ本体を除く）、つなげるのはアプリのポートだけ。
// エージェントは箱の中から、
// DASHBOARD_CDP_PORT のポートでこのブラウザを操作する。
// 箱の外で動くので、Node の組み込みのモジュールしか読み込まない（node_modules はエージェントが書ける）。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';

const port = (v, fallback) => { const n = Number(v ?? fallback); return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null; };
const PORT = port(process.env.DASHBOARD_CDP_PORT, 9333);
const APP_PORT = port(process.env.DASHBOARD_PORT, 4317);
// 環境変数ではなく、OS の利用者の情報からホームを決める
const HOME = userInfo().homedir;
const CACHE = join(HOME, 'Library', 'Caches', 'ms-playwright');
// 箱の設定に埋め込むパスは、引用符や括弧を含まないものだけにする
const safePath = (p) => /^[\w/.-]+$/.test(p);
const VERSION_URL = `http://127.0.0.1:${PORT}/json/version`;

const out = (o, code = 0) => { console.log(JSON.stringify(o, null, 2)); process.exit(code); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const answering = () => fetch(VERSION_URL).then((r) => r.ok, () => false);
// このブラウザがこの作業コピーのために起動されたかの目印。確かめる CLI も同じ目印を見て、ほかのブラウザにはつながない。
const MARK = `--verify-dashboard-root=${realpathSync(process.cwd())}`;
// 起動時の引数を CDP で読む（--enable-automation で起動したブラウザだけが返す）
async function ownedByThisCopy() {
  const ws = await fetch(VERSION_URL).then((r) => r.json()).then((v) => v.webSocketDebuggerUrl, () => null);
  if (!ws) return false;
  return new Promise((done) => {
    const sock = new WebSocket(ws);
    const finish = (v) => { try { sock.close(); } catch {} done(v); };
    sock.onopen = () => sock.send(JSON.stringify({ id: 1, method: 'Browser.getBrowserCommandLine' }));
    sock.onmessage = (m) => finish(JSON.parse(m.data).result?.arguments?.includes(MARK) === true);
    sock.onerror = () => finish(false);
    setTimeout(() => finish(false), 3000);
  });
}

function findBrowser() {
  const cache = CACHE;
  const shells = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const d of shells) {
    for (const arch of ['mac-arm64', 'mac-x64']) {
      const bin = join(cache, d, `chrome-headless-shell-${arch}`, 'chrome-headless-shell');
      if (existsSync(bin)) return bin;
    }
  }
  return null;
}

// ブラウザを入れる箱。書けるのは dir の下だけ。ホームの下はブラウザ本体のほかは中身を読めない。外へはアプリのポートにしかつなげない。
const profile = (dir) => `(version 1)
(allow default)
(deny file-read-data (subpath "${HOME}"))
(allow file-read-data (subpath "${CACHE}"))
(deny file-write*)
(allow file-write* (subpath "${dir}") (literal "/dev/null") (subpath "/dev/fd"))
(deny network-outbound)
(allow network-outbound (remote ip "localhost:${APP_PORT}"))
`;

if (process.platform !== 'darwin') out({ ok: false, reason: 'このコマンドは macOS 用です。', next: 'Linux では、箱の中で control-dashboard.mjs launch がブラウザを起動できるかを、先に試してください。' }, 1);
if (PORT == null || APP_PORT == null) out({ ok: false, reason: 'DASHBOARD_PORT か DASHBOARD_CDP_PORT が、1024〜65535 の数ではありません。', next: '番号を直してください。' }, 1);
if (await answering()) {
  if (await ownedByThisCopy()) out({ ok: true, reused: true, cdpPort: PORT, next: 'node skills/verify-dashboard/control-dashboard.mjs launch' });
  out({ ok: false, reason: `ポート ${PORT} は、ほかのブラウザが使っています。`, next: 'DASHBOARD_CDP_PORT で別の番号を指定してください。ほかのブラウザを操作しないためです。' }, 1);
}
const bin = findBrowser();
if (!bin) out({ ok: false, reason: 'Playwright のヘッドレスの Chromium がありません。', next: '人が、箱の外で pnpm exec playwright install chromium-headless-shell を実行してください。' }, 1);

const dir = realpathSync(mkdtempSync('/private/tmp/verify-browser-'));
if (![HOME, CACHE, dir, bin].every(safePath)) out({ ok: false, reason: '箱の設定に書けない文字を含むパスがあります。', next: 'ホームやブラウザの場所に、引用符や括弧を含まないようにしてください。' }, 1);
writeFileSync(join(dir, 'browser.sb'), profile(dir));
const child = spawn('sandbox-exec', ['-f', join(dir, 'browser.sb'), bin,
  // Chromium 自身の箱は、箱の中では重ねて作れない（sandbox initialization failed）。外側の箱が代わりに囲む。
  '--headless', '--no-sandbox', '--enable-automation', MARK, `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1',
  `--user-data-dir=${join(dir, 'profile')}`, '--lang=ja-JP', '--window-size=1280,900', '--no-first-run', 'about:blank'],
{ detached: true, stdio: 'ignore', env: { PATH: '/usr/bin:/bin', HOME: dir, TMPDIR: dir, TZ: 'Asia/Tokyo' } });
child.unref();
for (let i = 0; i < 75 && !(await answering()); i++) await sleep(200);
if (!(await answering())) { try { process.kill(-child.pid); } catch {} out({ ok: false, reason: '15秒待っても、ブラウザが応答しません。', next: `ポート ${PORT} が空いているかを確かめてください。` }, 1); }
out({ ok: true, cdpPort: PORT, pid: child.pid, writableOnly: dir, network: `localhost:${APP_PORT} だけ`, next: 'node skills/verify-dashboard/control-dashboard.mjs launch' });
