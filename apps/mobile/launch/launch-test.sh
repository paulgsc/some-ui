#!/usr/bin/env bash
# The release APK's launch test, run by mobile-apk.yml's `launch` job inside a
# booted emulator (reactivecircus/android-emulator-runner): install it, start
# it from the plain icon, let it settle and drag down there, enter each wing
# by its own icon and drag down there, press back in one, then drive it with
# a short seeded monkey run.
#
#   bash apps/mobile/launch/launch-test.sh <apk> [<out-dir>]
#
# Fails on what a person would see as "the app is broken": the process gone
# after launch, a Java crash, or an ANR, in the app's own process; and on a
# monkey run that did not finish, which would otherwise pass having driven
# nothing. <out-dir> gets two screenshots, the monkey log and logcat, which
# the job uploads.
#
# It also fails when the app's database did not open, which does not crash:
# the app's native log (tag "SomeUI", NativeLogPlugin.java) must say "device
# storage: opened" and carry no "foreign-failure [device storage]" line.
# Other reported failures (no speech recognizer, say) are listed, not failed.
#
# The wings: the plain icon (.MainActivity) must log "wing entered: foyer" on
# its cold start, and each wing's icon (every other LAUNCHER entry the
# installed package has, read from the package manager rather than a list kept
# here) "wing entered: <id>", where the alias is .Wing<Id>; both are
# MainActivity's own lines under the same tag. At the foyer and at each wing's
# root a drag down from near the top of the page must check again (PULL5, epic
# #2456): the page's pull writes a "pull checked: <how>" line in the same log
# for each check that ends on the page that asked (lib/pull-refresh's `note`
# port), so a gesture the WebView or a scroller ate fails here, since no test
# elsewhere drags a real WebView. A drag the wing's own navigation interrupted
# is tried once more. How the check ended (read, offline, unread, stopped) is
# listed, not failed: the emulator has no home to read. `pull_at` counts a
# stopped pull as checked too, though nothing here taps Not now. Back pressed
# at a wing's root, entered by its icon, must leave the app: MainActivity's
# back handling is reached by nothing else, since the monkey run below never
# presses back. The launcher shortcut, on the running app, must log its entry
# too.
#
# LT1 (promise, #3613): under `-gpu swangle_indirect`, the emulator survives
# drawing every page this test opens. Family: those pages (the foyer, each
# wing's root, the New idea page, what the seeded monkey reaches) on the
# emulators that run this test: mobile-apk.yml's launch job, and each
# android-compat.yml level (apps/mobile/compat/run-level.sh). Under
# swiftshader_indirect the emulator's process ended as the Cast wing
# painted its host drawings. Proof: this test, on every push to main and
# on each compat dispatch, fails when the emulator goes away and names the
# step it was on (`gone`). Tolerance: none.
#
# LT2 (promise, #3845): at the foyer and at each wing's root, entered by its
# icon, a drag down from near the top of the page checks again: nothing the
# app brings up unbidden covers the page as it opens. Family: every wing the
# installed package lists, entered cold on a fresh install or from another
# wing; Clock's Now face with its gap deck due as it opens (never shown on a
# fresh install, or its moment passed while the app was away). Proof: the
# drag at each root here, on every push to main; and for Clock's deck, before
# a PR merges, `settledOnOpen` in deck.test.ts and ClockNow in now.test.tsx
# (LT2): a deck due as Clock opens waits `policy.deck.settleMinutes` (C2204).
# Tolerance: none.
#
# What it cannot see is a WebView that starts and stays blank: that does not
# crash. Only the screenshot shows the page rendered. Two signals that looked
# like they would were tried on the first run (2026-09-30) and read nothing:
# `uiautomator dump` exposes no WebView text, and Capacitor forwards console
# output to logcat only in debug builds (`loggingBehavior` defaults to
# "debug"), so a release build's console errors never reach it. The native
# log does.
#
# logcat is streamed, not dumped at the end: the emulator's 2 MB ring buffer
# fills with system noise in seconds, and a dump after the monkey run no
# longer held the app's first lines.
#
# Each step is written to the step summary and to steps.txt before it runs,
# so a run whose emulator goes away mid-step still names the step: on
# 2026-11-27 (#3613) the emulator died during a drag, adb exited 255, and
# `set -e` ended the script before it wrote a line. A run that ends before
# its verdict also records why the device went (`gone`, below). Before each
# drag, the device's busiest processes go to top-<where>.txt.
#
# The order is fixed, so two runs of one APK take the same steps: a drag at
# the foyer first, the first drag after boot with no wing involved, then
# the wings by alias name, Z to A (Cast last today, #3613).
#
# It is one script rather than the action's `script:` input because that
# input runs each line as its own shell, so no variable or `if` spans lines.
set -euo pipefail

