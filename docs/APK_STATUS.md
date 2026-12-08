# Zolo Packing: Android APK status

Audit date: 8 Dec 2026. Scope: PRD C08 ("Website exposes approved signed APK, version, size, checksum and install
guidance; app connects to same API") and SAD §7.

## Answer in one line

**No APK exists.** The Capacitor Android project is set up for the new storefront, but no APK has ever been built,
signed, installed or tested. Building one is blocked by tooling (no Android SDK) and by an owner decision (who holds
the release signing key).

## Checklist

| Question | Answer | Evidence |
|---|---|---|
| Capacitor configured? | ✅ Yes, new storefront only | `apps/storefront/capacitor.config.ts`: appId `com.zolopacking.app`, appName "Zolo Packing", `webDir: dist`, `allowMixedContent: false` |
| Android project generated? | ✅ Yes | `apps/storefront/android/` with `gradlew`, `app/build.gradle`, `variables.gradle` (minSdk 24, compile/target SDK 36). Web assets synced to `app/src/main/assets/public` |
| Live site (`/src`) has an Android shell? | ❌ No | No Capacitor dependency in the root `package.json` |
| Connected to the backend? | ⚠️ Configured, not verified | The app calls `VITE_API_BASE_URL` (`src/lib/api.ts:8`). The default is the relative path `/api/v1`, which **will not work inside an APK**. The public HTTPS API URL must be set at build time, and no production API URL exists yet because the new API is not deployed |
| APK built? | ❌ No | `./gradlew assembleDebug` fails: the Android Gradle Plugin 8.13.0 can't be downloaded (`dl.google.com` 403 through the sandbox proxy) and no Android SDK is installed. No `.apk` anywhere on disk |
| Installed or tested on a device or emulator? | ❌ No | |
| Release signing configured? | ❌ No | `app/build.gradle` has no `signingConfigs`. Keystores are correctly gitignored (`*.keystore`, `keystore.properties`). **No signing owner has been named** (PRD §9) |
| Version | Placeholder | `versionCode 1`, `versionName "1.0"` (`app/build.gradle:10-11`) |
| Build type | n/a | Release has `minifyEnabled false` |
| Download page? | ✅ Yes, honest empty state | Storefront `/download-app` shows "Not available yet" plus install guidance, and will show version, size and checksum once a release exists (`audit-screenshots/new-download-app-mobile.png`) |
| Release metadata API | ✅ Yes | `GET /api/v1/releases/android` returns the newest active `AppRelease` (`versionName`, `versionCode`, `fileUrl`, `sizeBytes`, `sha256`, `minAndroidVersion`, `releaseNotes`) |
| App Releases admin module? | ❌ No | No admin screen or endpoint creates or activates an `AppRelease`. A release would have to be inserted by hand in the database |
| Update support | ❌ No | The app does not compare its `versionCode` with `/releases/android` or prompt to update. No Play Store or in-app update |
| Secure token storage on device | ❌ No | The refresh token is held in memory only, so users must sign in on every cold start. SAD §6 requires OS-backed secure storage |
| Dependency consistency | ⚠️ Mismatch | `@capacitor/cli` 8.6.3 vs `@capacitor/core` and `@capacitor/android` 9.1.1 (installed versions). Capacitor expects matching majors, so `cap sync` may misbehave |
| Push notifications, deep links | ❌ Not configured | SAD §8 asks to confirm plugin support before production |

**Android completion: 44%** (4 of 9 C08 clauses: Capacitor shell, project, download page, release API. Missing: built
APK, signing, checksum publishing, device test, admin publishing).

## What it takes to ship the first APK

| Step | Who | Depends on |
|---|---|---|
| 1. Name the signing owner, then generate an upload or release keystore and store it outside git (CI secret or password manager) | **Shivam** | — |
| 2. Align `@capacitor/cli` to 9.x | Dev | — |
| 3. Deploy the new API to a public HTTPS URL | Dev + hosting | Deploy pipeline (see REMAINING_TASKS P0-3) |
| 4. Add secure storage for the refresh token (Keystore-backed plugin) | Dev | — |
| 5. Build on a machine or CI runner with JDK 21 and Android SDK 36: `VITE_API_BASE_URL=https://<api>/api/v1 npm run android:sync`, then `./gradlew assembleRelease` with signing from env | Dev / CI | 1–4 |
| 6. Verify the signature (`apksigner verify`), record SHA-256 and size | Dev | 5 |
| 7. Install on 2+ physical devices (Android 7 and a current version). Test sign-in, cart sync with the web, checkout, and an upgrade over the previous build | QA | 5 |
| 8. Upload the APK to immutable HTTPS storage and insert or activate the `AppRelease` row (or build the admin module first) | Dev | 6–7 |
| 9. Add a version check on launch against `/releases/android` | Dev | 8 |

This sandbox cannot do step 5, because the Android SDK and Google's Maven repository are blocked here. A GitHub
Actions runner with `setup-java` and `android-actions/setup-android` can.
