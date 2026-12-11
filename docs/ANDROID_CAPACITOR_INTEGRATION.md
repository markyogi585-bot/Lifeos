# LifeOS — Future Android (Capacitor) Integration Guide

LifeOS is engineered with a clean separation between:
1. **Pure Domain & Scheduling Engines** (`src/engines/*`, `src/domain/*`)
2. **Offline-First Persistence** (`src/db/lifeosDb.ts` using Dexie.js / IndexedDB)
3. **Platform Abstraction Layer** (`src/platform/interfaces.ts`, `src/platform/webAdapters.ts`)

## Web vs. Native Android Capabilities

| Capability | Web / PWA Runtime (`webAdapters.ts`) | Native Android Runtime (Capacitor Plugins) |
| --- | --- | --- |
| Local Notifications | Web Notifications API (active while browser runs) | `@capacitor/local-notifications` with Android Notification Channels & inline actions |
| Exact Wake-Up Alarms | Not guaranteed on web (explicitly disclosed in UI) | Custom Capacitor plugin backed by Android `AlarmManager` (`SCHEDULE_EXACT_ALARM`) |
| Background Sync / Boot Reschedule | Limited to foreground/SW lifecycle | Android `WorkManager` + `BOOT_COMPLETED` BroadcastReceiver |
| Haptic Feedback | `navigator.vibrate` where supported | `@capacitor/haptics` (`ImpactStyle`, `NotificationType`) |
| Status & Navigation Bars | `<meta name="theme-color">` sync | `@capacitor/status-bar` + `@capgo/capacitor-navigation-bar` edge-to-edge sync |
| Splash Screen | Web App Manifest standalone splash | `@capacitor/splash-screen` native Android 12+ SplashScreen API |
| Widgets & Quick Settings | Not applicable on web | Native Kotlin `GlanceAppWidget` + `TileService` reading shared preferences/SQLite bridge |

## Packaging Steps for Android

1. Install Capacitor core & Android platform:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npm install @capacitor/local-notifications @capacitor/haptics @capacitor/status-bar @capacitor/splash-screen
   ```
2. Initialize Capacitor pointing `webDir` to `dist`:
   ```bash
   npx cap init "LifeOS" "app.lifeos.personal" --web-dir dist
   npx cap add android
   ```
3. Implement `src/platform/capacitorAdapters.ts` adhering to `PlatformServices` in `src/platform/interfaces.ts` and switch runtime selection via `Capacitor.isNativePlatform()`.
4. Build and sync:
   ```bash
   npm run build
   npx cap sync android
   npx cap open android
   ```
5. Synchronize Android system bars automatically whenever `applyThemeToDocument` calls `platformServices.statusBar.syncTheme(...)` and `platformServices.navigationBar.syncTheme(...)`.
