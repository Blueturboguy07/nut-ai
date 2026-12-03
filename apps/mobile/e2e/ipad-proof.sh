#!/usr/bin/env bash
# App Store 1.4.1 proof (Dec 2026) on the iPad (mobile-build.yml, job
# ui-proof, device ipad). Nut AI is iPhone-only, so iPadOS runs it in a window,
# and Maestro cannot read that window's screen (run 47080396244: the view tree
# had the status bar only). So each screenshot starts the app on one screen:
# PUBLIK_PROOF_ROUTE (a route) and PUBLIK_PROOF_OPEN_SOURCE (a source the
# Sources page opens), read by CI test-hooks builds only (src/demo-profile.ts).
# Scrolling is a Maestro swipe by coordinates (e2e/ipad-scroll.yaml).
#
# Needs: UDID (the booted simulator, app installed and started once with the
# demo profile), RUNNER_TEMP, GITHUB_WORKSPACE, the fake publik on :8787.
set -uo pipefail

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

scroll_shots() {
  if ! maestro --device "$UDID" test -e NAME="$1" "$E2E/ipad-scroll.yaml" > "$OUT/maestro-$1.log" 2>&1; then
    echo "Maestro failed for $1:"
    tail -20 "$OUT/maestro-$1.log"
    fail=1
  fi
}

home_loaded 150 || fail=1
scroll_shots ipad-01-home
launch '/sources?for=home' ''
shot ipad-02-sources-from-home
launch '/sources?for=home' usda-fdc 25
shot ipad-03-source-opens-usda-fdc
launch '/progress' ''
scroll_shots ipad-04-progress
launch '/sources?for=progress' ''
shot ipad-05-sources-from-progress
launch '/profile' ''
scroll_shots ipad-06-profile
launch '/sources' ''
shot ipad-07-sources-all

echo "== app log lines"
grep -aE 'demo profile:|home load:' "$LOG" || true
ls -l "$OUT"
exit "$fail"
