# Focus Lock (phone)

A blocker, not a launcher. During focus it covers the home screen with a calm block
screen that lists only your allowed apps, and closes any other app that opens.

- Allowed by default (when installed): Uber, Rapido, Google Phone, WhatsApp, PhonePe, Nothing X, Keep Notes.
- Always works: calls, contacts, alarms, the lock screen and its emergency call button.
- Emergency unlock: Emergency → confirm → pick a reason → hold for 2.5 s. Default 3 a week,
  15 minutes each; both can be changed, and the week reset, only in the free window.
- Free window: 9:30 PM – 12:00 AM by default; settings open only then.

Builds and is tested on a phone emulator by `.github/workflows/build-phone.yml`;
each passing build is published as a `phone-build-N` release.
