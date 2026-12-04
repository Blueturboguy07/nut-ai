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
# Needs: UDID (the booted simulator, app installed), APP (the .app), RUNNER_TEMP, GITHUB_WORKSPACE, the fake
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

# The Vision text reader (e2e/find-text.swift) finds a row on a screenshot.
FIND="$RUNNER_TEMP/find-text"
swiftc -O -o "$FIND" "$E2E/find-text.swift" || { echo "find-text did not build"; fail=1; }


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
  local flow=$1 name=$2 point=${3:-50%,50%}
  for attempt in 1 2; do
    if maestro --device "$UDID" test -e NAME="$name" -e POINT="$point" "$E2E/$flow" > "$OUT/maestro-$name-$attempt.log" 2>&1; then
      return 0
    fi
    echo "Maestro $flow failed for $name (attempt $attempt):"
    grep -vE '^[[:space:]]+at ' "$OUT/maestro-$name-$attempt.log" | tail -8
  done
  fail=1
  return 1
}

# After each swipe up, a screenshot: $1 name, $2 number of swipes, $3 the flow.
swipe_shots() {
  for k in $(seq 1 "$2"); do
    maestro_flow "${3:-ipad-swipe.yaml}" "$1-$k" && shot "$1-$k"
  done
}

# Where a line of text is on a screenshot: $1 name, $2 text ("=Text": the
# whole line). Prints "x%,y%"; fails if the line is not there.
text_at() {
  [ -x "$FIND" ] && "$FIND" "$OUT/$1.png" "$2"
}

# A tap by coordinates, then a screenshot: $1 "x%,y%", $2 name, $3 seconds.
tap_shot() {
  maestro_flow ipad-tap.yaml "$2" "$1" && sleep "${3:-5}"
  shot "$2"
}

# The fake publik again, with another wallet fixture: $1 plan or prepaid.
# The Cancel plan row reads GET /wallet again at each tap (profile.tsx cancelPlan).
fake_publik() {
  pkill -f 'fake-publik.mjs' > /dev/null 2>&1 || true
  sleep 1
  nohup node "$GITHUB_WORKSPACE/apps/mobile/scripts/fake-publik.mjs" 8787 "$1" >> "$OUT/fake-publik.log" 2>&1 &
  for _ in $(seq 1 30); do
    curl -sf -o /dev/null "$API/wallet" && return 0
    sleep 1
  done
  echo "The fake publik ($1) did not start"
  fail=1
  return 1
}

# The pixels of the page area (no status bar) of a screenshot, as a checksum.
page_sum() {
  sips -s format bmp -c 1000 1200 --cropOffset 400 200 "$OUT/$1.png" --out "$OUT/crop.bmp" > /dev/null 2>&1
  md5 -q "$OUT/crop.bmp"
}

# Each other screen: a fresh install, started on that screen. A second start
# shows the gate's plan screen, and Maestro's tap on its button did not pass it
# on the iPad (run 47232027748); a fresh install has no age yet, so the gate
# does not ask (as on the first start above).
#
# The seed runs after the gate. On a slow simulator the gate's first call to
# the fake publik can pass its 15 s limit: the gate then shows "publik is not
# reachable" and Retry, and no seed line comes (run 47260827388, first start:
# the JS started 12 s after the process). So with no seed line, one more try.
fresh() {
  local before seeded
  for attempt in 1 2; do
    before=$(grep -ac 'demo profile: seeded' "$LOG")
    xcrun simctl terminate "$UDID" com.nutai.app > /dev/null 2>&1 || true
    xcrun simctl uninstall "$UDID" com.nutai.app
    xcrun simctl install "$UDID" "$APP"
    launch "$1" "$2" 2
    seeded=0
    for _ in $(seq 1 60); do
      if [ "$(grep -ac 'demo profile: seeded' "$LOG")" -gt "$before" ]; then seeded=1; break; fi
      sleep 2
    done
    if [ "$seeded" = 1 ]; then
      sleep "${3:-10}"
      return 0
    fi
    echo "No demo profile line for '$1' (attempt $attempt)"
    shot "no-seed-$attempt-$(echo "$1" | tr -c 'a-z0-9\n' '-')"
  done
  fail=1
  return 1
}

