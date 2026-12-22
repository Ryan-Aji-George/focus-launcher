# Focus launcher

A minimal home screen for the Galaxy Tab A7, built with React Native.

## Get the APK (no computer setup needed)

1. Create a new **private** repository on GitHub.
2. Upload everything in this folder to it (keep the folder structure, including `.github`).
3. Open the **Actions** tab. The "Build APK" run starts by itself and takes about 10–15 minutes.
4. When it turns green, open **Releases** (right side of the repo page) and download `Focus-launcher.apk` on the tablet.

Every push to `main` builds a new APK signed with the same key, so new versions install over the old one.

## First run on the tablet

1. Install the APK (allow "install unknown apps" for your browser or Files app when asked).
2. Open Focus → **settings**. Settings stay unlocked until you finish setup.
3. **Make Focus the home app** → pick Focus → Always.
4. **Turn on blocking** → Installed apps → Focus blocking → On.
5. Choose home apps, blocked apps, YouTube filters, the Drive link and the free window.
6. Tap **Finish setup**. From now on settings only open inside the free window (default 9:30 PM – 12:00 AM).

## Rules

- Blocked apps never appear in the launcher. If one opens some other way (a link, a notification, recents), it is closed and the block screen appears.
- Android Settings is blocked during focus, which also stops switching to another home app. It opens normally in the free window.
- YouTube: Shorts, Subscriptions and Library are bounced back to Home while their switch is on.
- Claude is never blocked.

## Gestures

- Double tap empty space on the home screen: screen off (needs Focus blocking on, Android 9+).
- Long press any app name (home, all apps, settings): rename it. Save an empty name to get the original back.
- **clean** on the home screen stops background apps and clears Focus's own cache. Android does not let any app clear other apps' caches.

## Known limits

- YouTube detection reads YouTube's on-screen labels. A YouTube update can change them; if a filter stops working, tell Claude which screen gets through.
- Rebooting into Android safe mode turns off all third-party apps, including this one.
- The signing key and its password are in `android/` so the build works without setup. Keep the repository private.
