# 売上ダッシュボード

React + Vite + TypeScript。パッケージ管理は pnpm。

## 終わる前に

- `pnpm typecheck`・`pnpm lint`・`pnpm check:feature-map`・`pnpm build` がすべて通ってから終える。通らないときは、検査ではなくコードを直す。
- 画面の変更は、skill「verify-dashboard」（`skills/verify-dashboard/SKILL.md`）で、利用者と同じ操作で動かして確かめる。ポートは環境変数 `DASHBOARD_PORT` と `DASHBOARD_CDP_PORT` に入っていれば、それを使う。サンドボックスの中ではブラウザが起動しないので、`launch` の前に `node scripts/verify/browser.mjs` を実行する（このコマンドだけが箱の外で動く）。
- 機能を足したり、操作の手順を変えたりしたら、Feature Map（`skills/verify-dashboard/references/features/`）も同じ変更で直す。

## カード（GitHub の Issue）で進めるとき

- 工程の間はファイルで渡す。`tasks/<Issue 番号>/` に、調査は `investigation.md`（根拠・推測・質問）、計画は `plan.md`（目的・変える所・触らない範囲・確かめ方）、実装の結果は `verification.md`（期待・手順・実際・証拠）を書く。
- 計画は、Issue に `plan-approved` のラベルが付くまで実装しない。ラベルは人が付ける。
- `verification.md` の「実際」には、同じ手順を変える前と後で流した件数を「前：N回中M回」「後：N回中M回」の形で書く。
- PR の本文に `Closes #<Issue 番号>` を書く。`node scripts/gate/evidence.mjs --local <Issue 番号>` が通るまで、レビューに出さない。
- PR の説明は `.github/pull_request_template.md` の節（なぜ・何を変えたか・確かめたこと）で書く。読む人はこの会話を知らない。1つの節は数行にし、数字と事実を先に書く。「本 PR では」「〜を実装しました」のような前置き、まとめ、同じことの言い換えは書かない。確かめていないことも書く。
- スクリーンショットはリポジトリに入れない。`evidence/<Issue 番号>/` に置き、PR の説明に載せる。説明は `evidence/<Issue 番号>/pr.md` に書いて、`pnpm pr:describe <PR 番号> evidence/<Issue 番号>/pr.md` で送る（本文の `![前](before.png)` の画像は自動で上がる）。
- 合否や指示を決めるファイル（`AGENTS.md`・`CLAUDE.md`・`.claude/`・`.github/`・`eslint.config.js`・`tsconfig.json`・`vite.config.ts`・`package.json`・`pnpm-lock.yaml`・`scripts/`・`evals/`）は書き換えない。変える必要があれば、`plan.md` に変更の案として書き、人に頼む。
