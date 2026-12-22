#!/usr/bin/env bash
# End-to-end test on an Android emulator. Usage: device-test.sh path/to/app.apk
# Writes device-report/summary.md plus screenshots, and exits non-zero if a
# must-pass check fails.
set -u
APK="$1"
PKG=com.focuslauncher
MAIN="$PKG/$PKG.MainActivity"
OUT=device-report
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
SUMMARY="$OUT/summary.md"
: > "$SUMMARY"
FAILS=0

log() { echo "$@" | tee -a "$SUMMARY"; }
ok() { log "- PASS: $*"; }
bad() { log "- FAIL: $*"; FAILS=$((FAILS + 1)); }
info() { log "- info: $*"; }
ms() { date +%s%3N; }
sh_() { adb shell "$@" 2>/dev/null | tr -d '\r'; }

focus() { sh_ dumpsys window windows | grep -E 'mCurrentFocus|mFocusedApp' | tr '\n' ' '; }

# wait_focus PATTERN TIMEOUT_MS -> echoes elapsed ms, returns 1 on timeout
wait_focus() {
  local pat="$1" to="${2:-5000}" t0
  t0=$(ms)
  while true; do
    if focus | grep -q "$pat"; then echo $(( $(ms) - t0 )); return 0; fi
    if (( $(ms) - t0 > to )); then echo -1; return 1; fi
    sleep 0.1
  done
}

dump() {
  local i
  for i in 1 2 3 4; do
    if adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; then
      adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null
      grep -q '<node' "$OUT/ui.xml" && return 0
    fi
    sleep 0.7
  done
  return 1
}
xy() { python3 "$DIR/find_node.py" "$OUT/ui.xml" "$1" "${2:-first}"; }
has() { dump && xy "$1" "${2:-first}" >/dev/null; }
tap_text() { local p; p=$(xy "$1" "${2:-first}") || return 1; adb shell input tap $p; }
shot() { adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null; }
home_key() { adb shell input keyevent KEYCODE_HOME; }
wait_ready() { # wait for the FocusPerf ready log line, echo ms
  local to="${1:-20000}" t0
  t0=$(ms)
  while true; do
    if adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q ready; then echo $(( $(ms) - t0 )); return 0; fi
    if (( $(ms) - t0 > to )); then echo -1; return 1; fi
    sleep 0.1
  done
}

log "# Focus launcher device test"
log ""
log "Device: $(sh_ getprop ro.product.model), Android $(sh_ getprop ro.build.version.release), $(sh_ wm size | tail -1)"
log ""

# ---- setup ---------------------------------------------------------------
adb root >/dev/null 2>&1; sleep 3; adb wait-for-device
sh_ locksettings set-disabled true >/dev/null
sh_ settings put system screen_off_timeout 1800000
sh_ svc power stayon true
adb install -r -g "$APK" >/dev/null || { bad "install"; exit 1; }
ok "installed"

# Pick two real apps on this image: A is opened, B gets blocked.
PKGS=$(sh_ pm list packages | sed 's/package://')
pick() { for c in "$@"; do echo "$PKGS" | grep -qx "$c" && { echo "$c"; return; }; done; }
A=$(pick com.android.contacts com.google.android.contacts com.android.deskclock com.google.android.deskclock com.android.calculator2 com.android.camera2 com.android.dialer)
B=com.android.settings
info "test app A=$A, blocked app B=$B"
[ -n "$A" ] || { bad "no test app found"; exit 1; }

