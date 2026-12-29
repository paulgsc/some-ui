#!/usr/bin/env bash
# AMS1 (promise): an extension's AMO source archive builds by its own README.
# - Claim: the archive package-source.sh makes of an extension holds
#   everything the `pnpm` commands in its README.build.md need, run in order in
#   an empty folder, and they leave a dist/ with a manifest.
# - Family: every extension with a README.build.md × what an install or a build
#   reads from the repo (workspace packages, patches, root config, lockfile).
# - Proof: this script, on the real archives. pr.yml's extension-source job
#   runs it for all of them, behind CI Gate, when anything an archive is made
#   from changes (`source_archive` in _detect-changes.yml).
# - Tolerance: it doesn't compare the build with the repo's own. For the
#   extension AMO is sent, release.json's hashes do (amo-release.mjs).
#
# Usage: check-source-archive.sh [<extension-path>...], every one unless given.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [ $# -eq 0 ]; then
  set -- extensions/*/README.build.md
  set -- "${@%/README.build.md}"
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

for extension in "$@"; do
  echo "── $extension"
  bash extensions/scripts/package-source.sh "$extension"
  version="$(node -p "require('./$extension/package.json').version")"
  tree="$WORK/$(basename "$extension")"
  unzip -q "$extension/artifacts/source-$version.zip" -d "$tree"
  (
    cd "$tree"
    mapfile -t steps < <(grep '^pnpm ' "$extension/README.build.md")
    for step in "${steps[@]}"; do
      echo "\$ $step"
      eval "$step"
    done
    if ! compgen -G "$extension/dist/manifest*.json" >/dev/null; then
      echo "::error::$extension: its README's steps built no dist/ from its source archive (AMS1)."
      exit 1
    fi
  )
  rm -rf "$tree"
done
echo "✅ Every source archive builds by its own README (AMS1)."
