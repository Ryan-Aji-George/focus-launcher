# Focus launcher device test

Device: sdk_gphone_x86_64, Android 11, Physical size: 2560x1800

- PASS: installed
- info: test app A=com.android.contacts, blocked app B=com.android.settings

## Start-up
- PASS: blocking service running
- info: first start: home ready in 1422 ms
- PASS: home shows the renamed app

## Opening apps from home (20 tries)
- PASS: launcher sent 20/20 taps to Android within 3 s
- info: app on screen 20/20 times within 15 s (median 56 ms, slowest 405 ms; slow emulator apps count here)

## Blocking
- PASS: Android Settings blocked during focus (2104 ms)
- PASS: Back to focus returns home (78 ms)
- PASS: unblocked app stays open

## Screens
- PASS: settings locked outside the free window
- PASS: all apps list appears after the wait
- PASS: app opens from all apps (on screen: 228 ms)
- PASS: long press opens rename
- PASS: rename sheet closes
- PASS: clean finished: text="Freed 192 MB · 1.2 GB free"
- PASS: double tap turned the screen off
- PASS: portrait layout shows home apps

## Smoothness (emulator uses software graphics, so real tablet will be smoother)
- info: Total frames rendered: 620
- info: Janky frames: 574 (92.58%)
- info: 50th percentile: 69ms
- info: 90th percentile: 150ms

## After reboot
- info: boot took 8 s
- PASS: launcher on screen 3 s after boot completed
- info: home ready 4384 ms after boot completed
- PASS: blocking service started by itself after reboot
- PASS: opened 5/5 right after reboot
- PASS: blocking still works after reboot

## Cold starts
- FAIL: cold start 1: never became ready
- info: cold start 2: home ready in 572 ms
- info: cold start 3: home ready in 165 ms
- PASS: home intact after cold starts

## Crashes
- PASS: no crashes

Result: 1 failed check(s)