# Rules: setup finished, focus right now (window starts in 2 h), A on home as "TESTAPP".
NOW=$(( 10#$(sh_ date +%H) * 60 + 10#$(sh_ date +%M) ))
START=$(( (NOW + 120) % 1440 )); END=$(( (NOW + 180) % 1440 ))
cat > "$OUT/rules.xml" <<EOF
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <boolean name="setup_done" value="true" />
    <int name="start_min" value="$START" />
    <int name="end_min" value="$END" />
    <string name="home">$A</string>
    <set name="blocked">
        <string>$B</string>
        <string>com.android.vending</string>
    </set>
    <string name="names">{&quot;$A&quot;:&quot;TESTAPP&quot;}</string>
    <string name="drive">https://drive.google.com/</string>
</map>
EOF
APPUID=$(sh_ stat -c %u /data/data/$PKG)
adb push "$OUT/rules.xml" /data/local/tmp/focus_rules.xml >/dev/null
sh_ "mkdir -p /data/data/$PKG/shared_prefs && cp /data/local/tmp/focus_rules.xml /data/data/$PKG/shared_prefs/focus_rules.xml && chown $APPUID:$APPUID /data/data/$PKG/shared_prefs /data/data/$PKG/shared_prefs/focus_rules.xml && chmod 660 /data/data/$PKG/shared_prefs/focus_rules.xml && restorecon -R /data/data/$PKG/shared_prefs"
sh_ cmd package set-home-activity "$MAIN" >/dev/null
enable_service() {
  local i
  adb logcat -c
  sh_ settings put secure enabled_accessibility_services null
  sleep 3
  sh_ settings put secure enabled_accessibility_services "$PKG/$PKG.FocusAccessibilityService"
  sh_ settings put secure accessibility_enabled 1
  for i in $(seq 1 50); do
    adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q "service connected" && return 0
    sleep 0.2
  done
  return 1
}

# ---- 1. first start ---------------------------------------------------------
log ""; log "## Start-up"
if enable_service; then ok "blocking service running"; else bad "blocking service did not start"; fi
adb logcat -c; home_key
t=$(wait_ready 30000)
if [ "$t" -ge 0 ]; then info "first start: home ready in ${t} ms"; else bad "home never became ready"; fi
sleep 2
if has TESTAPP; then ok "home shows the renamed app"; else bad "home app row missing"; fi
shot 01-home-landscape

# ---- 2. open an app from home 20 times ---------------------------------------
log ""; log "## Opening apps from home (20 tries)"
sh_ dumpsys gfxinfo $PKG reset >/dev/null
P=$(xy TESTAPP)
opened=0; dispatched=0; times=""
for i in $(seq 1 20); do
  home_key; wait_focus "$MAIN" 5000 >/dev/null; sleep 0.8
  before=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
  adb shell input tap $P
  t0=$(ms); sent=0
  while (( $(ms) - t0 < 3000 )); do
    now=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
    if [ "$now" -gt "$before" ]; then sent=1; break; fi
    sleep 0.1
  done
  [ "$sent" = 1 ] && dispatched=$((dispatched + 1))
  t=$(wait_focus "$A" 15000)
  if [ "$t" -ge 0 ]; then opened=$((opened + 1)); times="$times $t"; else
    shot "fail-open-$i"
    info "try $i failed. focus: $(focus)"
    adb logcat -d 2>/dev/null | grep -E "FocusPerf|focus:tap|ActivityTaskManager: START|ActivityTaskManager: Abort|Background activity start" | tail -8 | sed 's/^/    /' | tee -a "$SUMMARY"
  fi
done
sorted=$(echo $times | tr ' ' '\n' | sort -n)
med=$(echo "$sorted" | awk '{a[NR]=$1} END {if (NR) print a[int((NR+1)/2)]; else print -1}')
mx=$(echo "$sorted" | tail -1)
if [ "$dispatched" -eq 20 ]; then ok "launcher sent 20/20 taps to Android within 3 s"; else bad "launcher sent only $dispatched/20 taps"; fi
info "app on screen $opened/20 times within 15 s (median ${med} ms, slowest ${mx} ms; slow emulator apps count here)"
home_key; wait_focus "$MAIN" 5000 >/dev/null; sleep 1

# ---- 3. blocked app opened some other way -------------------------------------
log ""; log "## Blocking"
sh_ am start -a android.settings.SETTINGS >/dev/null
t=$(wait_focus "BlockActivity" 5000)
if [ "$t" -ge 0 ]; then ok "Android Settings blocked during focus (${t} ms)"; else bad "Settings was not blocked: $(focus)"; fi
sleep 1; shot 02-block-screen
if has "Back to focus"; then tap_text "Back to focus"; else info "could not read the block screen"; fi
t=$(wait_focus "$MAIN" 12000)
if [ "$t" -ge 0 ]; then ok "Back to focus returns home (${t} ms)"; else bad "Back to focus did not return home: $(focus)"; shot fail-back; fi
sleep 1

# A non-blocked app must open normally (no false block).
sh_ monkey -p "$A" -c android.intent.category.LAUNCHER 1 >/dev/null
t=$(wait_focus "$A" 5000); sleep 1.5
if focus | grep -q "$A"; then ok "unblocked app stays open"; else bad "unblocked app got closed: $(focus)"; fi
home_key; wait_focus "$MAIN" 5000 >/dev/null; sleep 1

# ---- 4. settings locked during focus --------------------------------------------
log ""; log "## Screens"
dump; tap_text settings; sleep 1.5
if has "Opens at" contains; then ok "settings locked outside the free window"; else bad "settings not locked"; fi
shot 03-settings-locked
adb shell input keyevent KEYCODE_BACK; sleep 1

# ---- 5. all apps ------------------------------------------------------------
dump; tap_text apps; sleep 1; shot 04-all-apps-wait
sleep 11
if has TESTAPP; then ok "all apps list appears after the wait"; else bad "all apps list missing"; fi
shot 05-all-apps
before=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
tap_text TESTAPP
t=$(wait_focus "$A" 15000)
now=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
if [ "$now" -gt "$before" ]; then ok "app opens from all apps (on screen: ${t} ms)"; else bad "tap in all apps did not open the app: $(focus)"; shot fail-allapps; fi
home_key; wait_focus "$MAIN" 5000 >/dev/null; sleep 1.5

# ---- 6. rename sheet ----------------------------------------------------------
dump; P=$(xy TESTAPP)
adb shell input swipe $P $P 900; sleep 1.2
if has RENAME; then ok "long press opens rename"; else bad "rename sheet did not open"; fi
shot 06-rename
adb shell input keyevent KEYCODE_BACK; sleep 0.6; adb shell input keyevent KEYCODE_BACK; sleep 1
if has RENAME; then bad "rename sheet did not close"; else ok "rename sheet closes"; fi

# ---- 7. clean -----------------------------------------------------------------
dump; tap_text clean; sleep 0.6; shot 07-cleaning
cleaned=0
for i in 1 2 3 4 5 6 7 8; do sleep 0.8; if has "Freed" contains || has "Already clean" contains; then cleaned=1; break; fi; done
if [ "$cleaned" = 1 ]; then ok "clean finished: $(grep -o 'text="[^"]*GB free"' "$OUT/ui.xml" | head -1)"; else bad "clean result not shown"; fi
shot 08-clean-done
sleep 3

# ---- 8. double tap empty space -------------------------------------------------
SZ=$(sh_ wm size | tail -1 | awk '{print $NF}'); W=${SZ%x*}; H=${SZ#*x}
EX=$(( W / 60 )); EY=$(( H / 2 ))
adb shell "input tap $EX $EY & sleep 0.12; input tap $EX $EY" >/dev/null 2>&1; sleep 1.5
if sh_ dumpsys power | grep -qE 'mWakefulness=(Asleep|Dozing)'; then ok "double tap turned the screen off"; else info "double tap did not register on the emulator (adb taps are slow; check on the tablet)"; fi
sh_ input keyevent KEYCODE_WAKEUP; sleep 1; sh_ wm dismiss-keyguard; sleep 1; home_key; sleep 1

# ---- 9. portrait --------------------------------------------------------------
sh_ settings put system accelerometer_rotation 0
sh_ settings put system user_rotation 1; sleep 0.25; shot 09a-rotating; sleep 2.2
if has TESTAPP; then ok "portrait layout shows home apps"; else bad "portrait layout broken"; fi
shot 09-home-portrait
sh_ settings put system user_rotation 0; sleep 2

# ---- 10. smoothness -----------------------------------------------------------
log ""; log "## Smoothness (emulator uses software graphics, so real tablet will be smoother)"
sh_ dumpsys gfxinfo $PKG | grep -E 'Total frames rendered|Janky frames|50th percentile|90th percentile' | sed 's/^/- info: /' | tee -a "$SUMMARY"

# ---- 11. reboot ---------------------------------------------------------------
log ""; log "## After reboot"
adb reboot
adb wait-for-device
t0=$(ms)
until [ "$(sh_ getprop sys.boot_completed)" = "1" ]; do sleep 1; if (( $(ms) - t0 > 240000 )); then bad "device did not boot"; break; fi; done
tb=$(ms); info "boot took $(( (tb - t0) / 1000 )) s"
sh_ svc power stayon true; sh_ wm dismiss-keyguard
t=$(wait_focus "$MAIN" 90000)
if [ "$t" -ge 0 ]; then ok "launcher on screen $(( ($(ms) - tb) / 1000 )) s after boot completed"; else bad "launcher not shown after reboot: $(focus)"; fi
until adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q ready; do sleep 0.2; if (( $(ms) - tb > 60000 )); then break; fi; done
info "home ready $(( $(ms) - tb )) ms after boot completed"
if adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q "service connected"; then ok "blocking service started by itself after reboot"; else bad "blocking service did not start after reboot"; fi
shot 10-after-reboot
# Tap as soon as home is ready - the case that failed before.
dump; P=$(xy TESTAPP)
if [ -z "$P" ]; then bad "home row missing after reboot"; else
  opened=0
  for i in 1 2 3 4 5; do
    before=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
    adb shell input tap $P
    t=$(wait_focus "$A" 15000)
    now=$(adb logcat -d 2>/dev/null | grep -c "START u0.*cmp=$A")
    [ "$now" -gt "$before" ] && opened=$((opened + 1))
    home_key; wait_focus "$MAIN" 5000 >/dev/null; sleep 0.8
  done
  if [ "$opened" -eq 5 ]; then ok "opened 5/5 right after reboot"; else bad "only $opened/5 opened after reboot"; fi
fi
sleep 3
sh_ am start -a android.settings.SETTINGS >/dev/null
t=$(wait_focus "BlockActivity" 8000)
if [ "$t" -ge 0 ]; then ok "blocking still works after reboot"; else bad "blocking stopped after reboot: $(focus)"; fi
home_key; sleep 1

# ---- 10b. cold starts (force-stop stops the blocking service until reboot) ----
log ""; log "## Cold starts"
for i in 1 2 3; do
  sh_ am force-stop $PKG
  adb logcat -c
  home_key
  t=$(wait_ready 20000)
  if [ "$t" -ge 0 ]; then info "cold start $i: home ready in ${t} ms"; else bad "cold start $i: never became ready"; fi
  sleep 1
done
dump
if xy TESTAPP >/dev/null; then ok "home intact after cold starts"; else bad "home broken after cold starts"; fi

# ---- crashes ------------------------------------------------------------------
log ""; log "## Crashes"
adb logcat -d -b crash > "$OUT/crash.log" 2>/dev/null
if grep -q "$PKG" "$OUT/crash.log"; then bad "crash found (see crash.log)"; else ok "no crashes"; fi
adb logcat -d '*:E' 2>/dev/null | grep -iE "focuslauncher|ReactNativeJS" | tail -40 > "$OUT/errors.log"

log ""
log "Result: $FAILS failed check(s)"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$SUMMARY" >> "$GITHUB_STEP_SUMMARY"
exit $(( FAILS > 0 ? 1 : 0 ))
