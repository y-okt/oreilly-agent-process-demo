// 再現の依頼を、新しいセッションで何回か流し、合否と費用を記録する。
//   node scripts/eval/run.mjs --label A --ref main --runs 3
//   node scripts/eval/run.mjs --label B --ref main --runs 3 --append-agents "サーバーから取るときは、遅れて届いた前の応答で画面を上書きしない。"
//   node scripts/eval/run.mjs --summary
// 1回ごとに別の worktree とポートを使い、並べて流す。合否は、このスクリプトがあるコピーの evals/ の check で決める
// （流した側のコピーの check は使わない）。結果は .eval/results.jsonl、記録は .eval/out/ に残る。
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const evalDir = join(root, '.eval');
const results = join(evalDir, 'results.jsonl');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};

function summary() {
  if (!existsSync(results)) return console.log('まだ結果がありません。');
  const rows = readFileSync(results, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const byLabel = Map.groupBy(rows, (r) => r.label);
  console.log('条件\t通った\t1回あたりの費用（見積もり）\t1回あたりの時間\t断られたコマンド（1回あたり）');
  for (const [label, rs] of byLabel) {
    const passed = rs.filter((r) => r.pass).length;
    const cost = rs.reduce((s, r) => s + (r.costUsd ?? 0), 0) / rs.length;
    const minutes = rs.reduce((s, r) => s + (r.durationMs ?? 0), 0) / rs.length / 60000;
    const refused = rs.reduce((s, r) => s + (r.refused ?? 0), 0) / rs.length;
    console.log(`${label}\t${rs.length}回中${passed}回\t$${cost.toFixed(2)}\t${minutes.toFixed(1)}分\t${refused.toFixed(1)}`);
  }
}

// 作ったばかりの worktree は信頼したフォルダではないので、.claude/settings.json の allow は読み飛ばされる。
// 流すコピーの allow を、そのまま引数で渡す（deny と箱の設定は、そのまま効く）。
function allowedTools(dir) {
  const path = join(dir, '.claude', 'settings.json');
  if (!existsSync(path)) return [];
  const allow = JSON.parse(readFileSync(path, 'utf8')).permissions?.allow ?? [];
  return allow.length ? ['--allowedTools', ...allow] : [];
}

function runAgent(dir, prompt, env, transcriptPath, budget) {
  return new Promise((done) => {
    const out = createWriteStream(transcriptPath);
    const child = spawn(
      'claude',
      ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--max-budget-usd', budget, ...allowedTools(dir)],
      { cwd: dir, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    child.stdout.pipe(out);
    child.on('close', () => out.end(done));
  });
}

function stopListeners(ports) {
  for (const port of ports) {
    const r = spawnSync('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    for (const pid of (r.stdout ?? '').split('\n').map(Number)) {
      if (Number.isInteger(pid) && pid > 1 && pid !== process.pid) { try { process.kill(pid, 'SIGTERM'); } catch {} }
    }
  }
}

function readTranscript(path) {
  const events = readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
  const result = events.findLast((e) => e.type === 'result') ?? {};
  const toolCalls = events
    .filter((e) => e.type === 'assistant')
    .flatMap((e) => e.message?.content ?? [])
    .filter((c) => c.type === 'tool_use').length;
  const refused = events
    .filter((e) => e.type === 'user')
    .flatMap((e) => (Array.isArray(e.message?.content) ? e.message.content : []))
    .filter((c) => c.is_error && /requires? approval|can't be checked/.test(JSON.stringify(c.content ?? ''))).length;
  return { costUsd: result.total_cost_usd, durationMs: result.duration_ms, turns: result.num_turns, sessionId: result.session_id, toolCalls, refused };
}

async function oneRun({ label, ref, caseName, appendAgents, budget, i }) {
  const name = `${label}-${i}`;
  const dir = join(evalDir, 'work', name);
  mkdirSync(join(evalDir, 'out'), { recursive: true });
  if (existsSync(dir)) {
    execFileSync('git', ['worktree', 'remove', '--force', dir], { cwd: root });
    rmSync(dir, { recursive: true, force: true });
  }
  execFileSync('git', ['worktree', 'add', '--detach', dir, ref], { cwd: root, stdio: 'ignore' });
  if (appendAgents) appendFileSync(join(dir, 'AGENTS.md'), `- ${appendAgents}\n`);
  execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, stdio: 'ignore' });

  const prompt = readFileSync(join(root, 'evals', caseName, 'request.md'), 'utf8');
  const transcript = join(evalDir, 'out', `${name}.jsonl`);
  const ports = { DASHBOARD_PORT: String(4700 + i * 2), DASHBOARD_CDP_PORT: String(9700 + i * 2) };
  const startedAt = new Date().toISOString();
  await runAgent(dir, prompt, ports, transcript, budget);
  // エージェントが止め忘れたアプリとブラウザを止める。作業コピーの状態のファイルは信じず、この回に割り当てたポートで待っているものだけを止める。
  stopListeners([ports.DASHBOARD_PORT, ports.DASHBOARD_CDP_PORT]);

  let check;
  try {
    check = JSON.parse(execFileSync('node', [join(root, 'evals', caseName, 'check.mjs'), dir, '--port', String(4800 + i)], { encoding: 'utf8' }));
  } catch (e) {
    check = e.stdout ? JSON.parse(e.stdout) : { pass: false, checks: [{ name: 'check が動かなかった', pass: false, detail: String(e) }] };
  }
  const row = { label, run: i, ref, case: caseName, appendAgents: appendAgents ?? null, startedAt, pass: check.pass, checks: check.checks, ...readTranscript(transcript), transcript };
  appendFileSync(results, `${JSON.stringify(row)}\n`);
  console.log(`${name}: ${check.pass ? '通った' : '落ちた'}（$${row.costUsd?.toFixed(2) ?? '?'}、${row.toolCalls} 回の道具の呼び出し）`);
}

if (process.argv.includes('--summary')) {
  summary();
} else {
  const label = arg('label');
  if (!label) {
    console.error('使い方: node scripts/eval/run.mjs --label <名前> [--ref main] [--runs 3] [--case order-shipment] [--append-agents "行"] [--budget 3]');
    process.exit(2);
  }
  const opts = { label, ref: arg('ref', 'main'), caseName: arg('case', 'order-shipment'), appendAgents: arg('append-agents'), budget: arg('budget', '3') };
  const runs = Number(arg('runs', '3'));
  await Promise.all(Array.from({ length: runs }, (_, k) => oneRun({ ...opts, i: k + 1 })));
  summary();
}
