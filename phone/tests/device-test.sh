#!/usr/bin/env bash
# End-to-end test of Focus Lock on a phone emulator. Usage: device-test.sh app.apk
set -u
APK="$1"
PKG=com.focuslock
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
focus() { sh_ dumpsys window | grep -E 'mCurrentFocus=' | tr '\n' ' '; }
shot() { adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null; }
home_key() { adb shell input keyevent KEYCODE_HOME; }
lg() { adb logcat -d -s FocusLock:I 2>/dev/null | tr -d '\r'; }
# Up if Android lists the window, or the app's own last record says "shown".
overlay_up() {
  sh_ dumpsys window | grep -q 'FocusLockOverlay' && return 0
  [ "$(lg | grep -oE 'overlay (shown|hidden)' | tail -1)" = "overlay shown" ]
}

wait_focus() { # PATTERN TIMEOUT_MS
  local t0; t0=$(ms)
  while true; do
    if focus | grep -q "$1"; then echo $(( $(ms) - t0 )); return 0; fi
    if (( $(ms) - t0 > ${2:-5000} )); then echo -1; return 1; fi
    sleep 0.1
  done
}
wait_overlay() { # shown|hidden TIMEOUT_MS
  local t0; t0=$(ms)
  while true; do
    if [ "$1" = shown ] && overlay_up; then echo $(( $(ms) - t0 )); return 0; fi
    if [ "$1" = hidden ] && ! overlay_up; then echo $(( $(ms) - t0 )); return 0; fi
    if (( $(ms) - t0 > ${2:-5000} )); then echo -1; return 1; fi
    sleep 0.1
  done
}
wait_log() { # REGEX TIMEOUT_MS
  local t0; t0=$(ms)
  while true; do
    if lg | grep -qE "$1"; then return 0; fi
    if (( $(ms) - t0 > ${2:-5000} )); then return 1; fi
    sleep 0.2
  done
}
ui() { lg | grep -E " ui $1 [0-9]+ [0-9]+$" | tail -1 | awk '{print $(NF-1), $NF}'; }
tap_ui() { local p; sleep 0.6; p=$(ui "$1"); [ -n "$p" ] || return 1; adb shell input tap $p; }
count() { lg | grep -cE "$1"; }

# Walks the emergency flow: Emergency -> Continue -> Ride -> hold.
emergency() {
  tap_ui emergency || return 1
  sleep 0.8; tap_ui continue || return 2
  sleep 0.8; tap_ui 'reason:Ride' || return 3
  sleep 0.6; local p; p=$(ui hold); [ -n "$p" ] || return 4
  adb shell input swipe $p $p 3300
  return 0
}

log "# Focus Lock device test"
log ""
log "Device: $(sh_ getprop ro.product.model), Android $(sh_ getprop ro.build.version.release), $(sh_ wm size | tail -1)"
log ""

adb root >/dev/null 2>&1; sleep 3; adb wait-for-device
sh_ locksettings set-disabled true >/dev/null
sh_ settings put system screen_off_timeout 1800000
sh_ svc power stayon true
adb install -r -g "$APK" >/dev/null || { bad "install"; exit 1; }
ok "installed"

PKGS=$(sh_ pm list packages | sed 's/package://')
pick() { for c in "$@"; do echo "$PKGS" | grep -qx "$c" && { echo "$c"; return; }; done; }
A=$(pick com.google.android.calendar com.google.android.apps.maps com.google.android.apps.photos com.android.camera2)
B=$(pick com.google.android.youtube com.google.android.gm com.google.android.apps.youtube.music com.android.calendar)
info "allowed app A=$A, blocked app B=$B"
{ [ -n "$A" ] && [ -n "$B" ]; } || { bad "no test apps on this image"; exit 1; }

