#!/usr/bin/env bash
# APK Walk Probe's run (C2425, .github/workflows/apk-walk-probe.yml): the
# named probe walks, and only them, on the debug APK in a booted emulator,
# against the stand-in home on sample data. A probe tests how the app holds
# up (Clock's time jump, clock-jump), so its pictures and evidence.json are
# read by a person and published nowhere.
#
#   bash apps/mobile/walk/walk-probe.sh <debug-apk> <out-dir> <walk>...
#
# The device is readied as Snips Capture's is (ready-device.sh), but with the
# status bar's own clock showing, so each picture says what the device's
# clock read. Then walk-apk.sh makes the named walks into <out-dir>/walks,
# its logs in <out-dir>/walks/logs and the readying's in <out-dir>/logs.
set -euo pipefail

debug_apk=$1
out=$2
shift 2
if [ "$#" -eq 0 ]; then
  echo "name at least one walk" >&2
  exit 1
fi
here=$(cd "$(dirname "$0")" && pwd)
certs=$(mktemp -d)
mkdir -p "$out/logs"
bash "$here/ready-device.sh" "$certs" "$out/logs" --real-clock
APK_WALKS="$*" bash "$here/walk-apk.sh" "$debug_apk" "$out/walks" "$certs"
