# 売上ダッシュボード（AIコーディングエージェントによる開発プロセスの自動化のデモ）

O'Reilly のライブトレーニング「AIコーディングエージェントによる開発プロセスの自動化」のデモで使うコードです。アプリは 12/3 のトレーニング（[oreilly-agent-verification-demo](https://github.com/y-okt/oreilly-agent-verification-demo)）と同じ売上ダッシュボードです。

- アプリ：ダッシュボード（注文の一覧・集計・月別グラフ）、顧客ごとの画面、設定の3つの画面。React + Vite + TypeScript。
- 確かめる CLI（`skills/verify-dashboard/control-dashboard.mjs`）：アプリとブラウザを起動し、利用者と同じ操作で動かして、画面の状態を JSON で、証拠をスクリーンショットで返す。
- Feature Map（`skills/verify-dashboard/references/features/`）：画面にある機能と、利用者がそれぞれにどうたどり着くか。

## 必要なもの

- Node.js 22.13 以上
- pnpm 10.26 以上
- Chrome か Chromium（`pnpm exec playwright install chromium` で入る。別の場所のブラウザは `BROWSER_PATH` で指定する）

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

## ライセンス

MIT
