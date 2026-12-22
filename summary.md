# Focus Lock device test

Device: sdk_gphone_x86_64, Android 11, Physical size: 1080x2280

- PASS: installed
- info: allowed app A=com.google.android.calendar, blocked app B=com.google.android.youtube
- info: device time at start: Tue Dec 22 16:41:20 UTC 2026
- PASS: blocking service running

## Home screen
- PASS: block screen covers home (99 ms)
- info: try 2: home not covered. focus:   mCurrentFocus=Window{7bceec7 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity} 
    12-22 16:41:32.038  4760  4760 I FocusLock: ui emergency 234 1887
    12-22 16:41:34.151  4760  4760 I FocusLock: open com.google.android.calendar
    12-22 16:41:34.602  4760  4760 I FocusLock: overlay hidden
    12-22 16:41:36.417  4760  4760 I FocusLock: overlay shown
    12-22 16:41:36.868  4760  4760 I FocusLock: ui app:com.google.android.calendar 540 954
    12-22 16:41:36.868  4760  4760 I FocusLock: ui emergency 234 1887
- info: try 7: app did not open. focus:   mCurrentFocus=Window{21fc228 u0 com.google.android.calendar/com.google.android.calendar.launch.oobe.WhatsNewFullScreen}  overlay_up: no
    12-22 16:41:52.160   502  1980 I ActivityTaskManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] flg=0x10200000 pkg=com.google.android.calendar cmp=com.google.android.calendar/com.android.calendar.AllInOneActivity} from uid 10167
    12-22 16:41:52.163  4760  4760 I FocusLock: open com.google.android.calendar
    12-22 16:41:52.515  4760  4760 I FocusLock: overlay hidden
    12-22 16:41:53.865   502   537 I ActivityTaskManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.HOME] flg=0x10000100 cmp=com.google.android.apps.nexuslauncher/.NexusLauncherActivity (has extras)} from uid 0
    12-22 16:41:54.207  4760  4760 I FocusLock: overlay shown
    12-22 16:41:54.658  4760  4760 I FocusLock: ui app:com.google.android.calendar 540 954
    12-22 16:41:54.658  4760  4760 I FocusLock: ui emergency 234 1887
    12-22 16:41:56.063   502  1114 I ActivityTaskManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] flg=0x10200000 pkg=com.google.android.calendar cmp=com.google.android.calendar/com.android.calendar.AllInOneActivity} from uid 10167
    12-22 16:41:56.074  4760  4760 I FocusLock: open com.google.android.calendar
    12-22 16:41:56.652  4760  4760 I FocusLock: overlay hidden
- info: open times (ms): 893 139 77 108 201 112 188 167 173
- PASS: allowed app opened 9/10 from the block screen
- PASS: home covered again 9/10 after pressing Home

## Blocking
- PASS: com.google.android.youtube closed and block screen shown
- PASS: Android Settings blocked
- PASS: a text message notification arrives during focus
- PASS: block screen stays put underneath the notification
- PASS: notification shade opens above the block screen

## Emergency
- PASS: emergency 1 started (1 left)
- PASS: phone unlocked during emergency
- PASS: any app usable during emergency
- info: waiting for the 1-minute emergency to run out
- PASS: emergency ended on time
- PASS: focus came back after emergency
- PASS: emergency 2 started (0 left)
- PASS: End now finishes the emergency early
- PASS: third emergency refused (limit 2 per week)

## Calls and lock screen
- PASS: block screen steps aside while the phone rings
- PASS: incoming call answered
- PASS: nothing covers the call screen
- PASS: block screen returns after the call
- PASS: block screen removed when the screen turns off
- PASS: lock screen (and its emergency call button) never covered
- PASS: block screen back after unlocking
- PASS: block screen stays in landscape

## App
- PASS: Focus Lock app opens during focus
- PASS: settings locked during focus
- info: device time before reboot: Tue Dec 22 16:44:56 UTC 2026

## After reboot
- PASS: blocking starts by itself after reboot
- PASS: home covered after reboot
- PASS: allowed app opens right after reboot

## Crashes
- PASS: no crashes

Result: 0 failed check(s)
