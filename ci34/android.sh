R=0
adb root; sleep 4; adb wait-for-device
adb shell setprop persist.sys.timezone Asia/Jakarta
adb shell setprop debug.publik.update http://127.0.0.1:8792
adb shell settings put secure show_ime_with_hard_keyboard 1
python3 -u ci34/run.py android "$RUNNER_TEMP/new.apk" android-new full new || R=1
python3 -u ci34/run.py android "$RUNNER_TEMP/old.apk" android-old full old || R=1
adb shell wm size 720x1280; adb shell wm density 320; sleep 3
python3 -u ci34/run.py android "$RUNNER_TEMP/new.apk" android-new-small short new || R=1
adb logcat -d | grep -E "AndroidRuntime|FATAL|ReactNativeJS" | tail -60 > "$RUNNER_TEMP/out/logcat.txt" || true
exit $R
