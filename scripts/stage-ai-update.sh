#!/usr/bin/env bash
# Run as the application owner in an existing Linux checkout with dependencies installed.
# Prepare a clean build on the same filesystem and keep the current build until checks pass.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .next/BUILD_ID || -L .next || ! -x node_modules/.bin/tsx ]]; then
  echo "Expected an existing Next.js build and installed dependencies. No changes made." >&2
  exit 1
fi
if ! git diff --quiet HEAD --; then
  echo "Tracked files differ from the selected commit. No changes made." >&2
  exit 1
fi
root=$PWD
stage=$(mktemp -d "$root/.next-stage.XXXXXXXX")
backup="$root/.next-backup.${stage##*.}"
trap 'rm -rf -- "$stage"' EXIT
git archive HEAD | tar -x -C "$stage"
ln -s "$root/node_modules" "$stage/node_modules"
for file in .env .env.local .env.production .env.production.local; do
  if [[ -f "$file" ]]; then ln -s "$root/$file" "$stage/$file"; fi
done
(
  cd "$stage"
  export NEXT_TELEMETRY_DISABLED=1
  node --import tsx scripts/verify-ai.ts
  npm run build
  test -s .next/BUILD_ID
)
if [[ -e "$backup" ]]; then echo "Backup already exists." >&2; exit 1; fi
mv -T .next "$backup"
if ! mv -T "$stage/.next" .next; then
  mv -T "$backup" .next
  exit 1
fi
echo "Verified Food4Thought build staged. Previous build saved in $backup"