# 1. Home, from a fresh install too (the first start in the job step before
# can stop at the gate on a slow simulator, see fresh above).
fresh '' ''
shot ipad-01-home

# 2. Each other screen from a fresh install.
fresh '/sources?for=home' ''
shot ipad-02-sources-from-home
# The Sources page opens the source as it appears, and the in-app browser
# did not always come up (run 47260827388): then the page area is the same
# as in ipad-02, so try again (at most 3 starts).
for try in 1 2 3; do
  fresh '/sources?for=home' usda-fdc 25
  shot ipad-03-source-opens-usda-fdc
  [ "$(page_sum ipad-03-source-opens-usda-fdc)" != "$(page_sum ipad-02-sources-from-home)" ] && break
  echo "The source did not open (try $try)"
  [ "$try" = 3 ] && fail=1
done
fresh '/progress' ''
shot ipad-04-progress-0
# BMI and its Sources link are at the end of Progress.
swipe_shots ipad-04-progress 4 ipad-swipe-long.yaml
fresh '/sources?for=progress' ''
shot ipad-05-sources-from-progress
fresh '/profile' ''
shot ipad-06-profile-0
# Long swipes until the Cancel plan row is well on screen, above the tab bar
# (run 47325857531: 3 short swipes stopped one row above it).
row=""
for k in 1 2 3 4 5 6; do
  maestro_flow ipad-swipe-long.yaml "ipad-06-profile-$k" || continue
  shot "ipad-06-profile-$k"
  at=$(text_at "ipad-06-profile-$k" "=Cancel plan") || continue
  y=${at#*,}
  y=${y%\%}
  echo "Cancel plan row at $at"
  if [ "$y" -ge 15 ] && [ "$y" -le 72 ]; then
    row=$at
    cp "$OUT/ipad-06-profile-$k.png" "$OUT/ipad-06-profile-cancel-plan-row.png"
    break
  fi
done
if [ -z "$row" ]; then
  echo "The Cancel plan row did not come on screen"
  fail=1
else
  # A tap with no plan (prepaid wallet): the "No plan to cancel" message.
  fake_publik prepaid
  for try in 1 2; do
    tap_shot "$row" ipad-10-cancel-plan-tap-no-plan 6
    text_at ipad-10-cancel-plan-tap-no-plan "No plan to cancel" > /dev/null && break
    echo "No 'No plan to cancel' message (try $try)"
    [ "$try" = 2 ] && fail=1
  done
  ok=$(text_at ipad-10-cancel-plan-tap-no-plan "=OK") && tap_shot "$ok" ipad-10b-message-closed 3
  # A tap with a plan (plan wallet): the cancel link in the in-app browser.
  fake_publik plan
  for try in 1 2; do
    tap_shot "$row" ipad-11-cancel-plan-tap-with-plan 15
    [ "$(page_sum ipad-11-cancel-plan-tap-with-plan)" != "$(page_sum ipad-06-profile-cancel-plan-row)" ] && break
    echo "The cancel link did not open (try $try)"
    [ "$try" = 2 ] && fail=1
  done
fi
fresh '/sources' ''
shot ipad-07-sources-all
# Two more screens whose Sources link shows with no swipe.
fresh '/log-weight' ''
shot ipad-08-log-weight-sources-link
fresh '/edit-goals' ''
shot ipad-09-edit-goals-sources-link
rm -f "$OUT/crop.bmp"

echo "== app log lines"
grep -aE 'demo profile:|home load:' "$LOG" || true
ls -l "$OUT"
exit "$fail"
