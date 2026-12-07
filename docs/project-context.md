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
- `eslint` / `prettier` — linting and formatting
- `patch-package` — patches for `react-native`, `react-native-svg`, `markdown-it`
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
├── App.js                          # Root component — splash, tab navigation, voice assistant
├── index.js                        # Entry point, SafeAreaProvider, font scaling disabled
├── package.json
├── metro.config.js                 # SVG transformer config
├── react-native.config.js
├── .svgrrc.js                      # SVG transform options
├── src/
│   ├── components/                 # Reusable UI components
│   │   ├── CollapsibleSection.js
│   │   ├── EmptySearchResults.js
│   │   ├── HighlightedMarkdown.js
│   │   ├── NoWifiIcon.js
│   │   ├── Section.js
│   │   ├── TitleSection.js
│   │   ├── VoiceAssistantFAB.js
│   │   ├── VoiceAssistantModal.js
│   │   └── index.js
│   ├── screens/                    # Screen-level components
│   │   ├── ContentScreen.js
│   │   ├── MoreScreen.js
│   │   ├── ToolsScreen.js
│   │   └── index.js
│   ├── context/
│   │   └── ThemeContext.js
│   ├── hooks/
│   │   ├── useContent.js           # Content fetching, caching, search, section state
│   │   └── useGameAssistant.js     # Voice assistant state machine + cloud/on-device routing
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
├── patches/                        # patch-package patches (markdown-it, react-native, react-native-svg)
├── scripts/
│   └── generateBuildInfo.js        # Stamps git commit + version into src/buildInfo.js
├── __tests__/                      # Jest unit tests
└── .claude/
    └── agents/                     # Claude Code subagent definitions
```

## Architecture Notes

- **No formal state management library** — state is managed via React hooks (`useState`, `useEffect`, `useRef`) and lifted to `App.js`
- **No navigation library** — tab navigation is manual via `PagerView` (Android) and horizontal `ScrollView` (iOS)
- **Content is fetched from GitHub** — rules and expansion Markdown files are pulled at runtime, cached in AsyncStorage, and parsed into collapsible section trees
- **AI assistant is cloud-first with on-device fallback** — `useGameAssistant` sends the full rules to cloud Gemini when an API key is configured and "Force Local LLM" is off. On any cloud failure (offline, timeout, rate limit) it falls back to the on-device model with RAG-retrieved chunks. There is no connectivity pre-check, so offline detection relies on the request failing.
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

## App Identity

- **Package name (Android):** `com.lux.lnlrules` (see `android/app/build.gradle` → `namespace`)
- **Bundle ID (iOS):** `LordsandLadsRules` (see `ios/Podfile` → `project`)
- **App name:** Lords and Lads Rules
- **Version:** See `package.json` → `version` and `android/app/build.gradle` → `versionCode` / `versionName`

## Test Infrastructure

- **Jest** unit tests live in `__tests__/` (`npm test`): prompt building, speech sanitizing, styles, and the `useGameAssistant` hook via React Native Testing Library. Coverage is thin. Nothing covers content parsing, search, or screens yet.
- **No E2E framework** is installed (no Maestro, no Detox)
- **No CI** — tests only run locally

## UI Regression Checklist

Run on iOS (and Android where parity is expected) for any UI or layout change. Report pass/fail for each:

- **Background logo:** Is the centered background logo and semi-transparent overlay visible behind content on all tabs (Rules, Expansions, Tools, More)? On Android: confirm no regression.
- **Tools screen layout:** Do Tools tab sections (Nail Calculator, Game Stat Tracker, etc.) use full-width layout — not centered in a narrow strip, squished, or cut off? Compare to More tab section layout. On Android: confirm no regression.
- **Nail buttons (More screen):** Are all six nail icon images visible on the "Buy me some nails" buttons ($1, $5, $20, $50, $100, $250) on the More screen? On Android: confirm no regression.

---

## Known Gaps / Tech Debt

- No formal design token system — colors/spacing hardcoded
- Thin unit test coverage, no E2E tests, no CI
- App.js is a ~590-line monolith — needs decomposition
- No navigation library — manual tab switching
- Font scaling disabled globally — accessibility concern
