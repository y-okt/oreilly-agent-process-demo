# 売上ダッシュボード（AIコーディングエージェントによる開発プロセスの自動化のデモ）

O'Reilly のライブトレーニング「AIコーディングエージェントによる開発プロセスの自動化」のデモで使うコードです。アプリは 12/3 のトレーニング（[oreilly-agent-verification-demo](https://github.com/y-okt/oreilly-agent-verification-demo)）と同じ売上ダッシュボードです。

- アプリ：ダッシュボード（注文の一覧・集計・月別グラフ）、顧客ごとの画面、設定の3つの画面。React + Vite + TypeScript。
- 確かめる CLI（`skills/verify-dashboard/control-dashboard.mjs`）：アプリとブラウザを起動し、利用者と同じ操作で動かして、画面の状態を JSON で、証拠をスクリーンショットで返す。
- Feature Map（`skills/verify-dashboard/references/features/`）：画面にある機能と、利用者がそれぞれにどうたどり着くか。

## 必要なもの

- Node.js 22.13 以上
- pnpm 10.26 以上
- Playwright のヘッドレスの Chromium（`pnpm exec playwright install chromium-headless-shell`）。サンドボックスの外で、人が一度入れる

## 使い方

```sh
pnpm install
pnpm typecheck
pnpm dev
```

確かめる CLI：

```sh
C=skills/verify-dashboard/control-dashboard.mjs
node $C --help
node $C launch
node $C state
node $C screenshot --part cards
node $C cleanup
```

Feature Map とコードが合っているかは `pnpm check:feature-map` で確かめる。

## デモの仕組み

仕事は GitHub の Issue（カード）で進め、ボードは GitHub Projects を使う。自作のツールは使わない。

| 決めること | 置き場所 |
|---|---|
| エージェントへの指示 | `AGENTS.md`（`CLAUDE.md` はそれを読み込むだけ） |
| カードの書式 | `.github/ISSUE_TEMPLATE/card.yml`：終わったときに見える振る舞いを必須にする |
| 工程の間のファイル | `tasks/<Issue 番号>/`：`investigation.md`・`plan.md`・`verification.md` |
| 計画の承認 | 人が Issue に `plan-approved` のラベルを付ける |
| ボードの列 | `.github/workflows/board.yml`：`plan-approved` で In Progress。ゲートが終わるたびに PR の今の状態で決め、レビューに出ていてゲートが落ちていれば In Review、通っていれば Pending Merge。merge で Closed。書き込みには Projects の権限だけを持つトークンを secret の `PROJECT_TOKEN` に入れる（無ければ動かさない） |
| PR の説明 | `.github/pull_request_template.md`（なぜ・何を変えたか・確かめたこと）。スクリーンショットはリポジトリに入れず `evidence/` に置き、`pnpm pr:describe <PR 番号> <本文>` で説明に載せる。エージェントには `gh pr edit` を許さず（ラベルを付けられるため）、本文と画像だけを変えるこのコマンドを許す |
| 入れる判断へ進める条件 | `scripts/gate/`：計画の承認、証拠のファイル、前後の件数、保護したファイル。手元では `pnpm gate --local <番号>`、PR では `evidence-gate` の workflow（定義は main から読む） |
| 検査 | `lint-test` の workflow：PR のコードを、main の検査の設定で確かめる |
| 書き換えさせないもの | `.claude/settings.json`（deny とサンドボックス）と `.github/CODEOWNERS` |
| ブラウザでの確認 | macOS のサンドボックスの中では Chromium が起動しない。`scripts/verify/browser.mjs` だけを `excludedCommands` で箱の外に出し、ブラウザは別の狭い箱（書けるのは自分の一時フォルダ、つなげるのは localhost だけ）で起動する。エージェントは箱の中から、そのブラウザを操作する |
| 入れるか | 人が PR の証拠と差分を読んで merge する |

GitHub の側の準備（ラベル、main のルール、ボード）は `bash scripts/setup/github.sh <owner/repo>` で行う。

### 前後を流して比べる

直したかった失敗は、`evals/` に依頼の文と合否の確かめ方の組で残してある。指示のファイルや仕組みを変えたら、新しいセッションで何回か流して比べる。Claude Code の `claude` コマンドを使う。

```sh
pnpm eval --label A --ref main --runs 3
pnpm eval --label B --ref main --runs 3 --append-agents "サーバーから取るときは、遅れて届いた前の応答で画面を上書きしない。"
pnpm eval --summary
```

1回ごとに別の worktree とポートで流し、合否は main の `evals/` の確かめ方で決める。費用は `claude` が出す見積もりで、請求額ではない。結果と記録は `.eval/` に残る（commit しない）。

## 秘密

このリポジトリには、鍵やトークンなどの秘密を置かない。`.env` は `.gitignore` に入れてあり、エージェントからも読めないようにしてある（`.claude/settings.json`）。

## ライセンス

MIT