# Keep the clock still and put the 1-minute free window six hours away, so a
# clock adjustment on the emulator can never land the test inside it.
sh_ settings put global auto_time 0
sh_ settings put global auto_time_zone 0
info "device time at start: $(sh_ date)"
NOW=$(( 10#$(sh_ date +%H) * 60 + 10#$(sh_ date +%M) ))
START=$(( (NOW + 360) % 1440 )); END=$(( (NOW + 361) % 1440 ))
cat > "$OUT/rules.xml" <<EOF
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <boolean name="setup_done" value="true" />
    <int name="start_min" value="$START" />
    <int name="end_min" value="$END" />
    <set name="allowed"><string>$A</string></set>
    <int name="weekly_limit" value="2" />
    <int name="emergency_minutes" value="1" />
</map>
EOF
APPUID=$(sh_ stat -c %u /data/data/$PKG)
adb push "$OUT/rules.xml" /data/local/tmp/focus_lock_rules.xml >/dev/null
sh_ "mkdir -p /data/data/$PKG/shared_prefs && cp /data/local/tmp/focus_lock_rules.xml /data/data/$PKG/shared_prefs/focus_lock_rules.xml && chown $APPUID:$APPUID /data/data/$PKG/shared_prefs /data/data/$PKG/shared_prefs/focus_lock_rules.xml && chmod 660 /data/data/$PKG/shared_prefs/focus_lock_rules.xml && restorecon -R /data/data/$PKG/shared_prefs"
sh_ appops set $PKG SYSTEM_ALERT_WINDOW allow
sh_ pm grant $PKG android.permission.POST_NOTIFICATIONS
adb logcat -c
sh_ settings put secure enabled_accessibility_services "$PKG/$PKG.LockService"
sh_ settings put secure accessibility_enabled 1
if wait_log "service connected" 15000; then ok "blocking service running"; else bad "blocking service did not start"; fi

# ---- 1. home is covered -------------------------------------------------------
log ""; log "## Home screen"
home_key
t=$(wait_overlay shown 15000)
if [ "$t" -ge 0 ]; then ok "block screen covers home (${t} ms)"; else bad "block screen did not appear on home"; fi
sleep 1; shot 01-block-screen

# ---- 2. open allowed app from the block screen, 10 times ------------------------
opened=0; covered=0; otimes=""
for i in $(seq 1 10); do
  if ! tap_ui "app:$A"; then info "row for $A not found"; break; fi
  t=$(wait_focus "$A" 15000)
  if [ "$t" -ge 0 ]; then opened=$((opened + 1)); otimes="$otimes $t"; else
    info "try $i: app did not open. focus: $(focus) overlay_up: $(overlay_up && echo yes || echo no)"
    adb logcat -d 2>/dev/null | grep -E "FocusLock|ActivityTaskManager: (START|Abort)|Background activity|app switch" | tail -10 | sed 's/^/    /' | tee -a "$SUMMARY"
    shot "fail-open-$i"
  fi
  sleep 1
  home_key
  t=$(wait_overlay shown 5000)
  if [ "$t" -ge 0 ]; then covered=$((covered + 1)); else
    info "try $i: home not covered. focus: $(focus)"
    adb logcat -d -s FocusLock:I 2>/dev/null | tail -6 | sed 's/^/    /' | tee -a "$SUMMARY"
    shot "fail-cover-$i"
  fi
  sleep 0.8
done
info "open times (ms):$otimes"
# One slow reading from the overloaded emulator is tolerated; the count is always reported.
if [ "$opened" -ge 9 ]; then ok "allowed app opened $opened/10 from the block screen"; else bad "allowed app opened only $opened/10"; fi
if [ "$covered" -ge 9 ]; then ok "home covered again $covered/10 after pressing Home"; else bad "home covered only $covered/10"; fi
sleep 1; tap_ui "app:$A"; wait_focus "$A" 15000 >/dev/null; sleep 1.5; shot 02-allowed-app-open
home_key; wait_overlay shown 5000 >/dev/null; sleep 1

# ---- 3. blocked apps opened some other way ----------------------------------------
log ""; log "## Blocking"
before=$(count "block $B")
sh_ monkey -p "$B" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 3
if [ "$(count "block $B")" -gt "$before" ] && overlay_up && ! focus | grep -q "$B"; then ok "$B closed and block screen shown"; else bad "$B was not blocked: $(focus)"; fi
shot 03-blocked-flash
sh_ am start -a android.settings.SETTINGS >/dev/null
sleep 3
if focus | grep -q "com.android.settings"; then bad "Android Settings stayed open"; else ok "Android Settings blocked"; fi
home_key; sleep 1

# ---- 4. notifications are never blocked -----------------------------------------
before=$(sh_ dumpsys notification --noredact | grep -c "pkg=com.google.android.apps.messaging")
adb emu sms send 5551234 "Are you free later?" >/dev/null 2>&1
sleep 2.5; shot 04a-notification-arrives
after=$(sh_ dumpsys notification --noredact | grep -c "pkg=com.google.android.apps.messaging")
if [ "$after" -gt "$before" ]; then ok "a text message notification arrives during focus"; else info "no Messages notification seen ($before -> $after)"; fi
if overlay_up; then ok "block screen stays put underneath the notification"; fi
sh_ cmd statusbar expand-notifications; sleep 1.5
shot 04-shade-over-block
if focus | grep -qiE "NotificationShade|StatusBar"; then ok "notification shade opens above the block screen"; else info "shade focus: $(focus)"; fi
sh_ cmd statusbar collapse; sleep 1

# ---- 5. emergency quota -----------------------------------------------------------
log ""; log "## Emergency"
home_key; wait_overlay shown 5000 >/dev/null; sleep 1
emergency; r=$?
if [ $r -ne 0 ]; then bad "emergency flow step $r not reachable"; fi
shot 05-emergency-after-hold
if wait_log "emergency start reason=Ride left=1" 5000; then ok "emergency 1 started (1 left)"; else bad "emergency 1 did not start"; fi
t=$(wait_overlay hidden 3000)
if [ "$t" -ge 0 ]; then ok "phone unlocked during emergency"; else bad "block screen stayed during emergency"; fi
sh_ monkey -p "$B" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 3
if focus | grep -q "$B"; then ok "any app usable during emergency"; else bad "app blocked during emergency: $(focus)"; fi
sh_ cmd statusbar expand-notifications; sleep 1.5; shot 06-emergency-timer; sh_ cmd statusbar collapse; sleep 1
info "waiting for the 1-minute emergency to run out"
if wait_log "emergency ended" 90000; then ok "emergency ended on time"; else bad "emergency never ended"; fi
sleep 3
if focus | grep -q "$B"; then bad "$B still open after emergency ended"; else ok "focus came back after emergency"; fi
home_key; wait_overlay shown 5000 >/dev/null; sleep 1

emergency; r=$?
if wait_log "emergency start reason=Ride left=0" 6000; then ok "emergency 2 started (0 left)"; else bad "emergency 2 did not start (step $r)"; fi
sleep 1
sh_ am broadcast -n $PKG/.EndEmergencyReceiver >/dev/null
if wait_log "emergency ended" 8000; then ok "End now finishes the emergency early"; else bad "End now did not work"; fi
home_key; wait_overlay shown 5000 >/dev/null; sleep 1
tap_ui emergency
if wait_log "emergency none-left" 4000; then ok "third emergency refused (limit 2 per week)"; else bad "limit not enforced"; fi
sleep 0.8; shot 07-none-left
tap_ui back; sleep 1

# ---- 6. incoming call ---------------------------------------------------------------
log ""; log "## Calls and lock screen"
home_key; wait_overlay shown 5000 >/dev/null; sleep 1
adb emu gsm call 5551234 >/dev/null 2>&1
rang=0
for i in $(seq 1 20); do
  if sh_ dumpsys telecom | grep -qiE "state=?RINGING|RINGING"; then rang=1; break; fi
  sleep 0.5
done
if [ "$rang" = 1 ]; then
  t=$(wait_overlay hidden 5000)
  sleep 1; shot 08-incoming-call
  if [ "$t" -ge 0 ]; then ok "block screen steps aside while the phone rings"; else bad "block screen stayed up during a ringing call"; fi
  adb shell input keyevent KEYCODE_CALL; sleep 3
  shot 08b-in-call
  if sh_ dumpsys telecom | grep -qiE "ACTIVE"; then ok "incoming call answered"; else info "call state after answer: $(sh_ dumpsys telecom | grep -m2 -iE 'state' | tr '\n' ' ')"; fi
  if overlay_up; then bad "block screen covers the call"; else ok "nothing covers the call screen"; fi
  adb emu gsm cancel 5551234 >/dev/null 2>&1; sleep 4
  home_key
  t=$(wait_overlay shown 15000)
  if [ "$t" -ge 0 ]; then ok "block screen returns after the call"; else bad "block screen did not return after the call"; fi
else
  info "this emulator did not ring for the test call; call handling not checked here"
  adb emu gsm cancel 5551234 >/dev/null 2>&1
fi
sleep 1

# ---- 7. lock screen -----------------------------------------------------------------
sh_ locksettings set-disabled false >/dev/null
sh_ locksettings set-pin 1234 >/dev/null
adb shell input keyevent KEYCODE_SLEEP; sleep 2
if overlay_up; then bad "block screen kept while the screen is off"; else ok "block screen removed when the screen turns off"; fi
adb shell input keyevent KEYCODE_WAKEUP; sleep 2
shot 09-lock-screen
if overlay_up; then bad "block screen drawn over the lock screen"; else ok "lock screen (and its emergency call button) never covered"; fi
adb shell input keyevent 82; sleep 1; adb shell input text 1234; adb shell input keyevent 66; sleep 3
t=$(wait_overlay shown 6000)
if [ "$t" -ge 0 ]; then ok "block screen back after unlocking"; else bad "block screen missing after unlock: $(focus)"; fi
sh_ locksettings clear --old 1234 >/dev/null
sh_ locksettings set-disabled true >/dev/null

# ---- 8. rotation ---------------------------------------------------------------------
sh_ settings put system accelerometer_rotation 0
sh_ settings put system user_rotation 1; sleep 2.5
shot 10-landscape
if overlay_up; then ok "block screen stays in landscape"; else bad "block screen lost on rotation"; fi
sh_ settings put system user_rotation 0; sleep 2

# ---- 9. the app itself ------------------------------------------------------------------
log ""; log "## App"
adb logcat -c
sh_ am start -n $PKG/.MainActivity >/dev/null
if adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q ready || { sleep 4; adb logcat -d -s FocusPerf:I 2>/dev/null | grep -q ready; }; then ok "Focus Lock app opens during focus"; else bad "app did not start"; fi
sleep 1.5; shot 11-app-status
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null
P=$(python3 "$DIR/find_node.py" "$OUT/ui.xml" settings)
[ -n "$P" ] && adb shell input tap $P; sleep 1.5
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null
if python3 "$DIR/find_node.py" "$OUT/ui.xml" "Opens at" contains >/dev/null; then ok "settings locked during focus"; else bad "settings not locked"; fi
shot 12-app-settings-locked
home_key; sleep 1

# ---- 10. reboot -------------------------------------------------------------------------
adb logcat -d > "$OUT/before-reboot.log" 2>/dev/null
info "device time before reboot: $(sh_ date)"
log ""; log "## After reboot"
adb reboot; adb wait-for-device
t0=$(ms)
until [ "$(sh_ getprop sys.boot_completed)" = "1" ]; do sleep 1; if (( $(ms) - t0 > 240000 )); then bad "no boot"; break; fi; done
sh_ svc power stayon true; sh_ wm dismiss-keyguard
if wait_log "service connected" 60000; then ok "blocking starts by itself after reboot"; else bad "blocking did not start after reboot"; fi
home_key
t=$(wait_overlay shown 20000)
if [ "$t" -ge 0 ]; then ok "home covered after reboot"; else bad "home not covered after reboot"; fi
sleep 1
if tap_ui "app:$A" && [ "$(wait_focus "$A" 30000)" -ge 0 ]; then ok "allowed app opens right after reboot"; else bad "allowed app did not open after reboot"; fi
home_key; sleep 1; shot 13-after-reboot

log ""; log "## Crashes"
adb logcat -d -b crash > "$OUT/crash.log" 2>/dev/null
if grep -q "$PKG" "$OUT/crash.log"; then bad "crash found (see crash.log)"; else ok "no crashes"; fi
lg > "$OUT/focuslock.log"

log ""
log "Result: $FAILS failed check(s)"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$SUMMARY" >> "$GITHUB_STEP_SUMMARY"
exit $(( FAILS > 0 ? 1 : 0 ))
