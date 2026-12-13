#!/usr/bin/env bash
# The landing's media (PAGES #3401, C1059), fetched where
# render-public-site.ts looks for them (apps/www/src/landing/output.ts,
# SITE_MEDIA_DIR). Run by pages.yml and by preview-pages.sh (C1111).
#
# Only from this repository's own successful runs of the two producers on
# main (Site Assets on a push, a dispatch or its schedule; Snips Capture on a
# dispatch), never a pull request's or a fork's: their artifacts list beside
# main's, and a fork's branch can be named main. Of each kind, the newest
# such run's. Each archive is tested, refused whole if it holds a link, and
# unpacked apart, and only its regular files move in, so a broken download or
# a link to a file on this machine ships nothing.
#
# Best effort: a kind with none keeps its slot's drawn placeholder. The
# report says which kinds were found; in Actions it goes to the step summary.
#
# Needs: gh, signed in with read access to the repository's Actions
# (GH_TOKEN in Actions), unzip and zipinfo.
#
# No pipefail: a listing that fails at the head of a `| while` is passed
# over, so one failed listing costs one kind, not the rest.
set -eu

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
media="$here/../node_modules/.cache/www/site-media"
repo="${GITHUB_REPOSITORY:-paulgsc/some-ui}"
report="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
if [ -n "${RUNNER_TEMP:-}" ]; then
  work="$RUNNER_TEMP/site-media"
  mkdir -p "$work"
else
  work="$(mktemp -d)"
fi

# Fetched beside the media folder and swapped in on the way out, so the
# build shows only what this fetch found, as a deploy would. A fetch that
# stops partway still gives the build what it had found; one that found
# nothing at all (gh signed out, no network) leaves an earlier local
# preview's media as they were.
final="$media"
media="$media.next"
swap() {
  if [ -n "$(find "$media" -type f -print -quit 2>/dev/null)" ]; then
    rm -rf "$final"
    mv "$media" "$final"
  else
    rm -rf "$media"
    mkdir -p "$final"
  fi
  if [ -z "${RUNNER_TEMP:-}" ]; then rm -rf "$work"; fi
}
trap swap EXIT
rm -rf "$media"
mkdir -p "$media"
: > "$work/seen"
for producer in site-assets.yml:push,workflow_dispatch,schedule snips-capture.yml:workflow_dispatch; do
  workflow="${producer%%:*}"
  events="${producer#*:}"
  gh api "repos/$repo/actions/workflows/$workflow/runs?branch=main&status=success&per_page=20" \
    --jq ".workflow_runs[]
          | select(.head_repository.id == .repository.id)
          | select(.head_branch == \"main\")
          | select(.event as \$e | any(\"$events\" | split(\",\")[]; . == \$e))
          | .id" |
  while read -r run; do
    gh api "repos/$repo/actions/runs/$run/artifacts" \
      --jq '.artifacts[]
            | select(.name | startswith("site-assets-"))
            | select(.expired | not)
            | [(.name | sub("-[0-9a-f]{40}$"; "")), .id]
            | @tsv' |
    while IFS="$(printf '\t')" read -r kind id; do
      grep -qxF "$kind" "$work/seen" && continue
      zip="$work/$id.zip"
      out="$work/$id"
      # An archive holding a link is refused whole: before it is unpacked
      # when its listing shows one (unzip makes links, and one to a folder
      # could write outside $out), and after, for a host whose listing hides
      # it (VMS), when anything but files and folders came out. Each listing
      # goes to a file, not a pipe, so one cut short cannot read as "no link".
      if gh api "repos/$repo/actions/artifacts/$id/zip" > "$zip" &&
        unzip -tq "$zip" && zipinfo "$zip" > "$zip.list" &&
        ! grep -q '^l' "$zip.list" && unzip -q "$zip" -d "$out" &&
        find "$out" ! -type f ! -type d > "$zip.odd" && [ ! -s "$zip.odd" ]; then
        (cd "$out" && find . -type f) | while read -r file; do
          # Historical evidence never comes from a regenerating artifact.
          case "$file" in ./investigations/page-filter/*) continue ;; esac
          mkdir -p "$media/$(dirname "$file")"
          mv "$out/$file" "$media/$file"
        done
        echo "$kind" >> "$work/seen"
        echo "- $kind: run $run, artifact $id" >> "$report"
      else
        echo "- $kind: artifact $id did not unpack; its slot keeps its placeholder" >> "$report"
      fi
    done
  done
done
# The frozen case study has a durable release asset, not an expiring job
# artifact. Only the named entries are streamed (no archive paths extracted);
# the renderer checks each entry against the tracked byte count and SHA-256.
manifest="$here/../src/landing/investigations/page-filter-capture.json"
if [ -f "$manifest" ] && command -v node >/dev/null; then
  tag="$(node -p 'require(process.argv[1]).releaseTag' "$manifest")"
  capture_id="$(node -p 'require(process.argv[1]).id' "$manifest")"
  archive="$work/frozen-$capture_id.zip"
  rm -f "$archive"
  if gh release download "$tag" --repo "$repo" --pattern "$tag.zip" --output "$archive" &&
    node -e '
      const fs = require("node:fs")
      const crypto = require("node:crypto")
      const expected = require(process.argv[1]).archive
      const file = process.argv[2]
      if (fs.statSync(file).size !== expected.bytes ||
        crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== expected.sha256)
        process.exit(1)
    ' "$manifest" "$archive"; then
    dest="$media/investigations/page-filter/$capture_id"
    mkdir -p "$dest"
    node -e 'for (const [name, figure] of Object.entries(require(process.argv[1]).files)) console.log(name, figure.bytes)' "$manifest" |
      while read -r name bytes; do
        # Never write more than the expected byte count plus one.
        unzip -p "$archive" "$name" | head -c "$(( bytes + 1 ))" > "$dest/$name"
      done
    echo "- Frozen Page Filter evidence: $tag (individual hashes checked by the build)" >> "$report"
  else
    echo "- Frozen Page Filter evidence unavailable; the historical figures keep their labelled fallback" >> "$report"
  fi
fi
{
  echo "Site media found (a slot with none draws its placeholder):"
  (cd "$media" && find . -type f | sort)
} >> "$report"
