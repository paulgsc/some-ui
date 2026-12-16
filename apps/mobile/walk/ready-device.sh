#!/usr/bin/env bash
# Readies a booted emulator for photographs of the app on sample data:
# Snips Capture's (apps/mobile/snips/capture-apk.sh) and APK Walk Probe's
# (walk-probe.sh). It sizes the screen, turns animations off, mints the
# stand-in home's certificates into <certs-dir> under a CA only this
# emulator trusts (COMPAT's rig, apps/mobile/compat), stops the device
# setting its own clock and zone, sets the clock at FROZEN_AT
# (apps/www/src/lib/snips) in UTC, and, unless --real-clock, puts the status
# bar in demo mode (a fixed 09:30, full battery and signal, no
# notifications).
#
#   bash apps/mobile/walk/ready-device.sh <certs-dir> <logs-dir> [--real-clock]
#
# --real-clock leaves the status bar's own clock showing, for a probe whose
# pictures must say what the device's clock reads (C2426).
set -euo pipefail

certs=$1
out=$2
status_clock=${3:-}
here=$(cd "$(dirname "$0")/../compat" && pwd)
mkdir -p "$certs" "$out"

# The screen: 1080x1920 at density 420 (APK_VIEWPORT; the bundle refuses
# another size, manifestOf), animations off, and the device's clock at
# FROZEN_AT, which the release build reads, its page being closed to the
# capture. A picture changes only when the app does.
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
CERT_FROM=20261101000000Z CERT_TO=20261231000000Z bash "$here/make-certs.sh" "$certs"
# trust-ca.sh also leaves adb running as root, which setting the clock needs.
bash "$here/trust-ca.sh" "$certs/ca.pem" > "$out/trust-ca.log" 2>&1
adb shell settings put global auto_time 0
adb shell settings put global auto_time_zone 0
adb shell setprop persist.sys.timezone UTC
# FROZEN_AT (apps/www/src/lib/snips) as toybox `date` takes it; the release
# walk sets it again before each picture, and the certificates above cover it.
adb shell date 110209302026.00 > /dev/null
if [ "$status_clock" = --real-clock ]; then
  adb exec-out screencap -p > "$out/status-bar.png" || true
  exit 0
fi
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
