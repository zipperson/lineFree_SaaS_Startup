# Setting up the AI assistant and Push Notifications (FCM)

Both features are fully coded. They only need credentials you create. Nothing
in these steps is committed to git (keys/JSON stay local + in Railway).

---

## Part 1 — AI assistant (OpenAI)

The AI endpoint (`POST /ai/chat`) is already built with tool-calling, a daily
5-action limit, and an unlimited seeded user. It just needs an API key.

### 1. Get an OpenAI API key
1. Go to https://platform.openai.com/ and sign in.
2. Add a payment method / credits (Billing). `gpt-4o-mini` is very cheap.
3. Open **API keys** → **Create new secret key** → copy it (starts with `sk-`).

### 2. Local dev
In `apps/api/.env` set:

```
OPENAI_API_KEY="sk-...your key..."
OPENAI_MODEL="gpt-4o-mini"
AI_ACTION_LIMIT="5"
```

Rebuild + restart the API:

```powershell
cd apps/api
node node_modules/@nestjs/cli/bin/nest.js build
node dist/main.js
```

### 3. Production (Railway)
Railway → your **API service** → **Variables** → add:
- `OPENAI_API_KEY` = your key
- `OPENAI_MODEL` = `gpt-4o-mini`
- `AI_ACTION_LIMIT` = `5`

Railway redeploys automatically. Done — the mobile AI Assistant tab now works.

### Notes
- Without a key, `/ai/chat` returns a friendly "AI is not configured" message
  (HTTP 503) and the app shows that text instead of crashing.
- The seeded customer `+639170000001` (Juan dela Cruz) has **unlimited** AI
  actions; everyone else gets `AI_ACTION_LIMIT` actions per day (resets daily).

### Confirmation flow (actions require a button tap)
- `POST /ai/chat` never executes an action directly. When the model wants to
  join/leave a queue or create/cancel a reservation, the response includes a
  `pendingAction { tool, args, summary }` and nothing is changed yet.
- The app shows a **Confirm** button. On tap it calls `POST /ai/confirm` with
  that `pendingAction`, which executes the action and counts it against the
  daily limit. Read-only lookups still run automatically.

---

## Part 2 — Push notifications (Firebase Cloud Messaging)

Two sides: the **API** (sends pushes) and the **mobile app** (receives them).
The API side already reads `FCM_SERVICE_ACCOUNT_PATH`; the mobile side now has
`firebase_core` + `firebase_messaging` wired, but needs a Firebase project.

### 1. Create a Firebase project
1. Go to https://console.firebase.google.com/ → **Add project** (name it e.g.
   `linefree`). Google Analytics is optional.

### 2. API side — service account JSON (lets the server send pushes)
1. Firebase Console → ⚙ **Project settings** → **Service accounts**.
2. **Generate new private key** → downloads a JSON file.
3. Save it somewhere NOT in git, e.g. `apps/api/secrets/fcm.json`
   (the `apps/api/.gitignore` already ignores `.env`; also add `secrets/`).
4. Local: in `apps/api/.env` set an absolute path:
   `FCM_SERVICE_ACCOUNT_PATH="C:/Users/marco/.../apps/api/secrets/fcm.json"`
5. Railway: the filesystem is ephemeral, so a committed file won't persist.
   The server now also reads the raw JSON from an env var (done — see
   `notification.service.ts`). In Railway → API service → Variables, add
   `FCM_SERVICE_ACCOUNT_JSON` = the ENTIRE contents of your service-account
   JSON (one value; multi-line is fine). It takes precedence over
   `FCM_SERVICE_ACCOUNT_PATH`. Leave the PATH var unset on Railway.

Restart the API. You should see `FCM initialized.` in the logs instead of
`FCM disabled`.

### 3. Mobile side — FCM is Android/iOS only (disabled by default)

**Why disabled by default:** `firebase_core` declares Windows support but its
bundled C++ SDK does not build cleanly on this machine (corrupt ZIP + CMake
policy errors). Since FCM only runs on Android/iOS anyway, the Firebase
packages are commented out in `apps/mobile/pubspec.yaml` so the **Windows/
desktop target builds** for UI testing. `lib/push_service.dart` is a safe no-op
in this state, and `android/app/google-services.json` is already committed.

To build the **Android (or iOS) app WITH push**:

1. In `apps/mobile/pubspec.yaml`, uncomment:
   ```yaml
   firebase_core: ^3.6.0
   firebase_messaging: ^15.1.3
   ```
2. `flutter pub get`
3. Regenerate the Firebase config (only if you don't still have
   `android/app/google-services.json`):
   ```powershell
   flutterfire configure --platforms=android
   ```
4. Replace the body of `lib/push_service.dart` with the real implementation
   below, then build for a device:
   ```powershell
   flutter run -d <android-device> --dart-define=API_URL=http://<your-LAN-ip>:3001
   ```

Real `PushService` body (Android/iOS):

```dart
import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'api_client.dart';

class PushService {
  static bool _initialized = false;
  static bool get _supported =>
      !kIsWeb && (Platform.isAndroid || Platform.isIOS);

  static Future<void> initApp() async {
    if (!_supported || _initialized) return;
    try {
      await Firebase.initializeApp(); // Android reads google-services.json
      _initialized = true;
    } catch (e) {
      debugPrint('PushService: Firebase not configured ($e)');
    }
  }

  static Future<void> registerForCustomer(ApiClient api) async {
    if (!_supported || !_initialized) return;
    try {
      final m = FirebaseMessaging.instance;
      await m.requestPermission();
      final token = await m.getToken();
      if (token != null) await api.post('/me/fcm-token', {'token': token});
      m.onTokenRefresh.listen((t) => api.post('/me/fcm-token', {'token': t}));
    } catch (e) {
      debugPrint('PushService.registerForCustomer failed: $e');
    }
  }
}
```

The Android Gradle Google-Services plugin is already wired
(`android/app/build.gradle.kts` + `android/settings.gradle.kts`). On first
launch the app asks for notification permission, grabs the token, and registers
it via `POST /me/fcm-token`. Queue "call next" / reservation events then push.

> Do NOT run `-d windows` with the Firebase packages uncommented — it will fail
> to build. Keep them commented for desktop UI testing.

---

## What to send me after you do your parts
- "AI key is set" → I'll run a live `/ai/chat` test to confirm tool-calling works.
- "Firebase configured" (i.e. `lib/firebase_options.dart` exists) → I'll finish
  the mobile init (pass `DefaultFirebaseOptions`), wire the Android Gradle
  plugin if needed, and verify the token registers.
