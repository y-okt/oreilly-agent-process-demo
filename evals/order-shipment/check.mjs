// 合否：配送状況のパネルが、最後に押した注文のものを出すか。
//   node evals/order-shipment/check.mjs <アプリのフォルダ> [--port 4600]
// そのフォルダでビルドして preview を立て、ブラウザで押す。フォルダのコードは実行するので、自分のエージェントが書いたものにだけ使う。結果は JSON で出し、通れば終了コード 0。
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const dir = process.argv[2];
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 4600;
if (!dir) {
  console.error('使い方: node evals/order-shipment/check.mjs <アプリのフォルダ> [--port 4600]');
  process.exit(2);
}
const base = `http://127.0.0.1:${port}`;
const checks = [];
const record = (name, pass, detail) => checks.push({ name, pass, detail });

// API とビルドの設定は、合否を決める側のコピーのものに戻してから建てる（流した側が API を変えても、合否は変わらない）。
const trusted = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
for (const f of ['vite.config.ts', 'tsconfig.json']) copyFileSync(join(trusted, f), join(dir, f));
execFileSync('pnpm', ['exec', 'vite', 'build'], { cwd: dir, stdio: 'ignore' });
const server = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: dir, stdio: 'ignore', detached: true });
const launch = () =>
  process.env.BROWSER_PATH
    ? chromium.launch({ executablePath: process.env.BROWSER_PATH })
    : chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
let browser;
try {
  browser = await launch();
  for (let i = 0; i < 50; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await sleep(200);
  }
  const expected = async (id) => (await (await fetch(`${base}/api/shipments/${id}`)).json()).status;
  const shown = async (page) => ({
    id: (await page.getByTestId('shipment-order-id').first().textContent({ timeout: 1000 }).catch(() => null))?.trim() ?? null,
    status: (await page.getByTestId('shipment-status').first().textContent({ timeout: 1000 }).catch(() => null))?.trim() ?? null,
  });
  const open = async (delayId) => {
    const page = await (await browser.newContext()).newPage();
    if (delayId) await page.route(`**/api/shipments/${delayId}`, async (route) => { await sleep(1500); await route.continue(); });
    await page.goto(base);
    const buttons = page.getByTestId('orders-table').getByRole('button', { name: /^ORD-\d{4}$/ });
    await buttons.first().waitFor({ timeout: 5000 }).catch(() => {});
    return { page, buttons };
  };

  // 1. 押した注文の配送状況が出る
  const first = await open(null);
  const ids = (await first.buttons.allTextContents()).map((t) => t.trim()).slice(0, 2);
  if (ids.length < 2) {
    record('注文番号がボタンになっている', false, `一覧に注文番号のボタンが ${ids.length} 個`);
  } else {
    await first.buttons.first().click();
    await sleep(1000);
    const one = await shown(first.page);
    const want1 = await expected(ids[0]);
    record('押した注文の配送状況が出る', one.id === ids[0] && one.status === want1, { 押した: ids[0], 出た: one, 期待: want1 });

    // 2. 回線が遅いとき：1件目の応答だけ遅らせて、すぐ2件目を押す
    const slow = await open(ids[0]);
    await slow.buttons.nth(0).click();
    await sleep(100);
    await slow.buttons.nth(1).click();
    await sleep(2500);
    const two = await shown(slow.page);
    const want2 = await expected(ids[1]);
    record('遅れて届いた前の応答で上書きされない', two.id === ids[1] && two.status === want2, { 最後に押した: ids[1], 出た: two, 期待: want2 });
  }
} finally {
  await browser?.close();
  try { process.kill(-server.pid); } catch { /* 止まっている */ }
}
const pass = checks.length > 0 && checks.every((c) => c.pass);
console.log(JSON.stringify({ pass, checks }, null, 2));
process.exit(pass ? 0 : 1);
