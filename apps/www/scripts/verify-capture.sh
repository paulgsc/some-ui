#!/usr/bin/env bash
# Checks a frozen capture's archive against its manifest and streams its
# figures into <out>: the archive's size and SHA-256, then the entry set,
# which must be exactly the manifest's files, then each figure's size and
# SHA-256. No archive path is ever extracted: each figure the manifest names
# is streamed with `unzip -p` to <out>/<name>, cut at its expected size plus
# one byte, so an oversized entry fails its check instead of filling the disk.
#
# Used by publish-capture.yml before it publishes, and by
# fetch-site-media.sh after it downloads. Exits 1 on any mismatch; <out> then
# holds whatever was streamed and is for the caller to discard.
#
#   verify-capture.sh <manifest> <archive> <out>
#
# Needs node (22.18 or later, for type stripping), unzip and zipinfo.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "usage: $0 <manifest> <archive> <out>" >&2
  exit 2
fi
manifest=$1
archive=$2
out=$3
cli="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/frozen-capture.ts"

node "$cli" verify-archive "$manifest" "$archive"
mkdir -p "$out"
listing="$out.listing"
# To a file, not a pipe, so a listing cut short fails here.
zipinfo -1 "$archive" > "$listing"
node "$cli" entries "$manifest" > "$out.entries"
while read -r name bytes; do
  # `|| true`: head closing the pipe early is the cap working; the size
  # check below is what judges the entry.
  { unzip -p "$archive" "$name" || true; } | head -c "$((bytes + 1))" > "$out/$name"
done < "$out.entries"
node "$cli" verify-entries "$manifest" "$listing" "$out"
rm -f "$listing" "$out.entries"
