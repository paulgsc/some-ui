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
# (GH_TOKEN in Actions), unzip and zipinfo, and for the frozen captures node
# 22.18 or later (pages.yml runs it in the nix shell for that).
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
# Investigations with a frozen capture: each manifest's name, less its suffix.
frozen=""
for manifest in "$here"/../src/landing/investigations/*-capture.json; do
  [ -f "$manifest" ] && frozen="$frozen $(basename "$manifest" -capture.json)"
done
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
          # Historical evidence never comes from a regenerating artifact:
          # nothing under an investigation that freezes a capture (below).
          frozen_file=false
          for investigation in $frozen; do
            case "$file" in "./investigations/$investigation/"*) frozen_file=true ;; esac
          done
          "$frozen_file" && continue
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
# Frozen captures (src/landing/frozen-capture.ts) come from their durable
# release assets, which publish-capture.yml publishes, never from an expiring
# job artifact. verify-capture.sh checks each archive and streams only the
# named figures, without extracting a path, into a folder of its own, and
# only an archive that passes every check moves in. The renderer checks each
# figure again against the manifest it was built with.
for manifest in "$here"/../src/landing/investigations/*-capture.json; do
  [ -f "$manifest" ] || continue
  investigation="$(basename "$manifest" -capture.json)"
  if tag="$(node "$here/frozen-capture.ts" field "$manifest" releaseTag)" &&
    capture_id="$(node "$here/frozen-capture.ts" field "$manifest" id)" &&
    archive="$work/frozen-$capture_id.zip" &&
    staged="$work/frozen-$capture_id" &&
    rm -rf "$archive" "$staged" &&
    gh release download "$tag" --repo "$repo" --pattern "$tag.zip" --output "$archive" &&
    bash "$here/verify-capture.sh" "$manifest" "$archive" "$staged"; then
    dest="$media/investigations/$investigation/$capture_id"
    rm -rf "$dest"
    mkdir -p "$(dirname "$dest")"
    mv "$staged" "$dest"
    echo "- Frozen $investigation evidence: $tag, every figure checked" >> "$report"
  else
    echo "- Frozen $investigation evidence unavailable; its historical figures keep their labelled fallback" >> "$report"
  fi
done
{
  echo "Site media found (a slot with none draws its placeholder):"
  (cd "$media" && find . -type f | sort)
} >> "$report"
