# Saan Napunta?

Saan Napunta? helps you record Philippine peso expenses, set budgets, and understand where your money goes. The web app works offline after the first successful load, so you don't need an account or a constant internet connection for everyday tracking.

> **Development status:** This is an active prototype, not a finished product. Screens, storage formats, and features may still change between commits.

## What you can use today

### Web app and PWA

The web version is the most complete build. It uses vanilla HTML, CSS, and JavaScript, with data stored in browser `localStorage`.

You can:

- Add, edit, inspect, and delete expenses
- Save purchase details on this device and reuse them for a new expense
- Repeat a previous expense and choose suggested or frequent items
- Search expenses by item, description, category, and date
- Download and merge a JSON expense-record backup
- Set recurring expense reminders and review them before recording
- Record amount, category, item, description, date, and spending time
- Attach up to three local receipt photos
- Use nine quick categories: Food, Transport, Bills, Load/Data, Groceries, School, Health, Fun, and Other
- Set independent daily, weekly, monthly, and yearly budget defaults
- Override the budget for one exact day, week, month, or year
- Review Day, Week, Month, and Year totals
- View category analytics and an interactive spending graph in Records
- Select multiple dates in the Records calendar
- Choose from Philippine Cash, Goldrora, Monochrome, Light, and Dark themes
- Install the app as a PWA and reopen it offline
- Use Add Expense and Records Home Screen shortcuts on supported Android browsers

The app currently supports Philippine pesos only. The data model keeps currency handling separate so more currencies can be added later.

### Native Android prototype

The Android version uses Kotlin, plain `Activity` classes, programmatic Views, and JSON stored in private `SharedPreferences`. It includes:

- Native expense entry and editing
- Android launcher shortcuts
- A spending summary Home Screen widget
- An optional daily reminder when no expense has been recorded

**Important:** The native Android prototype does not yet match every screen and theme in the web app. If you want the current full interface on a phone, install the PWA.

### Optional sync

The sync architecture supports Google authentication and Firestore, but real cloud sign-in must be configured by the deployment owner. Public builds without Firebase configuration remain offline-only and hide Google sign-in controls. Receipt photos and profile fields are not part of the current sync payload.

## Project layout

```
saan-napunta/
├── README.md
├── LICENSE
├── PRIVACY.md
├── CREDITS.md                 # creator, testers and product feedback credits
├── .gitignore
├── docs/
│   ├── ARCHITECTURE.md
│   ├── STORE_LISTING.md
│   ├── CODEBASE_GUIDE.md
│   ├── APP_BLUEPRINT.md
│   ├── SYNC.md
│   ├── SPECIFICATIONS.md
│   └── TESTING.md
├── tools/
│   └── build_web_preview.py
├── .github/
│   └── workflows/
│       └── deploy-pages.yml
├── web/
│   ├── index.html              # generated standalone build (inlined CSS + JS)
│   ├── index.template.html     # readable HTML source template
│   ├── delete-data.html        # data deletion instructions (Play / Apple / Meta)
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── app.js
│       ├── sync.js             # optional account + sync layer
│       └── firebase-config.example.js
└── android/
    ├── README.md
    ├── settings.gradle.kts
    ├── build.gradle.kts
    └── app/
        ├── build.gradle.kts
        └── src/main/
            ├── AndroidManifest.xml
            ├── java/com/example/saannapunta/
            │   ├── MainActivity.kt
            │   ├── EntryActivity.kt
            │   ├── ExpenseStore.kt
            │   └── GradientBackgroundView.kt
            └── res/
                ├── drawable/
                ├── values/
                └── xml/
```

This tree is a quick map of the core files. See `docs/CODEBASE_GUIDE.md` for the complete, current file list.

## Install the web app

Use the device-aware installer:

https://axistence99.github.io/Saan-Napunta-expenseTracker/install.html

On supported Android and desktop browsers, the page opens the browser's official install prompt. On iPhone and iPad, it shows the Safari Share and Add to Home Screen steps.

If you open the installer inside Messenger, Instagram, or another in-app browser, open the page in Chrome or Safari first. In-app browsers usually don't expose PWA installation.

## Run the web app locally

