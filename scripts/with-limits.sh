#!/usr/bin/env bash
set -euo pipefail

# -----------------------------------
# Systemd resource limits (user scope)
# -----------------------------------
CPU_QUOTA="${CPU_QUOTA:-50%}"          # Max CPU usage
MEMORY_MAX="${MEMORY_MAX:-4G}"         # Max RAM
# TASKS_MAX="${TASKS_MAX:-15}"           # Max threads/processes
IO_WEIGHT="${IO_WEIGHT:-500}"          # IO weight (10-1000)
DESCRIPTION="${DESCRIPTION:-Scoped Build Process}"

# -----------------------------------
# Detect platform / CI
# -----------------------------------
if [ -n "${CI:-}" ] || [ "$(uname -s)" != "Linux" ]; then
  # On CI or non-Linux, just run the command
  exec "$@"
elif ! systemctl --user show-environment >/dev/null 2>&1; then
  # A Linux host with no user systemd (a container, a cloud session): systemd-run --user
  # fails there with "Failed to connect to bus", and the command would never run. Run it
  # without limits, and say so.
  echo "[with-limits] no user systemd here; running without resource limits" >&2
  exec "$@"
else
  # Run under systemd user scope with limits
  exec systemd-run --user --scope \
    --property=CPUQuota="$CPU_QUOTA" \
    --property=MemoryMax="$MEMORY_MAX" \
    --property=IOWeight="$IO_WEIGHT" \
    --property=Description="$DESCRIPTION" \
    "$@"
fi

