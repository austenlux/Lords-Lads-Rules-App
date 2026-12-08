# Project Context — Lords and Lads Rules App

Read this file before starting any work. It describes the current state of the project, its tech stack, architecture, and conventions.

## Product Overview

A mobile companion app for the "Lords and Lads" tabletop game. Displays game rules and expansion content (fetched from GitHub as Markdown), includes game-specific tools (calculators), and features an AI voice/chat assistant that answers questions about the rules. It uses cloud Gemini when online and falls back to an on-device model when offline (Gemini Nano on Android, Apple Foundation Models on iOS 26+).

## Tech Stack

| Layer | Technology | Source of truth for version |
|---|---|---|
| Framework | React Native | `package.json` → `react-native` |
| JS Runtime | Hermes | Default for the installed RN version |
| React | React | `package.json` → `react` |
| Language (shared) | JavaScript (`.js`) with one TypeScript TurboModule spec (`.ts`) | — |
| Language (Android native) | Kotlin | `android/build.gradle` → `kotlinVersion` |
| Language (iOS native) | Swift | — |
| Package manager | npm | `package-lock.json` |
| Bundler | Metro | `metro.config.js` |

## Platform Targets

| Platform | Source of truth for min version | Build tool | Artifact |
|---|---|---|---|
| Android | `android/build.gradle` → `minSdkVersion` | Gradle (`android/app/build.gradle`) | Signed release APK |
| iOS | `ios/Podfile` → `platform :ios` | Xcode / CocoaPods (`ios/Podfile`) | Simulator release build (IPA via Xcode archive) |

## Dependencies

For exact versions, always read `package.json` (JS deps) and `android/app/build.gradle` (native-only deps). Do not rely on the summaries below for version accuracy.

### Production (JS — see `package.json`)
- `@op-engineering/op-sqlite` — SQLite with FTS5 and sqlite-vec extensions
- `@react-native-async-storage/async-storage` — key-value persistence
- `react-native-fs` — file system access
- `react-native-markdown-display` — Markdown rendering
- `react-native-pager-view` — swipeable tab views (Android; iOS uses horizontal ScrollView)
- `react-native-safe-area-context` — safe area insets
- `react-native-svg` — SVG icon rendering

### Dev (JS — see `package.json` devDependencies)
- `jest` / `babel-jest` — test runner (see Test Infrastructure)
- `@testing-library/react-native` — hook/component testing
- `eslint` (`@react-native/eslint-config`, see `.eslintrc.js`) — linting; `prettier` is installed but formatting is not enforced
- `patch-package` — applies `patches/` on `postinstall`:
  - `react-native+0.77.3` — CMake autolinking includes, Xcode bundle script
  - `react-native-svg+15.15.3` — `StyleSizeLength` → `StyleLength` (RN 0.77 Yoga API). **Required** — without it a fresh install does not compile on Android/iOS.
  - `@op-engineering+op-sqlite+15.2.5`
  - `markdown-it+12.3.2` (pinned via `overrides`; `react-native-markdown-display` needs 12.x)
- `react-native-svg-transformer` — import `.svg` files as React components

### Native-only (Android — see `android/app/build.gradle` dependencies block)
- ML Kit GenAI Prompt API — Gemini Nano on-device inference
- Kotlin Coroutines — async support for native modules
- Android `SpeechRecognizer` (SDK, no extra dep) — on-device speech-to-text
- Android `TextToSpeech` (SDK, no extra dep) — text-to-speech

### Native-only (iOS — system frameworks, no extra deps)
- `FoundationModels` — Apple on-device LLM (iOS 26+, Apple Intelligence devices only; compiled in conditionally)
- `Speech` (`SFSpeechRecognizer`) — speech-to-text
- `AVFoundation` (`AVSpeechSynthesizer`) — text-to-speech

## Project Structure

