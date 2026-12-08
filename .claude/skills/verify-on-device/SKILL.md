---
name: verify-on-device
description: Build, install, launch, and screenshot the Lords and Lads Rules app on a physical device (preferred) or simulator/emulator to confirm a change works. Use after UI or native changes, when asked to "run it", "install it", or "check it on my phone", and before releases.
---

# Verify on device

Commit first — the build stamps HEAD into `src/buildInfo.js`.

## Pick a target (physical device always wins)

- Android: `adb devices` — any `device` entry that isn't `emulator-*` is physical.
- iOS: `xcrun xctrace list devices` — entries under "== Devices ==" that aren't simulators.
- If no toolchain is installed (no Xcode / Android SDK), stop and tell the user what's missing.

## Android

1. `npm run install:android:release` (builds signed release and installs on the connected device)
2. `npm run launch:android`
3. Screenshot: `adb exec-out screencap -p > screenshots/android-<what>.png`

## iOS

1. `cd ios && pod install && cd ..` (first build or after native dep changes)
2. Physical: `npm run sync:build-info && npx react-native run-ios --mode Release --udid <UDID> --no-packager`
   Simulator fallback: `npm run sync:build-info && npm run install:ios:release`
3. Launch if needed: `xcrun devicectl device process launch --device <UDID> com.lux.lnlrules` (simulator: `xcrun simctl launch booted com.lux.lnlrules`)
4. Screenshot (simulator): `xcrun simctl io booted screenshot screenshots/ios-<what>.png`. On a physical device, ask the user to confirm or use Xcode → Devices.

## E2E smoke flows

If Maestro is installed (`maestro --version`), run `maestro test .maestro/` against the running app. Flows live in `.maestro/`.

## Verify

- App launches and stays running.
- Walk the UI Regression Checklist in `docs/project-context.md`.
- Check the specific change. Report pass/fail per item with screenshot paths.
