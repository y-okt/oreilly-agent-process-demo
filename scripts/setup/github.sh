#!/usr/bin/env bash
# GitHub の側の準備：ラベル、main のルール、ボード（GitHub Projects）。何度流しても同じ状態になる。
#   bash scripts/setup/github.sh <owner/repo>
# ボードを作るには、gh に project の権限が要る（gh auth refresh -s project）。
set -euo pipefail
repo="${1:?使い方: bash scripts/setup/github.sh <owner/repo>}"
owner="${repo%%/*}"
here="$(cd "$(dirname "$0")" && pwd)"

gh label create card          --repo "$repo" --color 0e8a16 --description "エージェントに任せる仕事" --force
gh label create plan-approved --repo "$repo" --color d93f0b --description "人が計画を承認した。実装に進んでよい" --force
gh label create owner-ok      --repo "$repo" --color 5319e7 --description "持ち主が、合否や指示のファイルの変更を読んだ" --force

name="$(jq -r .name "$here/ruleset.json")"
id="$(gh api "repos/$repo/rulesets" --jq ".[] | select(.name == \"$name\") | .id")"
if [ -n "$id" ]; then
  gh api -X PUT "repos/$repo/rulesets/$id" --input "$here/ruleset.json" >/dev/null
else
  gh api -X POST "repos/$repo/rulesets" --input "$here/ruleset.json" >/dev/null
fi
echo "ルール「${name}」を入れました。"

if ! gh auth status 2>&1 | grep -q "'project'"; then
  echo "ボードは作っていません。gh auth refresh -s project の後に、もう一度流してください。"
  exit 0
fi
title="カード（${repo}）"
number="$(gh project list --owner "$owner" --format json --jq ".projects[] | select(.title == \"$title\") | .number")"
if [ -z "$number" ]; then
  number="$(gh project create --owner "$owner" --title "$title" --format json --jq .number)"
  gh project link "$number" --owner "$owner" --repo "$repo"
fi
echo "ボード：$(gh project view "$number" --owner "$owner" --format json --jq .url)"
echo "Status の選択肢を「調査・計画の承認待ち・実装・レビュー・入れる判断・完了」にするのは、ボードの画面の設定から行います。"
