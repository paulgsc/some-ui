#!/usr/bin/env bash
# The APK's walks (WALK1, #3282): each app's scripted journey on the debug
# APK, against the stand-in home answering that walk's story sample, written
# by `motion walk` as snips and a walk.json (packages/video-motion/src/walk).
# Run inside the booted emulator on a screen ready-device.sh readied (the
# clock at FROZEN_AT, animations off): by apps/mobile/snips/capture-apk.sh
# once its snips are taken (demo-mode status bar), and by walk-probe.sh for
# APK Walk Probe (the status bar's own clock).
#
#   bash apps/mobile/walk/walk-apk.sh <debug-apk> <walks-dir> <certs-dir> [<dark-walks-dir> <app theme>]
#
# APK_WALKS, when set, names the walks to make, by app, space-separated,
# in place of the ones Snips Capture makes (`captured` below): APK Walk
# Probe's (walk-probe.sh) names a probe such as clock-jump (C2425), which
# Snips Capture never walks.
#
# With <dark-walks-dir>, the Jobs walk is made again with the app in <app
# theme> (`motion walk --theme`), into that folder: the landing's dark
# variant of its Android faces (C1925, #3792).
#
# <certs-dir> holds the stand-in home's certificate (home.pem, home.key),
# from the CA capture-apk.sh had the emulator trust. Each walk gets a clean
# install, paired through its own screen, and the stand-in home started
# afresh with stub-routes.json and the walk's sample laid over it. A walk
# that fails leaves failed.png and failed.txt in its folder (failed-ui.xml,
# the screen's last dump, when its stage never saw the WebView laid out),
# and the run's logs in <walks-dir>/logs. Sample data only: fixtures, no DNS.
set -euo pipefail

debug_apk=$1
walks=$2
certs=$3
dark_walks=${4:-}
dark_theme=${5:-}
here=$(cd "$(dirname "$0")/../compat" && pwd)
repo=$(cd "$here/../../.." && pwd)
out="$walks/logs"
mkdir -p "$walks" "$out"

# install, pair_by_ui (and native-log.sh's logcat reader, which reads
# $out/logcat.txt).
adb logcat -c
adb logcat > "$out/logcat.txt" 2>&1 &
logcat_pid=$!
stub_pid=
trap 'kill $stub_pid "$logcat_pid" 2>/dev/null || true' EXIT
# shellcheck source=apps/mobile/compat/pair-ui.sh
source "$here/pair-ui.sh"

# walk <app> <sample> [<into> <app theme> <start>]: the stand-in home on
# that sample, a clean install paired with it, then the walk, into
# <walks-dir>/<app> or, given, <into>/<app> with the app in that theme, the
# device's clock set to <start> (toybox `date`'s MMDDhhmmCCYY.ss, UTC;
# FROZEN_AT when not given).
walk() {
  local app=$1 sample=$2 into=${3:-$walks} theme=${4:-} start=${5:-}
  # Its logs' name: the app, and the theme when it has one.
  local tag=$app${theme:+-$theme}
  node "$here/stub-home.mjs" --port 8787 --control 8788 \
    --routes "$here/stub-routes.json" --routes "$sample" \
    --cert "$certs/home.pem" --key "$certs/home.key" > "$out/stub-$tag.log" 2>&1 &
  stub_pid=$!
  local up=no
  for _ in $(seq 1 20); do
    if curl -sf http://127.0.0.1:8788/counts > /dev/null; then
      up=yes
      break
    fi
    sleep 0.5
  done
  if [ "$up" != yes ]; then
    echo "::error title=Walks::the stand-in home never answered for $app (logs/stub-$tag.log)"
    kill "$stub_pid" 2>/dev/null || true
    stub_pid=
    return 1
  fi
  local ok=yes
  # WALK13 (#4016): a walk whose row names its own start has the clock set
  # there before its app is installed, so the set after pairing moves it
  # back only the seconds the install and pairing took.
  # - Claim: under a running app, walk() never sets the clock of a walk
  #   with its own start back more than its install and pairing took.
  # - Family: rows naming a start, at any distance before the time the walk
  #   runs. A row with no start is set to FROZEN_AT after pairing, back by
  #   whatever ran since the last set (minutes after the snips), as before.
  # - Proof: walk.test.ts's WALK13 test holds the order of the two sets
  #   around the install; the stall itself is read from run 49729695656's
  #   logcat (clock-day set from 09:31 to 06:30 under a running WebView:
  #   frames 6.8 s apart, the page 0 px wide), not from a test.
  if [ -n "$start" ] && ! adb shell date "$start" > /dev/null; then
    echo "::error title=Walks::the device's clock could not be set for $app before its install"
    kill "$stub_pid" 2>/dev/null || true
    stub_pid=
    return 1
  fi
  # paired: a clean install paired through its own screen, tried twice, since
  # one pairing can land on a form scrolled past its first field.
  paired() { install "$debug_apk" && pair_by_ui; }
  if ! paired && ! paired; then
    adb exec-out screencap -p > "$out/pair-failed-$tag.png" || true
    echo "::error title=Walks::the $app walk's app could not be installed and paired (logs/logcat.txt, logs/pair-failed-$tag.png)"
    ok=no
  else
    # The walk's microphone is the page's own (WALK3); granted so Android
    # never asks in front of a picture.
    adb shell pm grant "$pkg" android.permission.RECORD_AUDIO || true
    # The device's clock set to the walk's $start: FROZEN_AT
    # (apps/www/src/lib/snips) unless its row names another, as
    # ready-device.sh set it before the snips, so the walk's screens say the
    # same day and time whatever the snips took. The page's own clock runs
    # on from there: a take needs time to pass.
    if ! adb shell date "${start:-110209302026.00}" > /dev/null; then
      echo "::error title=Walks::the device's clock could not be set for $app"
      ok=no
    elif ! (cd "$repo" && pnpm --filter @some-ui/video-motion motion walk "$app" \
      --sample "$sample" --out "$into/$app" ${theme:+--theme "$theme"}); then
      echo "::error title=Walks::the $app walk failed ($app/failed.png and failed.txt from a step, or $app/failed-ui.xml when the stage never saw the WebView laid out)"
      ok=no
    fi
  fi
  kill "$stub_pid" 2>/dev/null || true
  wait "$stub_pid" 2>/dev/null || true
  stub_pid=
  [ "$ok" = yes ]
}

