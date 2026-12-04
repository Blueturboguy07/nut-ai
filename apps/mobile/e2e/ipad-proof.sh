#!/usr/bin/env bash
# App Store 1.4.1 proof (Dec 2026) on the iPad (mobile-build.yml, job
# ui-proof, device ipad). Nut AI is iPhone-only, so iPadOS runs it in a window,
# and Maestro cannot read that window's screen (run 47080396244: the view tree
# had the status bar only). So each screenshot starts the app on one screen:
# PUBLIK_PROOF_ROUTE (a route) and PUBLIK_PROOF_OPEN_SOURCE (a source the
# Sources page opens), read by CI test-hooks builds only (src/demo-profile.ts).
# Swipes are a Maestro flow by coordinates (e2e/ipad-swipe.yaml); this script
# takes every screenshot (xcrun simctl io).
#
# Needs: UDID (the booted simulator, app installed and started once with the
# demo profile), APP (the .app), RUNNER_TEMP, GITHUB_WORKSPACE, the fake
# publik on :8787.
set -uo pipefail

# The first start of Maestro's iOS driver can be slow on a CI runner.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000

OUT="$RUNNER_TEMP/proof"
LOG="$OUT/app-console.log"
E2E="$GITHUB_WORKSPACE/apps/mobile/e2e"
API=http://127.0.0.1:8787/api/v1
fail=0
cd "$OUT"

# The first start writes the demo profile, then Home reads its goal.
home_loaded() {
  for _ in $(seq 1 "$1"); do
    grep -aqE 'home load: goal [0-9]' "$LOG" && return 0
    sleep 2
  done
  echo "Home did not load: no 'home load: goal' line in app-console.log"
  return 1
}

# Start the app on one screen: $1 route ('' for Home), $2 source id, $3 seconds.
launch() {
  SIMCTL_CHILD_PUBLIK_API_BASE_URL=$API SIMCTL_CHILD_PUBLIK_DEMO_PROFILE=1 SIMCTL_CHILD_OS_ACTIVITY_DT_MODE=1 \
    SIMCTL_CHILD_PUBLIK_PROOF_ROUTE="$1" SIMCTL_CHILD_PUBLIK_PROOF_OPEN_SOURCE="$2" \
    nohup xcrun simctl launch --console-pty --terminate-running-process "$UDID" com.nutai.app >> "$LOG" 2>&1 &
  sleep "${3:-12}"
}

shot() {
  if xcrun simctl io "$UDID" screenshot "$OUT/$1.png" > /dev/null 2>&1; then
    echo "screenshot $1.png"
  else
    echo "no screenshot $1"
    fail=1
  fi
}

# A Maestro flow, tried twice (run 47211678577: the first start of its iOS
# driver timed out once, and one flow stopped after its first screenshot).
maestro_flow() {
  local flow=$1 name=$2
  for attempt in 1 2; do
    if maestro --device "$UDID" test -e NAME="$name" "$E2E/$flow" > "$OUT/maestro-$name-$attempt.log" 2>&1; then
      return 0
    fi
    echo "Maestro $flow failed for $name (attempt $attempt):"
    grep -vE '^[[:space:]]+at ' "$OUT/maestro-$name-$attempt.log" | tail -8
  done
  fail=1
  return 1
}

# After each swipe up, a screenshot: $1 name, $2 number of swipes.
swipe_shots() {
  for k in $(seq 1 "$2"); do
    maestro_flow ipad-swipe.yaml "$1-$k" && shot "$1-$k"
  done
}

# Each other screen: a fresh install, started on that screen. A second start
# shows the gate's plan screen, and Maestro's tap on its button did not pass it
# on the iPad (run 47232027748); a fresh install has no age yet, so the gate
# does not ask (as on the first start above).
fresh() {
  local before
  before=$(grep -ac 'demo profile: seeded' "$LOG")
  xcrun simctl terminate "$UDID" com.nutai.app > /dev/null 2>&1 || true
  xcrun simctl uninstall "$UDID" com.nutai.app
  xcrun simctl install "$UDID" "$APP"
  launch "$1" "$2" 2
  for _ in $(seq 1 90); do
    [ "$(grep -ac 'demo profile: seeded' "$LOG")" -gt "$before" ] && break
    sleep 2
  done
  sleep "${3:-10}"
}

# 1. The first start (job step before): the demo profile, then Home.
home_loaded 150 || fail=1
sleep 5
shot ipad-01-home-0
swipe_shots ipad-01-home 2

# 2. Each other screen from a fresh install.
fresh '/sources?for=home' ''
shot ipad-02-sources-from-home
fresh '/sources?for=home' usda-fdc 25
shot ipad-03-source-opens-usda-fdc
fresh '/progress' ''
shot ipad-04-progress-0
# BMI and the Sources link are lower down (run 47251541336: 2 swipes did not reach them).
swipe_shots ipad-04-progress 6
fresh '/sources?for=progress' ''
shot ipad-05-sources-from-progress
fresh '/profile' ''
shot ipad-06-profile-0
swipe_shots ipad-06-profile 3
fresh '/sources' ''
shot ipad-07-sources-all

echo "== app log lines"
grep -aE 'demo profile:|home load:' "$LOG" || true
ls -l "$OUT"
exit "$fail"
