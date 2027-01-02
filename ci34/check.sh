adb root; sleep 4; adb wait-for-device
# A slow runner shows "Pixel Launcher isn't responding" over the app: no such window in this test.
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure anr_show_background 0
sleep 45
adb shell am force-stop com.google.android.apps.nexuslauncher
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null
adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp"
adb shell setprop persist.sys.timezone Asia/Jakarta
adb shell setprop debug.publik.update http://127.0.0.1:8792
adb shell settings put secure show_ime_with_hard_keyboard 1
R=0
python3 -u ci34/check.py "$RUNNER_TEMP/old.apk" "$RUNNER_TEMP/new.apk" || R=1
adb logcat -d | grep -E "AndroidRuntime|FATAL|ReactNativeJS" | tail -60 > "$RUNNER_TEMP/out/logcat.txt" || true
exit $R
