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
project_id="$(gh project view "$number" --owner "$owner" --format json --jq .id)"

# Status の列。初めからある Todo・In Progress・Done は、id を渡して名前だけ変える（「閉じたら Done へ」の自動の動きが Closed を指したままになる）。
field="$(gh project field-list "$number" --owner "$owner" --format json --jq '.fields[] | select(.name == "Status")')"
jq -n --argjson field "$field" '
  def id(names): first($field.options[] | select(.name as $n | names | index($n)) | .id) // null;
  def column(name; color; old): {name: name, color: color, description: ""} + (id([name] + old) | if . then {id: .} else {} end);
  {
    query: "mutation($field: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) { updateProjectV2Field(input: {fieldId: $field, singleSelectOptions: $options}) { clientMutationId } }",
    variables: {field: $field.id, options: [
      column("Pending Triage"; "GRAY"; ["Todo"]),
      column("Backlog"; "ORANGE"; []),
      column("In Progress"; "BLUE"; []),
      column("In Review"; "PURPLE"; []),
      column("Pending Merge"; "ORANGE"; []),
      column("Closed"; "GREEN"; ["Done"])
    ]}
  }' | gh api graphql --input - >/dev/null
echo "列：Pending Triage・Backlog・In Progress・In Review・Pending Merge・Closed"

# 「Pull request linked to issue」の自動の動きは、PR とつながったカードを In Progress に戻してしまうので消す。
# 列を動かすのは .github/workflows/board.yml。
gh api graphql -f query='query($id: ID!) { node(id: $id) { ... on ProjectV2 { workflows(first: 20) { nodes { id name } } } } }' -f id="$project_id" \
  --jq '.data.node.workflows.nodes[] | select(.name == "Pull request linked to issue") | .id' |
  while read -r workflow; do
    gh api graphql -f query='mutation($id: ID!) { deleteProjectV2Workflow(input: {workflowId: $id}) { deletedWorkflowId } }' -f id="$workflow" >/dev/null
  done

gh secret list --repo "$repo" --json name --jq '.[].name' | grep -qx PROJECT_TOKEN ||
  echo "カードを自動で動かすには、Projects の権限だけを持つトークンを、secret の PROJECT_TOKEN に入れてください（gh secret set PROJECT_TOKEN --repo ${repo}）。"