apk=$1
out=${2:-launch-out}
pkg=dev.paulgsc.someui
mkdir -p "$out"
summary=${GITHUB_STEP_SUMMARY:-/dev/null}
failures=()
finished=""
current=""

{
  echo "## Launch test"
  echo
  echo "Steps, each written before it ran:"
  echo
} >> "$summary"
: > "$out/steps.txt"
step() {
  local at
  at=$(date -u +%T)
  current=$1
  echo "[launch $at] $1"
  echo "$at $1" >> "$out/steps.txt"
  echo "1. \`$at\` $1" >> "$summary"
}

# A run that ends before its verdict (adb gone under `set -e`, most often):
# the step it was on, whether adb still sees the device, and what the host
# says of the emulator's process and of memory, since the emulator's own
# log said nothing on #3613.
gone() {
  local code=$?
  [ -n "$finished" ] && return
  kill "${logcat_pid:-}" 2>/dev/null || true
  local state
  state=$(timeout 10 adb get-state 2>&1 | tr -d '\r' || true)
  {
    pgrep -af "qemu-system" || echo "no emulator process"
    echo
    free -m || true
  } > "$out/host.txt" 2>&1
  local dmesg="" killed=""
  if command -v sudo > /dev/null && sudo -n true 2> /dev/null; then
    dmesg=$(sudo -n dmesg -T 2>&1 || true)
    echo "$dmesg" | tail -n 60 > "$out/host-dmesg.txt"
    killed=$(echo "$dmesg" | grep -iE "out of memory|oom-kill|killed process" | tail -3 || true)
  fi
  {
    echo
    echo "- ❌ The test stopped (exit $code) during: **${current:-before its first step}**."
    echo "- adb's view of the device afterwards: \`${state:-nothing}\`."
    if pgrep -f "qemu-system" > /dev/null; then
      echo "- The emulator's process was still running on the host."
    else
      echo "- The emulator's process was gone from the host."
    fi
    if [ -n "$killed" ]; then
      echo "- The host's kernel log names a kill for memory:"
      while IFS= read -r line; do echo "  - $line"; done <<< "$killed"
    elif [ -n "$dmesg" ]; then
      echo "- The host's kernel log names no kill for memory (host-dmesg.txt)."
    fi
    for f in "${failures[@]}"; do echo "- ❌ Before that: $f"; done
    echo
    echo "steps.txt, host.txt, the \`top-<where>.txt\` files and logcat.txt are in the run's artifact."
  } >> "$summary"
  echo "::error title=Launch test::the test stopped during: ${current:-before its first step} (exit $code); see the step summary"
}
trap gone EXIT

adb logcat -c
adb logcat > "$out/logcat.txt" 2>&1 &
logcat_pid=$!
step "install the release APK"
adb install -r "$apk"
# The plain icon by name: monkey's LAUNCHER start would pick at random among
# the app's several launcher entries.
step "start the app from the plain icon"
adb shell am start -W -n "$pkg/.MainActivity" > /dev/null

# Up to 60 s for the process, then 20 s for the WebView to load the bundle
# and the device backend to open its database.
pid=""
for _ in $(seq 1 60); do
  pid=$(adb shell pidof "$pkg" | tr -d '\r' || true)
  [ -n "$pid" ] && break
  sleep 1
done
if [ -z "$pid" ]; then
  failures+=("the app's process never started")