```
/
├── App.js                          # Composition root: wires hooks + shell components (~230 lines)
├── index.js                        # Entry point, SafeAreaProvider, font scaling disabled
├── package.json
├── metro.config.js                 # SVG transformer config
├── react-native.config.js
├── .svgrrc.js                      # SVG transform options
├── src/
│   ├── components/                 # Reusable UI components
│   │   ├── AssistantOverlay.js     # Conversation panel + mic FAB above the tab bar
│   │   ├── BackgroundLogo.js       # Android background logo + overlay
│   │   ├── PermissionDialog.js     # Mic / speech-recognition permission help
│   │   ├── SearchHeader.js         # Global search icon/bar
│   │   ├── TabBar.js               # Bottom tabs
│   │   ├── TabPager.js             # PagerView (Android) / paging ScrollView (iOS)
│   │   ├── CollapsibleSection.js, Section.js, TitleSection.js, ExpansionDivider.js
│   │   ├── HighlightedMarkdown.js, EmptySearchResults.js, NoWifiIcon.js, BadgeIcons.js
│   │   ├── VoiceAssistantFAB.js, VoiceAssistantModal.js
│   │   └── index.js
│   ├── navigation/tabs.js          # Tab order/config, tab bar + header layout constants
│   ├── screens/                    # Screen-level components
│   │   ├── ContentScreen.js
│   │   ├── MoreScreen.js
│   │   ├── ToolsScreen.js
│   │   └── index.js
│   ├── context/
│   │   └── ThemeContext.js
│   ├── hooks/
│   │   ├── useContent.js           # Content fetching, caching, search, section state
│   │   ├── useGameAssistant.js     # Voice assistant state machine + cloud/on-device routing
│   │   ├── useConversationLoop.js  # Hands-free loop: start (mic permission), stop, auto-continue
│   │   ├── useRagIndex.js          # Builds the retrieval index from the rulebooks
│   │   ├── useAppStartup.js        # Splash dismissal, legacy key cleanup
│   │   └── usePageLayout.js        # Explicit page sizing for the iOS pager
│   ├── services/
│   │   ├── contentService.js       # GitHub fetch, cache, markdown parsing
│   │   ├── geminiService.js        # Cloud Gemini (gemini-2.5-flash) client, 15s timeout
│   │   ├── ragService.js           # Chunk retrieval for small on-device context windows
│   │   ├── ragLogger.js / errorLogger.js
│   ├── tipJar/themes.js
│   ├── utils/
│   │   ├── sanitizeTextForSpeech.js
│   │   └── searchUtils.js
│   ├── specs/
│   │   └── NativeVoiceAssistant.ts # TurboModule spec (codegen)
│   ├── styles/
│   │   ├── appStyles.js            # Main StyleSheet
│   │   ├── markdownStyles.js
│   │   └── index.js
│   ├── constants.js                # URLs, cache keys, AI prompt template, Venmo utils
│   └── buildInfo.js                # Auto-generated at build time (gitignored)
├── android/
│   ├── app/build.gradle            # Android build config, signing, ML Kit dep
│   ├── build.gradle                # Root Gradle config (SDK versions, Kotlin version)
│   └── app/src/main/java/com/lux/lnlrules/
│       ├── MainActivity.kt
│       ├── MainApplication.kt
│       ├── voiceassistant/         # Native module: Gemini Nano + STT + TTS
│       │   ├── VoiceAssistantModule.kt
│       │   ├── VoiceAssistantPackage.kt
│       │   └── ThinkingSoundPlayer.kt
│       └── embedder/               # Native module: text embedding (unused/WIP)
├── ios/
│   ├── Podfile                     # CocoaPods config
│   └── LordsandLadsRules/
│       ├── AppDelegate.swift
│       ├── VoiceAssistant/         # Native module: Foundation Models + STT + TTS
│       │   ├── VoiceAssistantSwift.swift
│       │   ├── RCTVoiceAssistant.mm/.h
│       │   └── ThinkingSoundPlayer.swift
│       ├── Info.plist
│       ├── LaunchScreen.storyboard
│       └── PrivacyInfo.xcprivacy
├── assets/                         # Images, icons, audio files
├── patches/                        # patch-package patches (see Dependencies)
├── scripts/
│   └── generateBuildInfo.js        # Stamps git commit + version + keys (.env) into src/buildInfo.js
├── __tests__/                      # Jest tests (one file per module + App wiring smoke test)
├── __mocks__/svgMock.js            # SVG component stub for Jest
├── jest.config.js / jest.setup.js  # Jest config; setup mocks AsyncStorage and blocks network
├── .maestro/                       # Maestro E2E smoke flows (run against an installed build)
├── .github/workflows/ci.yml        # CI: lint, tests, JS bundles, Android + iOS builds
├── .githooks/pre-push              # Lint + tests before every push (enabled by `npm install`)
└── .claude/skills/                 # Project skills: release, verify-on-device
```

