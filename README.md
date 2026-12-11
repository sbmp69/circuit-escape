# Circuit Escape

A mobile puzzle/arcade game built with TypeScript, Vite, and Capacitor for Android.

## Tech Stack

- **Frontend**: TypeScript + Vite
- **Mobile Runtime**: Capacitor 9 (`@capacitor/android`, `@capacitor/haptics`)
- **CI/CD**: GitHub Actions (`.github/workflows/build-apk.yml`)

## Local Development

```bash
npm install
npm run dev
```

## Build & Android Sync

```bash
npm run build
npx cap sync android
```

To build the debug APK locally (requires JDK 17+):

```bash
cd android
./gradlew assembleDebug
```

The output APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Automated Builds (GitHub Actions)

Every push to `main` (or manual trigger via **Actions → Build Android APK**) automatically builds and uploads:
- `circuit-escape-debug-apk` (`app-debug.apk`)
- `circuit-escape-release-aab` (`app-release.aab`)