else
  sleep 20
  if [ -z "$(adb shell pidof "$pkg" | tr -d '\r' || true)" ]; then
    failures+=("the app's process was gone 20 s after launch")
  fi
fi
adb exec-out screencap -p > "$out/launched.png" || true

# native_line, native_count, last_pull_end, pull_down and $PULL_CHECKED.
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=apps/mobile/launch/native-log.sh
source "$here/native-log.sh"
pulls=()

# A drag down at the page on screen, $1 naming where: up to 30 s for the
# check's end, twice. Its own deadline is 20 s (CHECK_MS), and a drag the
# wing's navigation landed on ends silently.
pull_at() {
  local where=$1 pulled="" before attempt
  step "note the busiest processes before the drag at the $where page"
  timeout 20 adb shell top -b -n 1 -m 10 > "$out/top-$where.txt" 2>&1 || true
  for attempt in 1 2; do
    before=$(native_count "$PULL_CHECKED")
    step "drag down at the $where page (try $attempt)"
    pull_down
    for _ in $(seq 1 30); do
      if [ "$(native_count "$PULL_CHECKED")" -gt "$before" ]; then
        pulled=$(last_pull_end)
        break 2
      fi
      sleep 1
    done
  done
  if [ -z "$pulled" ]; then
    failures+=("a drag down at the $where page never checked again, twice: no \"pull checked\" line (logcat.txt)")
  else
    pulls+=("$where:$pulled")
  fi
}

if [ -n "$pid" ] && ! native_line "wing entered: foyer"; then
  failures+=("the plain icon's cold start logged no \"wing entered: foyer\" (logcat.txt)")
fi
[ -z "$pid" ] || pull_at foyer

