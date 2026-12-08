---
name: release
description: Cut a new store release of the Lords and Lads Rules app — version bump, release notes, Android APK/AAB, iOS archive, GitHub Release, and the store-submission checklist. Use when asked to release, ship to the stores, bump the version, or prepare a build for App Store / Play Store.
---

# Release

Store submissions are outward-facing. Do every local step autonomously, but **confirm with the user before** pushing a tag, creating a GitHub Release, or uploading anything to App Store Connect / Play Console.

## 1. Preflight

- On the branch being released, working tree clean, up to date with `origin`.
- `npm ci && npm test && npm run lint` pass. CI is green for the commit (`gh run list --branch <branch> --limit 3`).
- `.env` exists with `GEMINI_API_KEY_ANDROID`, `GEMINI_API_KEY_IOS`, `ANDROID_CERT_SHA1_RELEASE` (see `.env.example`). `android/keystore.properties` and `android/app/release.keystore` exist.
- Toolchain present: Xcode (selected via `xcode-select -p`, not CommandLineTools), CocoaPods, JDK 17, Android SDK. If missing, stop and tell the user exactly what to install.

## 2. Version bump (all four must match)

- `package.json` → `version` (semver, e.g. `2.2.0`)
- `android/app/build.gradle` → `versionName` (same string) and `versionCode` (+1)
- `ios/LordsandLadsRules.xcodeproj/project.pbxproj` → `MARKETING_VERSION` (same string) and `CURRENT_PROJECT_VERSION` (same number as `versionCode`), both Debug and Release configs

## 3. Release notes

- Add a section at the top of `release_notes.md`: `## vX.Y.Z (YYYY-MM-DD)` with `### What's New` / `### Bug Fixes` bullets written for players, not developers. Derive from `git log <last-tag>..HEAD`.
- Commit: `Release vX.Y.Z`.

## 4. Build

- Android: `npm run build:android` → APK + AAB. Copy to `releases/vX.Y.Z/` (gitignored); delete the previous version's folder.
  - APK: `android/app/build/outputs/apk/release/lords-and-lads-rules-X.Y.Z.apk`
  - AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- iOS: `cd ios && pod install`, then archive:
  `xcodebuild -workspace LordsandLadsRules.xcworkspace -scheme LordsandLadsRules -configuration Release -archivePath ../releases/vX.Y.Z/LordsandLadsRules.xcarchive archive`
  Upload via Xcode Organizer or `xcrun altool`/Transporter — ask the user first.

## 5. Smoke test

Install the release build on a physical device (`verify-on-device` skill). Walk the UI Regression Checklist in `docs/project-context.md` plus: rules load online, rules load from cache in airplane mode, assistant answers online (cloud) and offline (on-device), Tools calculators work.

## 6. Publish (confirm first)

- Tag: `git tag vX.Y.Z && git push origin vX.Y.Z`
- GitHub Release with the release-notes section as body and the APK attached: `gh release create vX.Y.Z releases/vX.Y.Z/*.apk --notes-file <notes>`
- Play Console: upload AAB to the production track (user does this or confirms).
- App Store Connect: submit the uploaded build for review (user does this or confirms).

## 7. Wrap up

Merge the release branch to `main` via PR, report the commit hash and tag, and update `docs/project-context.md` if anything about the process changed.
