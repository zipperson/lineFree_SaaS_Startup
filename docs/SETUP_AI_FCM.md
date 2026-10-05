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
5. Railway: the filesystem is ephemeral, so instead of a file either:
   - paste the JSON contents into a variable and write it to a temp file at
     boot (ask and I'll add that loader), **or**
   - mount it as a file via a Railway volume.
   For a demo, local file + local API is simplest.

Restart the API. You should see `FCM initialized.` in the logs instead of
`FCM disabled`.

### 3. Mobile side — connect the app to Firebase
Install the FlutterFire CLI once, then configure:

```powershell
dart pub global activate flutterfire_cli
cd apps/mobile
flutter pub get
flutterfire configure
```

`flutterfire configure`:
- asks which Firebase project to use (pick the one from step 1),
- registers the Android (and iOS) app,
- generates `lib/firebase_options.dart` and the native config
  (`android/app/google-services.json`, iOS plist).

Then update `PushService.initApp()` to pass the generated options (I can do this
once the file exists), and run:

```powershell
flutter run --dart-define=API_URL=http://<your-LAN-ip>:3001
```

On first launch the app asks for notification permission, grabs the FCM token,
and registers it via `POST /me/fcm-token`. Call-next / reservation events then
push to the device.

### Android note
FCM on Android needs the Google Services Gradle plugin. `flutterfire configure`
usually sets this up; if the build complains, add to
`android/app/build.gradle`: `apply plugin: 'com.google.gms.google-services'`
and the classpath in `android/build.gradle`. I can wire these once the config
files are generated.

---

## What to send me after you do your parts
- "AI key is set" → I'll run a live `/ai/chat` test to confirm tool-calling works.
- "Firebase configured" (i.e. `lib/firebase_options.dart` exists) → I'll finish
  the mobile init (pass `DefaultFirebaseOptions`), wire the Android Gradle
  plugin if needed, and verify the token registers.
