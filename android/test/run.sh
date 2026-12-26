#!/bin/bash
# Runs inside the emulator step of .github/workflows/android.yml.
adb wait-for-device; adb shell settings put secure immersive_mode_confirmations confirmed; adb shell settings put global hide_error_dialogs 1; adb shell settings put global window_animation_scale 0; adb shell settings put system accelerometer_rotation 0
sleep 20 # let the home screen settle
node tools/fake-provider/server.js > provider.log 2>&1 & S=$!
adb logcat -G 16M; adb logcat -v time > full.log 2>/dev/null &
adb install -r test.apk && node android/test/drive.js; OK=$?
# The published kind of build (same signing and settings) opens too.
adb uninstall com.joeeesmith.haloplay > /dev/null; adb logcat -c
adb install -r release-x86.apk && adb shell am start -n com.joeeesmith.haloplay/.MainActivity && sleep 12
adb exec-out screencap -p > shots/20-release.png; adb shell pidof com.joeeesmith.haloplay || { echo "FAIL the release build closed"; adb logcat -d -s AndroidRuntime:E; OK=1; }
if [ $OK != 0 ]; then echo "WHY: what the phone said about the app stopping"; grep -E "haloplay|webview" full.log | grep -v "signal stack" | grep -iE "kill|died|crash|fatal|anr|stop|lowmem|signal|backtrace|update" | tail -40 | sed 's/^/WHY: /'; grep -E "F/DEBUG|lowmemorykiller|FATAL" full.log | tail -40 | sed 's/^/WHY: /'; fi
kill $S; exit $OK
