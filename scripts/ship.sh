#!/usr/bin/env bash
# Ships the current feature branch to production in one go (docs/RUNBOOK.md › Deploying › One-step ship).
#
#   scripts/ship.sh "<PR title>" <pr-body-file>
#
# Run it ONLY when the owner has said to deploy in the chat (an earlier "deploy" covers only that batch). Before it:
# commit on a feature branch (never on main), and run lint, typecheck, prettier --check, tests and `pnpm build`.
#
# Steps: push the branch → open the PR (or reuse it) → wait for PR CI → merge → wait for the `production` approval gate
# on main → approve it through the GitHub API → wait for the deploy job (migrations, then the Render deploy hook) →
# wait until Render reports the new deploy live. Stops at the first failure and prints why.
#
# Needs: `gh` signed in as an admin of the repo, and the Render CLI signed in (`render login`). No secrets in here: the
# Render service id below is an identifier, not a credential.
set -uo pipefail
cd "$(dirname "$0")/.."

REPO="gaithaziz/tibbak"
RENDER_SERVICE="srv-dc82547lk1mc7388jbf0" # tebbdesk-production

TITLE="${1:?usage: scripts/ship.sh \"<PR title>\" <pr-body-file>}"
BODY="${2:?usage: scripts/ship.sh \"<PR title>\" <pr-body-file>}"
BR="$(git branch --show-current)"
[ "$BR" = "main" ] && { echo "refusing: commit on a feature branch, not main"; exit 1; }
[ -n "$(git status --porcelain --untracked-files=no)" ] && { echo "refusing: uncommitted changes"; exit 1; }

git push -q -u origin "$BR" || { echo "push failed"; exit 1; }
URL=$(gh pr view "$BR" --json url --jq .url 2>/dev/null || true)
[ -z "$URL" ] && URL=$(gh pr create --base main --head "$BR" --title "$TITLE" --body-file "$BODY" 2>&1 | tail -1)
echo "PR $URL"

sleep 20
RUN=$(gh run list --branch "$BR" --limit 1 --json databaseId --jq '.[0].databaseId'); echo "PR CI run $RUN"
gh run watch "$RUN" --interval 20 --exit-status >/dev/null 2>&1 || {
  echo "PR CI FAILED"; gh run view "$RUN" --log-failed 2>&1 | tail -40; exit 1; }
echo "PR CI green"

gh pr merge "$URL" --merge >/dev/null 2>&1 || { echo "merge failed"; exit 1; }
git checkout -q main && git pull -q

sleep 15
RUN=$(gh run list --branch main --limit 1 --json databaseId --jq '.[0].databaseId'); echo "main run $RUN"
id=""
for _ in $(seq 1 80); do
  id=$(gh api "repos/$REPO/actions/runs/$RUN/pending_deployments" --jq '.[0].environment.id // empty' 2>/dev/null)
  [ -n "$id" ] && break
  c=$(gh run view "$RUN" --json conclusion --jq .conclusion)
  [ "$c" = "failure" ] && { echo "MAIN CI FAILED"; gh run view "$RUN" --log-failed 2>&1 | tail -40; exit 1; }
  sleep 15
done
[ -z "$id" ] && { echo "no pending production deployment appeared"; exit 1; }
gh api -X POST "repos/$REPO/actions/runs/$RUN/pending_deployments" -F "environment_ids[]=$id" -f state=approved \
  -f comment="Approved on the owner's instruction in chat" >/dev/null 2>&1 || { echo "approval failed"; exit 1; }
echo "production approved"

gh run watch "$RUN" --interval 15 --exit-status >/dev/null 2>&1 || {
  echo "DEPLOY JOB FAILED"; gh run view "$RUN" --log-failed 2>&1 | tail -40; exit 1; }

s=""
for _ in $(seq 1 60); do
  s=$(render deploys list "$RENDER_SERVICE" -o json --confirm 2>/dev/null | python3 -c \
    "import sys,json;d=json.load(sys.stdin)[0];print(d['status'],d.get('commit',{}).get('message','')[:70].replace(' ','_'))")
  case "$s" in
    live*) break ;;
    build_failed* | update_failed* | canceled* | deactivated*) echo "RENDER $s"; exit 1 ;;
  esac
  sleep 15
done
echo "render: $s"
case "$s" in live*) exit 0 ;; *) echo "Render did not report live in time"; exit 1 ;; esac