```bash
python3 -m http.server 8080 --directory web
# open http://localhost:8080
```

Edit these source files:

- `web/index.template.html`
- `web/css/styles.css`
- `web/js/app.js`
- `web/js/sync.js`

Then regenerate the standalone page:

```bash
python3 tools/build_web_preview.py
```

`web/index.html` is generated. Don't edit it by hand.

## Build the Android prototype

```bash
cd android
./gradlew assembleDebug          # or open the android/ folder in Android Studio
adb install app/build/outputs/apk/debug/app-debug.apk
```

Requirements:

- JDK 17
- Android SDK 35
- `minSdk` 26

The daily reminder is disabled by default. On Android 13 and newer, the app requests notification permission only after the user enables reminders. The manifest also declares reboot access so Android can restore a reminder the user already enabled.

The generated debug APK is for trusted testing only. Don't publish it to Google Play. A store release needs a permanent package ID, release signing, and Google Play App Signing.

## Common gotchas

- **Browser data is origin-specific.** Moving to a custom domain won't automatically transfer local expenses or photos.
- **Clearing browser site data deletes local records.** The JSON backup covers expense records and deletion tombstones, not photos, saved purchases, recurring reminders, profiles, or settings.
- **Installed PWAs update when opened online.** Offline launches use the last cached version.
- **The Android prototype and PWA are different builds.** Web pushes don't update a native APK.
- **Firebase browser configuration is not authorization.** Firestore rules and authentication protect cloud data.
- **Receipt photos, saved purchases, and recurring reminders stay local.** They aren't included in the current cloud sync format.
- **Recurring notifications need permission and an open app.** Browsers may not deliver them while the app is closed.

## Documentation

| File | Read it when |
| --- | --- |
| [docs/CODEBASE_GUIDE.md](docs/CODEBASE_GUIDE.md) | You need to find or change code. It explains the project structure and key functions. |
| [docs/APP_BLUEPRINT.md](docs/APP_BLUEPRINT.md) | You need the current screen, layout, content, and interaction rules. |
| [docs/SYNC.md](docs/SYNC.md) | You are working on accounts, merge behavior, Firebase, or offline sync. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | You need the rendering pipeline, cache, skeleton, and optimistic-write design. |
| [docs/SPECIFICATIONS.md](docs/SPECIFICATIONS.md) | You need product rules, categories, installation behavior, or platform constraints. |
| [docs/TESTING.md](docs/TESTING.md) | You are testing a change or preparing a release. |
| [docs/STORE_LISTING.md](docs/STORE_LISTING.md) | You are filling out Google Play or App Store listing details. |
| [docs/PWA.md](docs/PWA.md) | You are working on installation, shortcuts, offline caching, or widgets. |
| [docs/ANDROID_REMINDERS.md](docs/ANDROID_REMINDERS.md) | You are changing the native daily expense reminder. |
| [SECURITY.md](SECURITY.md) | You need security practices, limitations, configuration, or reporting guidance. |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | You need the security audit scope, findings, and remediation status. |
| [ios/README.md](ios/README.md) | You are planning the future native iOS app, WidgetKit, or App Intents. |
| [CREDITS.md](CREDITS.md) | You want to see who created, tested, or gave feedback on the app. |

## Privacy

By default, expense records stay in browser `localStorage` or Android `SharedPreferences`. Optional Firebase sync can send the expense ledger only after it is configured and the user signs in. Receipt photos and profile fields remain local in the current implementation.

Read [PRIVACY.md](PRIVACY.md) before enabling cloud sync or publishing a store build.

## Credits

Created and maintained by **Aleksis Ong**.

Application testing was provided by **Geraldine Camarines** and **Xanjo Opeña**. Geraldine Camarines also contributed product suggestions and feedback.

See [CREDITS.md](CREDITS.md) for the full acknowledgments.

## About the Developer

I'm **Aleksis Ong**, a developer who built **Saan Napunta?** to help people track expenses and budgets offline.

## License & Ownership

© 2026 Aleksis Ong. All Rights Reserved.

The original code is visible for showcase and portfolio purposes. You may not copy, modify, distribute, or reuse it without prior written permission, except where applicable law or other binding terms permit. See [LICENSE](LICENSE) for details.