# Each wing's icon, on the running app: a warm entry, which www answers with
# a navigation to the wing's root rather than a reload.
step "list the wings' launcher icons"
aliases=$(adb shell cmd package query-activities --brief \
  -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$pkg" \
  | tr -d '\r' | grep -oE "$pkg/[A-Za-z0-9_.]+" | grep -v '\.MainActivity$' \
  | sort -r || true)
if [ -z "$aliases" ]; then
  failures+=("the installed package has no launcher entry besides .MainActivity: no wing icons")
fi
wings=()
for component in $aliases; do
  alias=${component##*.}
  id=$(echo "${alias#Wing}" | tr '[:upper:]' '[:lower:]')
  wings+=("$id")
  step "enter the $id wing by its icon"
  adb shell am start -W -n "$component" > /dev/null
  if ! native_line "wing entered: $id"; then
    failures+=("$alias logged no \"wing entered: $id\" (logcat.txt)")
  fi
  sleep 2
  adb exec-out screencap -p > "$out/wing-$id.png" || true
  # Only on a running app: a wing that was never entered already failed.
  [ -n "$pid" ] || continue
  pull_at "$id"
done

# Back at a wing's root, entered by its icon, leaves the app: no app activity
# is resumed afterwards (mResumedActivity, ResumedActivity, topResumedActivity,
# as the platform version spells it; not mLastResumedActivity). The last wing
# entered is still on screen, at its root.
back_left=""
if [ ${#wings[@]} -gt 0 ]; then
  step "press back at the ${wings[-1]} wing's root"
  adb shell input keyevent 4
  sleep 2
  if adb shell dumpsys activity activities | tr -d '\r' \
    | grep -E "(^|[^A-Za-z])(m|top)?ResumedActivity[:=]" | grep -q "$pkg/"; then
    failures+=("back at the ${wings[-1]} wing's root, entered by its icon, did not leave the app")
  else
    back_left=yes
  fi
fi
# The launcher shortcut (res/xml/shortcuts.xml) on the running app: its
# fixed action opens its page, which MainActivity logs as an entry.
step "open the New idea shortcut"
adb shell am start -W -a dev.paulgsc.someui.NEW_IDEA -n "$pkg/.MainActivity" > /dev/null
if ! native_line "wing entered: shortcut /journal/idea"; then
  failures+=("the New idea shortcut logged no \"wing entered: shortcut /journal/idea\" (logcat.txt)")
fi
# The plain icon on the running app resumes it, which brings it back for the
# monkey run.
step "resume the app from the plain icon"
adb shell am start -W -n "$pkg/.MainActivity" > /dev/null

# A short random walk inside the app. System keys are off so it does not
# leave for the home screen; the seed keeps a failure reproducible.
step "drive the app with a seeded monkey run"
# --ignore-timeouts keeps the walk going past any ANR, the app's included:
# on 2026-11-27 (#3613, android-compat run 46073041905) system_server's IME
# switcher timed out under load and aborted the walk at event 160 of 300,
# with the app fine. An ANR in the app is caught instead by monkey.txt's
# "// NOT RESPONDING: <pkg>" and logcat's "ANR in <pkg>", below; the walk
# is bounded at 10 minutes so a hung app still reaches those checks.
timeout 600 adb shell monkey -p "$pkg" --pct-syskeys 0 --ignore-timeouts --throttle 250 -s 42 -v 300 \
  > "$out/monkey.txt" 2>&1 || true
adb exec-out screencap -p > "$out/after-monkey.png" || true
kill "$logcat_pid" 2>/dev/null || true
wait "$logcat_pid" || true
step "read the logs"

if ! grep -q "// Monkey finished" "$out/monkey.txt"; then
  failures+=("the monkey run did not finish (monkey.txt)")
fi
if grep -q "// CRASH: $pkg" "$out/monkey.txt"; then
  failures+=("monkey saw a crash (monkey.txt)")
fi
if grep -q "// NOT RESPONDING: $pkg" "$out/monkey.txt"; then
  failures+=("monkey saw an ANR (monkey.txt)")
fi
if grep -A2 "FATAL EXCEPTION" "$out/logcat.txt" | grep -q "Process: $pkg"; then
  failures+=("a Java crash in $pkg (logcat.txt, FATAL EXCEPTION)")
fi
if grep -q "ANR in $pkg" "$out/logcat.txt"; then
  failures+=("an ANR in $pkg (logcat.txt)")
fi

# The app's own log (apps/www src/lib/native-log): its database, and what
# it reported failing.
grep -E "\bSomeUI\b" "$out/logcat.txt" > "$out/native-log.txt" || true
if grep -q "foreign-failure \[device storage\]" "$out/native-log.txt"; then
  failures+=("the app's database reported a failure: $(grep -m1 "foreign-failure \[device storage\]" "$out/native-log.txt" | sed 's/.*foreign-failure/foreign-failure/') (native-log.txt)")
fi
if ! grep -q "device storage: opened" "$out/native-log.txt"; then
  failures+=("the app's database never opened: no \"device storage: opened\" in its native log (native-log.txt)")
fi
reported=$(grep -c "foreign-failure" "$out/native-log.txt" || true)

events=$(grep -oE "Events injected: [0-9]+" "$out/monkey.txt" | grep -oE "[0-9]+$" || echo 0)

finished=yes
{
  echo
  echo "- Release APK: \`$(basename "$apk")\`, installed and started on the emulator."
  echo "- Wings entered by their icons: **${wings[*]:-none}**$([ -n "$back_left" ] && echo "; back at the last one's root left the app")."
  echo "- A drag down at the foyer and at each wing's root checked again: **${pulls[*]:-none}** (how each check ended; the emulator has no home)."
  echo "- Monkey events injected: **$events**."
  echo "- Failures the app reported to its native log: **$reported** (native-log.txt)."
  grep -o "foreign-failure.*" "$out/native-log.txt" | sort | uniq -c | head -5 | sed 's/^ */  - /' || true
  if [ ${#failures[@]} -eq 0 ]; then
    echo "- No crash, ANR or dead process, and the database opened."
  else
    for f in "${failures[@]}"; do echo "- ❌ $f"; done
  fi
  echo
  echo "Whether the page rendered shows only in \`launched.png\` and the \`wing-<id>.png\` screenshots (a blank WebView does not crash). It, \`after-monkey.png\`, monkey.txt and logcat.txt are in the \`mobile-launch-<sha>\` artifact."
} >> "$summary"

for f in "${failures[@]}"; do echo "::error title=Launch test::$f"; done
[ ${#failures[@]} -eq 0 ]
