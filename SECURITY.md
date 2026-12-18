# Security Policy

## Supported version

Saan Napunta? is an active development project. Security fixes are applied to the latest commit on `main`. Older commits, downloaded debug APKs, and previously cached PWA versions are not separately supported.

## Reporting a vulnerability

Please do not publish exploit instructions, authentication tokens, financial records, receipt images, or personal data in a public issue.

Preferred reporting path:

1. Open the repository's **Security** tab.
2. Select **Advisories** → **Report a vulnerability** (private vulnerability reporting must be enabled by the repository owner).
3. Include affected version/commit, reproduction steps, impact, and a minimal proof of concept that contains no real user data.

If private vulnerability reporting is unavailable, contact the repository owner through the public GitHub profile and request a private communication channel. Do not include the vulnerability details in that initial public message.

The project owner should acknowledge credible reports promptly, assess severity, prepare a fix privately where practical, and publish remediation information after affected users can update.

## Security practices

### Secrets and credentials

- No service-account key, private signing key, OAuth client secret, password, or production token belongs in this repository.
- `.gitignore` excludes Firebase runtime config, environment files, Android/iOS signing material, service-account JSON, and platform service config files.
- Firebase browser configuration contains public project identifiers, not authorization. Data access must be enforced by Firebase Authentication, Firestore Security Rules, API restrictions, and App Check where available.
- Android release keystores and passwords must be stored outside the repository and outside build artifacts.
- The Gradle wrapper distribution is pinned with the official SHA-256 checksum.

### Browser security

- Stored user text is inserted with `textContent`, DOM properties, or `escapeHtml()` before template interpolation.
- Receipt image values must be `data:image/` URLs and are assigned through the `src` property rather than interpolated into HTML.
- Persisted and synchronized entries are reconstructed from an explicit field allowlist; unknown fields and malformed IDs, dates, amounts, timestamps, and times are rejected.
- Configuration and budget values are sanitized on every read.
- A meta Content Security Policy restricts scripts, connections, frames, workers, objects, forms, and base URLs. Inline script/style remains allowed because the generated standalone build inlines application code.
- The service worker caches the public application shell only. Expense records, profile data, and receipt photos are not added to Cache Storage.
- Public deployments without Firebase use the offline adapter; they do not present the local demo account as real Google authentication.

### Optional synchronization

- The expected Firestore path is `ledgers/{uid}`.
- Rules in `firebase/firestore.rules` require an authenticated UID matching the ledger document ID and deny every other collection by default.
- Receipt photos and profile fields are excluded from the current sync payload.
- Per-entry last-write-wins timestamps and deletion tombstones are used for merge behavior.
- Production sync must not be enabled until the deployed Firestore rules have been tested with the Firebase Emulator Suite or equivalent positive/negative authorization tests.

### Android

- Internal Activities and the actual reminder receiver are not exported.
- PendingIntents are explicit and immutable.
- Notifications are opt-in and use generic lock-screen text.
- Android automatic backup is disabled to avoid silently copying the local ledger through system backup.
- Debug APKs are excluded from Git and are not production releases.

### Dependency maintenance

- The web app has no npm runtime dependency tree.
- Firebase modules are pinned to a specific CDN version and load only when Firebase is configured.
- Dependabot checks Gradle and GitHub Actions weekly.
- GitHub Actions use minimal Pages deployment permissions.

## Required and optional environment/configuration values

The offline application requires no environment variables or credentials.

Optional real Firebase web synchronization requires a browser configuration with these public identifiers:

```text
apiKey
authDomain
projectId
storageBucket
messagingSenderId
appId
```

The runtime object is:

```js
window.SAAN_FIREBASE_CONFIG = { ... };
```

`web/js/firebase-config.js` is ignored by Git. If a deployment workflow generates it from a GitHub Actions secret, remember that the resulting values are still visible to every browser. Never place Admin SDK credentials or a service-account private key in that object.

Optional local demo synchronization can be enabled only on localhost or explicitly with:

```js
window.SAAN_ENABLE_DEMO_SYNC = true;
```

Do not enable demo synchronization on the public production site.

## Known limitations

### Browser storage is plaintext

The web build stores the ledger, profile, budgets, settings, and receipt photos in browser storage without application-level encryption. Device/browser profile access can expose it.

### Shared GitHub Pages origin

Project Pages sites under `https://axistence99.github.io/` share the same origin. Another application intentionally hosted under that account could access the same origin storage. A dedicated custom domain for Saan Napunta? would provide stronger origin isolation. Moving domains does not automatically transfer existing local data.

### Inline CSP allowances

The standalone build requires `'unsafe-inline'` for scripts and styles. This reduces CSP's ability to mitigate a future HTML-injection bug. The long-term fix is a deployed build with external scripts/styles or generated CSP hashes/nonces.

### No security response headers

GitHub Pages does not provide repository-controlled HTTP security headers. The project uses a meta CSP, but headers such as `frame-ancestors`, `Permissions-Policy`, and strict HSTS configuration require a different hosting layer or reverse proxy.

### Optional Firebase rate limiting

Firestore Security Rules provide authorization and shape checks, not per-user request-rate limits. Production deployments should use Firebase App Check, budget alerts, quotas, and monitoring. The current single-document ledger also approaches Firestore document-size limits for very large histories.

### External Firebase CDN

When enabled, Firebase JavaScript modules load from `www.gstatic.com`. The version is pinned, but the project does not currently vendor those modules or apply Subresource Integrity because they are loaded through dynamic module imports.

### Kotlin build toolchain advisory

Kotlin Gradle Plugin 2.0.21 is affected by CVE-2026-53914 involving unsafe deserialization of build-cache metadata. Gradle and Kotlin build caches plus incremental compilation are disabled in `android/gradle.properties`. Upgrade to a stable compatible Kotlin 2.4.20+ release when available and then reassess these temporary settings. Do not use shared or untrusted Gradle caches.

### Authentication persistence

Firebase Authentication manages browser token persistence. Shared or unlocked browser profiles may retain a signed-in session. Users should sign out on shared devices and protect the operating-system account.

### Receipt images

Image uploads are size-limited, decoded by the browser, downscaled, and converted to JPEG before storage. Browser image decoders remain part of the trusted computing base. Photos are not virus-scanned and should never be treated as safe server-side files if upload is introduced later.

### No custom backend rate limiter or CSRF surface

The current project has no custom HTTP API, SQL database, or cookie-authenticated server endpoint. Traditional SQL injection, server command injection, server path traversal, and cookie-based CSRF do not currently apply. They must be reassessed if a backend is added.

### No AI subsystem

The application does not send prompts to an AI model and has no AI tool execution path. AI prompt injection is not currently applicable.

## Audit checklist for releases

Before a production release:

1. Scan the full Git history for secrets.
2. Review every `innerHTML` use and confirm all interpolated values are controlled or escaped.
3. Run dependency and GitHub Actions update checks.
4. Test Firestore rules as signed-out user, owner, and different authenticated user.
5. Verify Firebase authorized domains and API restrictions.
6. Confirm no release keystore, service-account JSON, `.env`, or runtime Firebase file is tracked.
7. Test CSP in desktop, Android PWA, and iOS Home Screen mode.
8. Verify erase/delete behavior locally and, when enabled, in cloud sync.
9. Review privacy/store disclosures against actual permissions and network behavior.
10. Build Android release artifacts with a private release key or Google Play App Signing—not the debug certificate.
