# Virtual Human Clone — Mobile Application (React Native + Expo)

Standalone React Native + Expo TypeScript client sharing the same FastAPI `/api/v1` backend, PostgreSQL database, user IDs, encrypted storage, and JWT + refresh token authentication as the React + Vite web frontend.

## Capabilities Implemented
- Shared Axios client (`src/api/client.ts`) with `expo-secure-store` token persistence (and web fallback) plus automatic `/auth/refresh` token rotation on `401`.
- Device capability detection (`src/utils/capabilities.ts`) using `expo-device`, `expo-camera`, `expo-secure-store`, and iOS Pro LiDAR model identification (`recommendedScanMode`: `lidar-ready` | `camera-guided` | `manual-fallback`).
- Full mobile workflows:
  - Email/password login + conditional TOTP MFA code prompt (`X-MFA-Required: true`) and registration with explicit GDPR consent (`POST /auth/register`).
  - Digital Human Dashboard (`GET /dashboard/`), GDPR export/consent state, and detected hardware capabilities.
  - Body Measurements (`GET/PATCH /clone/`), versioned history (`GET /clone/measurements/history`), clothing size recommendations (`GET /clone/size-recommendation`), and camera/photo face upload (`POST /clone/face-photo`).
  - Fashion Intelligence (`POST /fashion/outfit-recommendation`, `GET /fashion/brands/compare`, `GET /fashion/currency/convert`, `GET/POST /fashion/wardrobe`).
  - Healthcare Documents (`GET/POST /healthcare/records` via `expo-document-picker`, clearly distinguishing non-diagnostic AI explanations from clinical findings).
  - AI Personal Assistant (`GET /assistant/prompts`, `GET /assistant/conversations`, `POST /assistant/chat` SSE parsing).

## Running Locally
```bash
cd mobile
cp .env.example .env
npm install
npx expo start
```

For native iOS/Android builds (`ios/` and `android/` are generated via `npx expo prebuild --no-install`):
- **iOS**: Requires macOS + Xcode + CocoaPods (`cd ios && pod install && npx expo run:ios`).
- **Android**: Requires Android Studio / Android SDK + `adb` (`npx expo run:android`).
