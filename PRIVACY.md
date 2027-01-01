# Privacy Policy — Saan Napunta?

Saan Napunta? is an offline-first personal expense tracker. Core tracking works without an account or network connection. Optional cloud synchronization is available only when the deployment owner configures Firebase and the user chooses to sign in.

## Analytics and advertising

The application contains no advertising SDK, behavioral analytics, cross-site tracking, or crash-reporting service. GitHub Pages, the browser, an app store, or an optional authentication provider may maintain their own operational logs under their own policies.

## Information entered by the user

The app can store:

- First and last name
- Optional birthdate
- Province
- Optional sex at birth
- Occupation
- Expense amount, category, item, description, date, and spending time
- Budget values and theme/settings preferences
- Optional receipt photos
- Saved purchase templates (item, amount, category, and description)
- Recurring expense reminders and their due dates

Birthdate and sex at birth are not required for expense tracking. Profile fields remain local and are excluded from the current ledger synchronization format.

## Local storage

### Web/PWA

The browser stores data under this site's origin using:

- `saan-napunta-entries` — expense ledger and deletion tombstones
- `saan-napunta-config` — profile, budgets, theme, and preferences
- `saan-napunta-media` — compressed receipt photos
- `saan-napunta-saved-purchases` — reusable purchase templates stored only on this device
- `saan-napunta-recurring` — recurring expense reminders stored only on this device
- Firebase-managed browser storage only when real Firebase sign-in is configured and used

Browser storage is not encrypted by the application. Anyone with access to the unlocked browser profile or device may be able to inspect it. Clearing site data, using private browsing, browser storage eviction, or changing to a different domain can remove or isolate this data.

### Native Android prototype

The Android prototype stores its ledger and preferences in the app-private `SharedPreferences` file `saan_napunta_prefs`. Android system backup is disabled for the application. The optional daily reminder reads only the local ledger to decide whether a generic notification is needed.

## Optional Google sign-in and synchronization

When Firebase is not configured, public deployments remain offline-only and do not imitate Google authentication. If Firebase is configured and the user signs in, the app may process:

- Firebase user ID
- Google display name and email address
- Expense ledger fields and synchronization timestamps
- Deletion tombstones used to synchronize removals

Receipt photos, saved purchase templates, recurring reminders, and profile fields are excluded from the current synchronization payload. Firestore access must be protected by rules requiring `request.auth.uid` to match the ledger document ID.

Signing out stops synchronization but does not delete local data. Erasing all data removes local expense content and, after synchronization, replaces cloud expense content with deletion tombstones that contain no amount, category, item, or description.

## Permissions

### Web/PWA

The browser may request permission only when a feature needs it, such as choosing/capturing a receipt image or enabling recurring expense notifications. Notifications use a generic message and are only checked while the app is open. PWA installation itself does not grant access to contacts, location, or advertising identifiers.

### Android

The native Android prototype declares:

- `POST_NOTIFICATIONS` — requested on Android 13+ only after the user enables reminders
- `RECEIVE_BOOT_COMPLETED` — restores a reminder the user already enabled after reboot

The reminder is disabled by default. Its notification is generic and does not include an expense amount or budget. The current native prototype does not request contacts or location permissions.

## Data sharing

The app does not sell personal information. Data leaves the device only through an explicitly enabled synchronization provider or when the user intentionally shares/copies information using operating-system features.

## Deleting data

Use **Settings → Erase all data**, uninstall the native app, or clear browser site data. If signed in, allow synchronization to complete so deletion tombstones reach the cloud ledger, then sign out. See [web/delete-data.html](web/delete-data.html) for additional instructions.

Expense backup files contain unencrypted expense records and deletion tombstones. They exclude photos, saved purchases, recurring reminders, profile information, and settings. Store these files securely.

## Security limitations

This is an active development build. Local browser data and Android SharedPreferences are not application-level encrypted. Users should protect their device and browser profile with operating-system security controls and avoid entering information they do not want stored locally.

## Questions and security reports

For ordinary privacy questions, open a repository issue without including private financial data. For vulnerabilities, follow [SECURITY.md](SECURITY.md) and do not publish exploit details in a public issue.
