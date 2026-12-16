# Security Audit — 2026-08-23

## Scope

Reviewed:

- Vanilla web/PWA HTML, CSS, JavaScript, manifest, service worker, installation and deletion pages
- Optional Firebase authentication/synchronization adapter
- Native Android Kotlin source, manifest, resources, widget, shortcuts and reminder receivers
- Python build/inlining script
- GitHub Pages Actions workflow
- Gradle wrapper/build configuration
- Repository files and complete Git history for common secret formats

The project has no custom server, SQL database, server-side session, cookie-authenticated API, or AI subsystem.

## Methodology

- Manual source review of trust boundaries, storage, rendering, authentication and authorization
- Search for credentials, private keys, API tokens and suspicious filenames
- Full Git-history pattern scan for common private-key, GitHub, Google, AWS and Slack token formats
- Review of every risky browser sink (`innerHTML`, image `src`, dynamic imports, storage parsing)
- Validation of service-worker request handling and cache contents
- Android manifest/exported component, PendingIntent, backup and permission review
- Dependency inventory and known Firebase advisory threshold review
- JavaScript syntax, HTML duplicate-ID, JSON and Android XML validation

## Executive summary

No committed secret, private key, hard-coded password, SQL injection path, server command execution path, custom API authorization bypass, or AI prompt-injection path was found.

The highest practical risks are local browser data being stored in plaintext, all project Pages under the same `axistence99.github.io` origin sharing browser storage, and the optional Firebase backend depending on correctly deployed rules. These limitations are documented in `SECURITY.md`.

## Findings and remediation

| ID | Severity | Finding | Status |
|---|---|---|---|
| SEC-01 | High if sync enabled | Firebase data would be unsafe if deployed with permissive/default rules | Added deny-by-default UID-bound rules; deployment and emulator testing still required |
| SEC-02 | Medium | Public site presented a mock/demo account as “Continue with Google” when Firebase was absent | Fixed: production uses an offline-only adapter and hides Google controls |
| SEC-03 | Medium | No Content Security Policy | Fixed with a restrictive meta CSP compatible with the standalone build; inline allowance remains a limitation |
| SEC-04 | Medium | Persisted/synced entries retained unknown remote fields through object spread | Fixed: explicit field allowlist and malformed record rejection |
| SEC-05 | Medium | Web ledger/profile/photos are plaintext and share the GitHub user-site origin | Documented; long-term custom domain and optional encryption/backup design recommended |
| SEC-06 | Medium | Android automatic backup could copy the private SharedPreferences ledger | Fixed: Android backup disabled and unused backup rule removed |
| SEC-07 | Low | Reminder reschedule receiver was externally reachable | Fixed: receiver marked non-exported; actual alarm receiver already private |
| SEC-08 | Medium | Gradle distribution lacked a pinned checksum | Fixed with official Gradle 8.7 SHA-256 checksum |
| SEC-09 | Low | Secret/signing-file ignore coverage was incomplete | Fixed: environment, keystore, certificate, Firebase service and admin files ignored |
| SEC-10 | Low | No automated dependency update configuration | Fixed: weekly Dependabot checks for Gradle and GitHub Actions |
| SEC-11 | Medium | Privacy policy contradicted optional sync, current permissions, storage and removed CSV behavior | Fixed: policy rewritten to match implementation |
| SEC-12 | Medium | GitHub Pages cannot set full response security headers | Open platform limitation; meta CSP added and alternative hosting documented |
| SEC-13 | Medium | Firebase writes have no application-level rate limiter/App Check requirement | Open; enable App Check, quotas, budget alerts and monitoring before production sync |
| SEC-14 | Low | Firebase modules are loaded from an external pinned CDN without SRI | Open; vendor dependencies or use a bundled build for stronger supply-chain control |
| SEC-15 | Low | Development/debug information is visible by design | Accepted for development; remove development warnings and avoid shipping debug APKs for production |
| SEC-16 | Medium (build-time) | Kotlin Gradle Plugin 2.0.21 is affected by CVE-2026-53914 unsafe build-cache deserialization | Mitigated by disabling Gradle/Kotlin caches; upgrade to a compatible stable Kotlin 2.4.20+ release when available |

## Category review

### Secrets and credentials

- No real Firebase runtime config is tracked.
- `firebase-config.example.js` contains placeholders only.
- No private key or common provider token format was found in current files or Git history.
- APK/AAB, local Android SDK paths, keystores, environment files and service-account files are ignored.
- The automation SSH private key exists outside the repository; repository-owner key scope remains an operational concern.

