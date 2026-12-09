#!/usr/bin/env bash
# The APK's half of a snip bundle (SNIPS1, docs/snips.md), run by
# snips-capture.yml's `apk` job inside a booted emulator. It readies the
# screen, starts the stand-in home over https with a CA only this run
# trusts (COMPAT's rig, apps/mobile/compat), then takes each build in turn:
# installs it clean, pairs it through its own screen, and runs
# apps/www/tests/snips/apk.spec.ts for it.
#
#   bash apps/mobile/snips/capture-apk.sh <release-apk> <debug-apk> <snips-dir> [<walks-dir> [<dark-dir>]]
#
# The release APK first: the app as it ships, reached by its own taps. Then
# the debug APK (the same JavaScript, in a WebView Playwright opens) for
# every route by address. The bundle prefers the release picture of a
# screen. Sample data only: a fresh install whose one home is the stub on
# the runner, answering fixtures (compat/stub-routes.json, with the snips'
# sample, sample-routes.json, laid over them).
#
# What the run leaves for reading a failure (logcat, the stub's log, ui.mjs's
# errors, a picture of a Pair form that could not be driven) goes in
# <snips-dir>/logs, which the bundle job drops.
#
# With <walks-dir>, the APK's walks follow on the same screen
# (apps/mobile/walk/walk-apk.sh, WALK1): each with a stand-in home of its own,
# so this one stops first. A walk that fails is said, and the snips stand.
#
# With <dark-dir>, the landing's dark variant follows (C1925, #3792): the
# debug APK once more in Mochi Night, photographing only the routes the
# landing's show names (<dark-dir>/snips, apk.spec.ts's SNIPS_THEME), and the
# Jobs walk in Mochi Night (<dark-dir>/walks). A dark pass that fails is said
# as a warning: the landing then shows the light faces in both themes.
set -euo pipefail

release_apk=$1
debug_apk=$2
snips=$3
walks=${4:-}
dark=${5:-}
# The landing's dark variant's app theme.
dark_theme=mochi-night
# pair-ui.sh reads $here (COMPAT's directory) and $out (where logcat streams
# and ui.mjs's errors go).
here=$(cd "$(dirname "$0")/../compat" && pwd)
repo=$(cd "$here/../../.." && pwd)
out="$snips/logs"
mkdir -p "$snips" "$out"

# The screen: 1080x1920 at density 420 (APK_VIEWPORT; the bundle refuses
# another size, manifestOf), animations off, the status
# bar in demo mode (a fixed clock, full battery and signal, no
# notifications), and the device's clock at FROZEN_AT
# (apps/www/src/lib/snips), which the release build reads, its page being
# closed to the capture. A picture changes only when the app does.
adb shell wm size 1080x1920
adb shell wm density 420
size=$(adb shell wm size | tr -d '\r' | grep -oE "[0-9]+x[0-9]+" | tail -1 || true)
if [ "$size" != "1080x1920" ]; then
  echo "the emulator draws $size, not 1080x1920" >&2
  exit 1
fi
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$scale" 0
done

