#!/usr/bin/env bash
# CBT1's host dimension (#3959, #3970): every wait on Android's permission
# question ends in words on a real Android. Run by mobile-apk.yml's launch
# step after launch-test.sh, with the debug APK and its test APK installed:
#
#   bash apps/mobile/launch/permission-ask.sh [<out-dir>]
#
# The debug build is not what the phone installs: R8 never runs on it, so a
# pass here says nothing of what R8 left in the release (CBT3, #4118). The
# review's permission-reads check reads that (apps/mobile/review).
#
# Nearby devices is revoked and its flags cleared first, so the test
# (PermissionAskTest, androidTest) starts from a question Android will put
# up, whatever the release run's monkey answered. Revoking ends the app's
# process, so it happens here, before the test starts it. On a failure the
# app's native log (tag SomeUI) is kept as permission-ask-log.txt.
set -euo pipefail

out=${1:-launch-out}
pkg=dev.paulgsc.someui
mkdir -p "$out"

adb shell pm revoke "$pkg" android.permission.BLUETOOTH_CONNECT || true
adb shell pm clear-permission-flags "$pkg" android.permission.BLUETOOTH_CONNECT user-set user-fixed || true

adb logcat -c
adb logcat -s SomeUI > "$out/permission-ask-log.txt" 2>&1 &
log_pid=$!
adb shell am instrument -w -r -e class dev.paulgsc.someui.PermissionAskTest \
  "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tee "$out/permission-ask-test.txt" || true
kill "$log_pid" 2> /dev/null || true

if grep -q 'OK (1 test)' "$out/permission-ask-test.txt"; then
  rm -f "$out/permission-ask-log.txt"
  echo "- Every permission ask ended in words: Don't allow, Allow, and the car's Choose." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit 0
fi
{
  echo "- ❌ A permission ask did not end in words (permission-ask-test.txt, permission-ask-log.txt):"
  grep -m3 -E 'AssertionError|waited|no Turn on|no Choose|put no question' "$out/permission-ask-test.txt" | sed 's/^/  - /' || true
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
echo "::error title=Permission ask test::a permission ask did not end in words; see permission-ask-test.txt and permission-ask-log.txt"
exit 1