### XSS and output encoding

- User-entered names, items, descriptions and legacy merchant values are escaped before HTML template interpolation.
- Toast and tooltip content use `textContent`.
- Photo previews use validated `data:image/` values and set `img.src` as a property.
- `innerHTML` remains for controlled SVG paths, skeleton markup, numeric graph markup and escaped record templates.
- No `eval`, `new Function`, or `document.write` was found.

### CSRF and cookies

- No application cookie or cookie-authenticated custom endpoint exists.
- Firebase uses SDK-managed tokens and Firestore rules rather than ambient application cookies.
- Traditional CSRF is not currently applicable. Reassess if a custom backend is introduced.

### Injection

- No SQL engine or SQL query construction exists.
- No server command execution from user input exists.
- The Python builder uses fixed repository paths and does not accept user-controlled shell arguments.
- No user-controlled filesystem path is used for reads/writes.

### File and image handling

- Web images are restricted by MIME, size and maximum count, decoded by the browser, drawn to canvas, and re-encoded as JPEG.
- Stored values must use the `data:image/` prefix.
- Photos remain local and are excluded from sync.
- Android currently uses internal app storage/SharedPreferences and requests no broad storage permission.

### Authentication and authorization

- Real web authentication activates only with explicit Firebase config.
- Public unconfigured builds are offline-only.
- Firestore rules bind `ledgers/{uid}` to `request.auth.uid` and deny all other collections.
- Native Android Google authentication and sync remain unimplemented.
- User sessions on shared browsers remain a documented risk.

### Sessions and tokens

- The app does not manually store real Firebase access tokens.
- Firebase SDK controls persistence and refresh.
- Demo session data is limited to localhost/explicit development mode.
- Sign-out leaves local data by design.

### Browser storage

- Ledger, profile, settings and photos are plaintext in browser storage.
- The app sanitizes data on read but does not encrypt at rest.
- Browser/site data deletion is irreversible.
- Service-worker cache contains only public shell assets.

### CORS and endpoints

- There is no custom API or CORS policy.
- Service worker intercepts same-origin GET requests only.
- Firebase connections are limited by CSP and backend rules when enabled.

### Unsafe deserialization

- JSON parsing is wrapped in error handling.
- Configuration and entries are sanitized.
- Unknown entry fields are discarded.
- Invalid arrays/records become an empty or filtered ledger rather than executable objects.

### Dependencies

- No npm runtime dependency manifest is present.
- OSV returned no advisory for Firebase 10.12.0; it is also above the 10.9.0 fix threshold for CVE-2024-11023. Continue regular review.
- OSV returned no advisory for AGP 8.5.2.
- OSV reports CVE-2026-53914 for Kotlin Gradle Plugin 2.0.21. The available patched line begins at 2.4.20-Beta1; this audit does not introduce a beta compiler into the release build. Shared build caches and Kotlin caching/incremental compilation are disabled as a temporary mitigation, and Dependabot monitors for a stable compatible update.
- Gradle 8.7 uses an official distribution checksum.
- GitHub Actions use official actions with minimal permissions, though release-tag pinning is weaker than immutable commit-SHA pinning.

### Information leakage

- Public source, developer name/photo and development status are intentional.
- No stack trace or storage content is rendered to ordinary users.
- Console errors may reveal implementation details but not secrets.
- Firebase email/display name is visible only in the signed-in user's Settings UI.

### Input validation

- Amount, budget, profile name, dates, spending time, province, occupation, category, photos and stored records are validated.
- Future expense date/time and out-of-range amounts are rejected.
- Server-side validation does not exist for the offline build; Firestore rules provide only coarse shape/authorization checks.

### Rate limiting

- Local actions need no network rate limit.
- Optional Firestore sync can incur abusive write volume from an authenticated client. Rules cannot provide robust per-user temporal rate limiting.
- App Check, quotas and monitoring are required before production use.

### AI prompt injection

- No AI model, prompt, tool call, retrieval system or agent endpoint exists. Not applicable.

## Validation still required before production

1. Deploy and emulator-test Firestore rules.
2. Configure Firebase authorized domains and App Check.
3. Replace the demo/debug Android package ID and debug signing with a private release process.
4. Test CSP with real Google sign-in on desktop, Android PWA and iOS Home Screen mode.
5. Add permanent automated security regression tests rather than relying only on ad hoc scripts.
6. Complete JSON backup/restore before changing domains or storage backends.
7. Consider a dedicated custom domain to isolate browser storage from unrelated GitHub Pages projects.
