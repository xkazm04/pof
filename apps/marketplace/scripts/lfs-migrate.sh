#!/usr/bin/env bash
# Move the marketplace art into Git LFS, once, right before the owner pushes master.
#
# Why a script and not "now": the art (apps/marketplace/public/art, 77 MB, 849 files measured 2026-12-17) was
# committed as ordinary git objects in unpushed commits. Putting it in LFS means rewriting every unpushed commit
# on master (origin/master..master), which re-hashes other sessions' commits too. Run this only when no other
# session is committing in this checkout, then push straight away.
#
# Usage, from the repo root:   bash apps/marketplace/scripts/lfs-migrate.sh          (dry run: shows what moves)
#                              bash apps/marketplace/scripts/lfs-migrate.sh --apply  (rewrites, then verifies)
set -euo pipefail

INCLUDE='apps/marketplace/public/art/**'
cd "$(git rev-parse --show-toplevel)"

git lfs version >/dev/null || { echo "git lfs is not installed"; exit 1; }
git fetch origin master
behind=$(git rev-list --count master..origin/master)
[ "$behind" = "0" ] || { echo "master is $behind commits behind origin/master: integrate first"; exit 1; }

echo "== what moves (unpushed commits only)"
git lfs migrate info --include="$INCLUDE" --include-ref=refs/heads/master --exclude-ref=refs/remotes/origin/master

if [ "${1:-}" != "--apply" ]; then
  echo
  echo "Dry run only. Before --apply: stop other sessions in this checkout, and check 'git status' has no"
  echo "staged changes. The rewrite keeps the working tree; uncommitted edits of other sessions stay as they are."
  exit 0
fi

before=$(git rev-parse master)
echo "== master before: $before (recover with: git reset --hard $before, or from git reflog)"

git lfs install --local
git lfs migrate import --include="$INCLUDE" --include-ref=refs/heads/master --exclude-ref=refs/remotes/origin/master --yes

echo "== verify"
n=$(git lfs ls-files | grep -c 'apps/marketplace/public/art/' || true)
echo "LFS-tracked art files at HEAD: $n"
grep -n 'apps/marketplace/public/art' .gitattributes || { echo "no LFS rule in .gitattributes"; exit 1; }
# no art blob may remain as an ordinary object in the unpushed history
big=$(git rev-list --objects origin/master..master -- apps/marketplace/public/art | git cat-file --batch-check='%(objecttype) %(objectsize)' | awk '$1=="blob" && $2>1024' | wc -l)
echo "ordinary art blobs over 1 KB left in unpushed history: $big (expect 0)"
[ "$big" = "0" ] || exit 1
echo
echo "Done. master moved from $before to $(git rev-parse master). Next: git push origin master"
echo "(GitHub uploads the LFS objects first; they count against the account's LFS storage/bandwidth quota)."