# The stand-in home's certificate and its CA, valid around the frozen date
# the device is set to below: minted valid from now, a device set to an
# earlier day refuses them.
certs=$(mktemp -d)
CERT_FROM=20261101000000Z CERT_TO=20261231000000Z bash "$here/make-certs.sh" "$certs"
# trust-ca.sh also leaves adb running as root, which setting the clock needs.
bash "$here/trust-ca.sh" "$certs/ca.pem" > "$out/trust-ca.log" 2>&1
adb shell settings put global auto_time 0
adb shell settings put global auto_time_zone 0
adb shell setprop persist.sys.timezone UTC
# FROZEN_AT (apps/www/src/lib/snips) as toybox `date` takes it; the release
# walk sets it again before each picture, and the certificates above cover it.
adb shell date 110209302026.00 > /dev/null
# Demo mode needs both switches on recent images, and its broadcast sent to
# SystemUI itself (proof run 44031477446 showed the real clock without).
adb shell settings put global sysui_demo_allowed 1
adb shell settings put global sysui_tuner_demo_on 1
demo() { adb shell am broadcast -a com.android.systemui.demo -p com.android.systemui -e command "$@" > /dev/null; }
demo enter
demo clock -e hhmm 0930
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4 -e mobile hide
demo notifications -e visible false
# What the status bar looks like now, for reading a run whose pictures show
# the real clock.
adb exec-out screencap -p > "$out/demo-mode.png" || true
# The base routes, and the snips' sample over them (sample-routes.json: a
# Monday's renders, takes and Rust Rounds weeks), so the screens show what
# they're for rather than their empty state.
node "$here/stub-home.mjs" --port 8787 --control 8788 \
  --routes "$here/stub-routes.json" \
  --routes "$repo/apps/mobile/snips/sample-routes.json" \
  --cert "$certs/home.pem" --key "$certs/home.key" > "$out/stub.log" 2>&1 &
stub_pid=$!
adb logcat -c
adb logcat > "$out/logcat.txt" 2>&1 &
logcat_pid=$!
trap 'kill "$stub_pid" "$logcat_pid" 2>/dev/null || true' EXIT
stub_up=no
for _ in $(seq 1 20); do
  if curl -sf http://127.0.0.1:8788/counts > /dev/null; then
    stub_up=yes
    break
  fi
  sleep 0.5
done
if [ "$stub_up" != yes ]; then
  echo "::error title=Snips::the stand-in home never answered (logs/stub.log)"
  exit 1
fi

# install, ui, hide_keyboard and pair_by_ui, after the screen is sized and
# logcat streams (native-log.sh reads both when sourced).
# shellcheck source=apps/mobile/compat/pair-ui.sh
source "$here/pair-ui.sh"

# A clean install of $2, paired through its own screen, then photographed,
# into $4 (the snips) in app theme $3 when given.
take() {
  local build=$1 apk=$2 theme=${3:-} into=${4:-$snips}
  if ! install "$apk"; then
    if [ -n "$theme" ]; then
      echo "::warning title=Snips::the $build-$theme pass's database never opened (logs/logcat.txt)"
    else
      echo "::error title=Snips::the $build APK's database never opened (logs/logcat.txt)"
    fi
    return 1
  fi
  if ! pair_by_ui; then
    local pass=$build${theme:+-$theme}
    adb exec-out screencap -p > "$out/pair-failed-$pass.png" || true
    if [ -n "$theme" ]; then
      echo "::warning title=Snips::the $pass pass's Pair form could not be driven (logs/ui-errors.txt, logs/pair-failed-$pass.png)"
    else
      echo "::error title=Snips::the $build APK's Pair form could not be driven (logs/ui-errors.txt, logs/pair-failed-$pass.png)"
    fi
    return 1
  fi
  (cd "$repo" && SNIPS_OUT="$into" SNIPS_APK_BUILD="$build" SNIPS_THEME="$theme" \
    pnpm --filter www exec playwright test tests/snips/apk.spec.ts --trace off)
}

take release "$release_apk"
take debug "$debug_apk"
if [ -n "$dark" ]; then
  take debug "$debug_apk" "$dark_theme" "$dark/snips" ||
    echo "::warning title=Snips::the dark pass of the landing's routes failed; the landing shows their light stills in both themes"
fi

if [ -n "$walks" ]; then
  kill "$stub_pid" 2>/dev/null || true
  wait "$stub_pid" 2>/dev/null || true
  bash "$repo/apps/mobile/walk/walk-apk.sh" "$debug_apk" "$walks" "$certs" \
    ${dark:+"$dark/walks" "$dark_theme"} ||
    echo "::warning title=Walks::a walk failed; the snips stand (the walks artifact has its failed.png)"
fi