## Architecture Notes

- **No formal state management library** — state lives in hooks (`useContent`, `useGameAssistant`, `useConversationLoop`, `useRagIndex`); `App.js` only wires them to shell components
- **No navigation library** — tab navigation is manual via `PagerView` (Android) and horizontal `ScrollView` (iOS)
- **Content is fetched from GitHub** — rules and expansion Markdown files are pulled at runtime, cached in AsyncStorage, and parsed into collapsible section trees
- **AI assistant is cloud-first with on-device fallback** — `useGameAssistant` sends the full rules to cloud Gemini when an API key is configured and "Force Local LLM" is off. On any cloud failure (offline, timeout, rate limit) it falls back to the on-device model with RAG-retrieved chunks. After a network-level failure (no HTTP response or timeout), `geminiService.isCloudLikelyOffline()` makes the assistant skip the cloud for `OFFLINE_BACKOFF_MS` (30s) so offline users aren't stuck waiting on the 15s timeout; any request that gets an HTTP response clears it.
- **Native voice modules on both platforms** — Android: Kotlin TurboModule (Gemini Nano via ML Kit, `SpeechRecognizer`, `TextToSpeech`). iOS: Swift module (Foundation Models, `SFSpeechRecognizer`, `AVSpeechSynthesizer`). Both are exposed through the same spec, `src/specs/NativeVoiceAssistant.ts`.
- **TurboModule (New Architecture)** — the native bridge uses React Native's TurboModule system with a TypeScript codegen spec at `src/specs/NativeVoiceAssistant.ts`
- **Font scaling disabled globally** — `allowFontScaling = false` set in `index.js` for consistent layout

## Styling

- **Dark theme** — background `#121212`, primary accent `#BB86FC`, text `#E1E1E1`
- **StyleSheet-based** — all styles in `src/styles/appStyles.js` using React Native `StyleSheet.create()`
- **No theme system or design tokens** — colors and spacing are hardcoded in the StyleSheet
- **Platform-conditional styles** — `Platform.OS` checks for iOS vs Android differences (e.g., tab height, logo size, header padding)

## Build & Deploy

- **Build info stamping:** `npm run sync:build-info` runs `scripts/generateBuildInfo.js` which captures git commit hash, version, and timestamp into `src/buildInfo.js`. This runs automatically as part of `npm run build:android`.
- **IMPORTANT:** Always commit before building — the build stamps the current HEAD commit hash. Building before committing embeds the wrong (previous) hash.
- **Android build:** `npm run build:android` → signed release APK + AAB (both generated together)
- **Release artifacts:** Saved locally to `releases/v<version>/` (gitignored — not tracked in git). APK = sideload attached to GitHub Release. AAB = Play Store. Delete previous version's folder when creating a new release.
- **Android install:** `npm run install:android:release` → builds + installs via USB
- **iOS physical device:** `npx react-native run-ios --mode Release --udid <device-udid> --no-packager` → release build on connected physical device. Always prefer a physical device over the simulator. Use `xcrun xctrace list devices` to find the UDID.
- **iOS simulator (fallback):** `npm run install:ios:release` → release build on iPhone 16 Pro simulator (only use if no physical device is connected)
- **APK naming:** `lords-and-lads-rules-<versionName>.apk`
- **Signing:** Release signing via `android/keystore.properties` (gitignored)
- **Patches:** `postinstall` runs `patch-package` to apply patches in `patches/`
- **Git hooks:** `prepare` sets `core.hooksPath=.githooks`; `pre-push` runs `npm run lint` + `jest`
- **CI (`.github/workflows/ci.yml`)** runs on every push: lint, `jest --coverage`, production JS bundles for both platforms, Android debug build (generates a throwaway debug keystore), iOS simulator build (newest non-beta Xcode on the runner; full log uploaded as an artifact on failure). No secrets are used; `src/buildInfo.js` is generated with empty keys.
- **Releases:** follow the `release` skill (`.claude/skills/release/SKILL.md`)
- **Local toolchain:** Android needs JDK 17 + Android SDK (NDK `27.2.12479018`); iOS needs Xcode (selected via `xcode-select`) + CocoaPods. `.env` holds `GEMINI_API_KEY_*` and `ANDROID_CERT_SHA1_*` (see `.env.example`).

