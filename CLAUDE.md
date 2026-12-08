# Lords and Lads Rules App

React Native app (iOS App Store + Google Play) that renders the Lords and Lads and Stump rulebooks from GitHub Markdown, with tools and an AI rules assistant ("Clinks").

**Read `docs/project-context.md` before starting work.** It has the stack, architecture, file layout, and build commands.

## Communication

Short and direct. Make reasonable calls and keep moving; only ask when a decision is consequential and genuinely unclear (product direction, irreversible side effects, store submissions).

## Hard rules

- **Tests are required.** Any behavior change ships with tests in `__tests__/`. Bug fixes start with a failing test. `npm test` and `npm run lint` must pass before pushing — the pre-push hook (`.githooks/pre-push`) and CI (`.github/workflows/ci.yml`) enforce this. Never bypass with `--no-verify`.
- **Commit every logical unit of work** with a descriptive message. Don't leave uncommitted changes at the end of a task. Push when the task is done.
- **Commit before building.** Builds stamp the HEAD commit into `src/buildInfo.js`; building first embeds the wrong hash.
- **Physical device over simulator/emulator** whenever one is connected (`adb devices`, `xcrun xctrace list devices`).
- **Never commit secrets.** `.env`, `android/keystore.properties`, and `*.keystore` are gitignored; keys reach the app only via `scripts/generateBuildInfo.js`.
- **Don't run Xcode's "Update to recommended settings"** on the project without checking each change — `ENABLE_USER_SCRIPT_SANDBOXING = YES` breaks CocoaPods/RN build phases.

## Working approach

- Work directly in the main session. Use subagents only for genuinely parallel or context-heavy work (broad searches, independent test-writing, a second-opinion review).
- Before opening a PR or releasing: run `/code-review` on the diff, and `/security-review` when the change touches networking, secrets, permissions, or native modules.
- UI changes: verify on a device with the `verify-on-device` skill and walk the UI Regression Checklist in `docs/project-context.md`.
- Releases: use the `release` skill (`.claude/skills/release/`).

## Keep docs current

When a change affects anything documented in `docs/project-context.md` (deps, structure, build commands, architecture, known gaps, regression checklist, app identity), update it in the same change and mention it in your summary.
