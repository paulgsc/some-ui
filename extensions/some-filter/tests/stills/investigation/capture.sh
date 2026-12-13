#!/usr/bin/env bash
set -euo pipefail
here="$(cd -- "$(dirname -- "$0")" && pwd)"
out="$1"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for case in issuenav hovercard; do
  for mode in off on; do
    timeout 45s node "$here/rec.mjs" "$case" "$mode" "$work/$case-$mode" ||
      printf '::warning::Page Filter %s %s did not capture on this run\n' "$case" "$mode"
  done
done
# Only the pinned public CI log is consumed. Its text and raw traces are not published.
if gh api 'repos/paulgsc/some-ui/actions/jobs/150962067315/logs' > "$work/log.txt"; then
  mkdir -p "$work/fixture"
  cp "$here/fixture/index.html" "$work/fixture/"
  python3 -I "$here/fixture/make-log.py" "$work/log.txt" "$work/fixture/log.js"
  for mode in off on; do
    LOG_URL="file://$work/fixture/index.html" timeout 230s node "$here/trace.mjs" log "$mode" "$work/log-$mode.json" ||
      printf '::warning::Page Filter log %s did not finish on this run\n' "$mode"
  done
fi
node "$here/figures.mjs" "$work" "$out"
