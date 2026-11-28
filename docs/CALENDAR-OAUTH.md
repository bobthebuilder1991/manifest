# Personal Google Calendar authorization

## Authorization path and documentation check

Checked official documentation on 2026-11-28:

- [Replit connector management](https://docs.replit.com/replitai/managing-connectors) describes member-/workspace-owned connections, not delegation from arbitrary app identities.
- [Replit integrations overview](https://docs.replit.com/features/integrations/overview) states connections are tied to the builder's Replit account and reusable across their apps.
- The installed connector skill/SDK exposes connector proxy access to attached Replit connections; no supported Clerk-user delegation contract was found. A documentation search summary suggested end-user delegation, but the actual cited pages do not document that API. Do not treat that summary as an authorization boundary.
- [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) documents dedicated OAuth client registration, exact redirect matching, offline access, state, granular scope checks, refresh and revocation.
- [Google PKCE sample](https://github.com/googleapis/google-auth-library-nodejs/blob/main/samples/oauth2-codeVerifier.js) documents S256 code challenge/verifier usage.

Decision: use a dedicated Google OAuth web client. Keep Clerk authentication unchanged. Never fall back to the builder's connector or to a shared Google account. No new Replit connector installation is required.

## Required setup

1. In Google Cloud, enable **Google Calendar API**. Configure the OAuth consent screen and permitted test users/audience. For broader use, satisfy Google's consent-screen verification and sensitive-scope requirements.
2. Create an OAuth client with application type **Web application**.
3. Register the **exact** HTTPS callback URI:
   `https://<your-app-host>/api/manifest/calendar/callback`
   Use the preview host for development, and separately register a published/custom host only when authorized to deploy. The server does not infer a trusted callback from request headers.
4. Set these server-only values through **Tools > Secrets** (or the secure configuration form). Never paste values into chat, source files, client `VITE_*` variables, or a task:
   - `GOOGLE_CALENDAR_CLIENT_ID`
   - `GOOGLE_CALENDAR_CLIENT_SECRET`
   - `GOOGLE_CALENDAR_REDIRECT_URI` — the exact registered callback above
   - `CALENDAR_TOKEN_ENCRYPTION_KEY` — a **separate**, cryptographically random 32-byte value encoded as standard base64 (44 characters, ending `=`). Generate it securely in a password manager or your secret-management system. Do not reuse the Clerk, session, connector or AI secret.
5. Apply the additive schema using `pnpm --filter @workspace/db run push` in development. The post-merge script performs the same setup. Follow the project's normal migration process for other environments; no production migration or deployment was performed here.
6. Restart the API workflow. Open Settings as a signed-in user, press **Connect Google Calendar**, choose the intended Google account and grant consent. Use the app in a top-level browser; Google can reject embedded consent webviews.

Keep development and production credentials and encryption keys separate. Back up the encryption key using approved secret-management procedures. Never rotate/remove it while expecting old ciphertext to remain decryptable: disconnect/revoke first or perform a controlled decrypt/re-encrypt migration. There is deliberately no plaintext or session-secret fallback. If a key is lost, users can disconnect locally without decrypting; they must also remove access in their Google Account permissions and reconnect after configuration is repaired.

## Security contract

- Only the signed-in Clerk owner can inspect/connect/disconnect a connection. Ownership is never supplied by a request body.
- OAuth state is random, hashed at rest, one-use and ten-minute-lived, owner-bound and bound to a Secure, HttpOnly, SameSite=Lax browser cookie. PKCE uses S256 and an encrypted verifier. A new authorization attempt supersedes the user's previous attempt. Callback errors never echo Google codes or raw provider responses.
- The callback must also have the initiating user's Clerk session. A logged-out or different user cannot complete it; sign in as the original user and start again if needed.
- Access and refresh tokens are server-only AES-256-GCM ciphertext with owner ID as authenticated associated data. Tokens are stored separately from app definitions/records/conversation; no token is returned in status, sent to a model, included in exports or logged. Request logging strips callback query strings.
- Only `openid email` and `calendar.events` are requested. Google may offer granular consent; no connection is saved without the required Calendar scope and offline refresh token. The account label is fetched from Google's authenticated userinfo endpoint, not caller input.
- Calendar reads require the owned app, declared permission, explicit current app grant and the owner's own connection. Reading is manual in the UI. No events are generated or described as live when configuration/access is missing.
- Every write requires a five-minute confirmation for the exact server-stored title/start/end, unique event ID, owner, app/version and connection generation. Confirmation request fields cannot replace the prepared payload. No attendees are accepted; `sendUpdates=none` prevents invitations.
- Disconnect, reconnection/account changes, invalid authorization and app permission changes invalidate pending confirmations. Definition/version changes also prevent an old confirmation from being used. Legacy unbound confirmations cannot be used.
- Database owner locks serialize callbacks, refresh, grant changes, disconnect and Calendar requests across processes. App row locks protect current grants/definition during requests. Refresh invalid-grant and API 401 clear local authorization; transient errors do not erase the account. Provider calls time out after 15 seconds. External writes never retry automatically.
- Confirmations are consumed for provider rejection, timeout, malformed responses and refresh failures. If a process/database fails around an external write, the stable provider event ID prevents creation of a second event on a retry. Users must check Calendar before preparing another event after an ambiguous result.
- Disconnect removes local tokens and pending authorization even when remote revocation cannot be confirmed. The UI explicitly instructs the user to remove access in Google Account permissions if necessary.

## Evidence and limitations

The automated suite uses a mock provider and disposable app/user fixtures; it never creates real events. It covers two-user isolation, absent credentials, denied grants/consent, invalid/browser-mismatched/foreign/expired/replayed callbacks, PKCE, encryption tampering/owner binding, refresh serialization and failures, disconnection, remote revocation failure, account switching, exact-payload confirmations, permission revoke/regrant, confirmation replay/expiration/concurrency and provider failures/ambiguous writes. Adapter tests mock HTTP to verify Google endpoints and sanitized errors.

Verification on 2026-11-28: root `pnpm run typecheck` passed. The API suite passed 14 tests with four opt-in AI tests skipped. The bounded concurrency regression queues twice the pool capacity behind an owner lock for both Calendar reads and app updates, and verifies those requests and an unrelated user's database query complete without pool exhaustion. Locked paths use the transaction's selected app row, never a nested global-pool lookup. A focused signed-in browser pass confirmed the Settings blocker and disabled Connect button before and after reload, owner-scoped status with no token fields, and HTTP 503 with no authorization redirect when configuration is absent. Successful Google consent/connect/disconnect and Calendar-panel event actions were exercised with the mock provider at the HTTP/service layer, not against real Google accounts in the browser.

Live credentials were absent at implementation time. Mock success is not evidence of Google consent, live refresh/revocation or real-account reads. Complete live acceptance only after the secrets are configured and each test user authorizes their own account; use a manual read-only load. No real event may be created without a separate explicit confirmation of that exact event in the UI.

Standalone Calendar exports remain blocked. This work adds authorization only to the Manifest companion, not independently installable Calendar applications.