# A phone's screen: 1080x1920 at 420 dpi, whatever the emulator image's own
# size (Snips Capture's comes out 320x640), so a walk's screens are sharp at
# the size a walkthrough draws them (promo-feature, WALK4). Set once, after
# the snips; the emulator is thrown away with the job.
adb shell wm size 1080x1920
adb shell wm density 420

# Every walk this script can make: its app, its sample, whether Snips
# Capture walks it, and, for a walk whose day starts elsewhere, the
# device's clock to start it at. A probe (clock-jump, C2425) moves the device's clock
# mid-walk and photographs no film, so it is walked only when named.
walk_table=(
  "jobs apps/www/tests/walk/jobs-week.json captured"
  # Rust Rounds walks the Monday the snips show (the snips' sample, #3476).
  "rust-rounds apps/mobile/snips/sample-routes.json captured"
  # Studio's Renders, the same Monday: an essay waiting for an oven, one in
  # line, down to Coming below the fold, then Run it again (#3476).
  "renders apps/mobile/snips/sample-routes.json captured"
  "hangul-topik apps/mobile/snips/sample-routes.json captured"
  # Clock's sample is page storage the walk seeds (#3937), with no routes.
  "clock apps/www/tests/walk/clock-morning.json captured"
  # Clock's time-jump probe: the same morning with an hour's My projects habit.
  "clock-jump apps/www/tests/walk/clock-projects.json probe"
  # Clock's whole day for the promo (C2428), from 06:30 that Monday (its
  # sample's `start`, held equal by packages/video-motion's walk.test.ts).
  "clock-day apps/www/tests/walk/clock-day.json probe 110206302026.00"
)

# wanted <app> <use>: whether this run walks it.
wanted() {
  if [ -z "${APK_WALKS:-}" ]; then
    [ "$2" = captured ]
    return
  fi
  case " $APK_WALKS " in
    *" $1 "*) return 0 ;;
    *) return 1 ;;
  esac
}

# A name in APK_WALKS no row has is a typo, not a walk to skip in silence.
for name in ${APK_WALKS:-}; do
  known=no
  for row in "${walk_table[@]}"; do
    if [ "${row%% *}" = "$name" ]; then known=yes; fi
  done
  if [ "$known" != yes ]; then
    echo "::error title=Walks::there is no APK walk named $name"
    exit 1
  fi
done

failed=0
for row in "${walk_table[@]}"; do
  read -r app sample use start <<< "$row"
  if wanted "$app" "$use"; then
    walk "$app" "$repo/$sample" "$walks" "" "${start:-}" || failed=1
  fi
done
if [ -n "$dark_walks" ]; then
  mkdir -p "$dark_walks"
  PORTFOLIO_RECORD_WALKS=0 walk jobs "$repo/apps/www/tests/walk/jobs-week.json" "$dark_walks" "$dark_theme" || failed=1
fi
exit "$failed"