## App Identity

- **Package name (Android):** `com.lux.lnlrules` (see `android/app/build.gradle` → `namespace`)
- **Bundle ID (iOS):** `com.lux.lnlrules` (see `PRODUCT_BUNDLE_IDENTIFIER` in `ios/LordsandLadsRules.xcodeproj/project.pbxproj`); Xcode project/scheme name `LordsandLadsRules`
- **App name:** Lords and Lads Rules
- **Version:** See `package.json` → `version` and `android/app/build.gradle` → `versionCode` / `versionName`

## Test Infrastructure

- **Jest** (`npm test`, `npm run test:coverage`) — ~280 tests in `__tests__/`, one file per module: content fetch/cache/parsing, search/highlighting, Gemini client + offline backoff, RAG retrieval/compression, `useContent`, `useGameAssistant` (incl. cloud-first/on-device routing), the extracted App hooks/components, and an `App` wiring smoke test. `jest.setup.js` mocks AsyncStorage and makes `fetch` reject so no test hits the network. Screens (`MoreScreen`, `ToolsScreen`, `ContentScreen`) are not unit-tested yet.
- **Bugs get a regression test** — fix starts with a failing test (`// Regression test` markers in `__tests__/`).
- **Maestro** E2E flows in `.maestro/` (launch + tabs, search, offline cache). Run with `maestro test .maestro/` against an installed build; not run in CI yet (needs a device/emulator).
- **CI** runs lint + tests + bundles + native builds on every push; the pre-push hook runs lint + tests locally.

## UI Regression Checklist

Run on iOS (and Android where parity is expected) for any UI or layout change. Report pass/fail for each:

- **Background logo:** Is the centered background logo and semi-transparent overlay visible behind content on all tabs (Stump, L&L, Tools, More)? On Android: confirm no regression.
- **Expansion intros:** On the L&L tab, does each expansion (Jester's Gambit, Malört and Lads) show its intro paragraph above "Required Materials"?
- **Search:** Does searching highlight matches without breaking links, and does closing search restore full content?
- **Tools screen layout:** Do Tools tab sections (Nail Calculator, Game Stat Tracker, etc.) use full-width layout — not centered in a narrow strip, squished, or cut off? Compare to More tab section layout. On Android: confirm no regression.
- **Nail buttons (More screen):** Are all six nail icon images visible on the "Buy me some nails" buttons ($1, $5, $20, $50, $100, $250) on the More screen? On Android: confirm no regression.

---

## Known Gaps / Tech Debt

- No formal design token system — colors/spacing hardcoded
- Screens (`MoreScreen.js` ~2,700 lines, `ToolsScreen.js` ~680) are large and have no unit tests; `MoreScreen` is the next decomposition candidate
- Maestro flows exist but aren't run in CI
- Formatting (Prettier) not enforced; several style lint rules are off in `.eslintrc.js`
- Two `useContent` effects are intentionally trigger-only (documented `eslint-disable` lines)
- Remaining npm advisories need major upgrades: `markdown-it` 12 (fixed in 14; blocked by `react-native-markdown-display`), `linkify-it` (no fix; autolinking off), `image-size`/`glob`/`minimatch`/`fast-xml-parser` (build tooling only, blocked by RN 0.77 / Metro). Upgrading React Native is the real fix.
- RN 0.77 workarounds to remove after upgrading React Native: the `react-native-svg` Yoga patch, and the `fmt` pod built as C++17 in `ios/Podfile` `post_install` (fmt 11.0.2 doesn't compile under Xcode 26.4+ in C++20)
- No navigation library — manual tab switching
- Font scaling disabled globally — accessibility concern
