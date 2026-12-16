# Accounts, offline sync and collaborative splits

This feature is optional. Without Firebase configuration, existing guest workspaces, calculations, Savings, reports and local backups continue working.

## Configure a deployment

1. Use Node 24.12+ (Node 24). Create a Firebase project and a **Cloud Firestore Native mode** database in **asia-south1 (Mumbai)**. Select the location before provisioning; it cannot be changed afterward. Vercel functions use `bom1` through `vercel.json`.
2. Enable **Authentication → Sign-in method → Google and Email/Password**. Add the production and preview domains under authorized domains. Configure verification/reset email templates and a valid support email. Test Google popup sign-in on the actual authorized domain; the emulator is not proof of production OAuth setup.
3. Register a Firebase web app. Copy `.env.example` to `.env.local`. Populate the public `VITE_FIREBASE_*` values. These identify the app; they are not Admin credentials.
4. In Vercel, set `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` (the full service-account JSON) and a strong random `CONTACT_INDEX_SECRET`, as server-only variables. Use the same project as the client configuration. Never prefix secrets with `VITE_`, commit them, print them or place them in JSON backups. Keep the contact secret stable: changing it invalidates existing exact-email index keys until profiles are refreshed.
5. Deploy security rules and indexes to the chosen project:

   ```sh
   npx firebase login
   npx firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
   ```

   Rules deny direct financial/profile access and all direct writes. Clients can subscribe only to heads they may read and their own notification document. The Admin-backed API performs financial and permission checks.
6. Set the public build variables in Vercel as well, rebuild a preview and complete the release checklist below. Merge/deploy only after configuration and verification. Never set emulator environment variables on a real deployment.

See Firebase's [token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [database locations](https://firebase.google.com/docs/firestore/locations) and [project quotas](https://firebase.google.com/docs/firestore/quotas). Free capacity is shared across the project, not multiplied by user count. Set usage alerts and review request/index storage usage before scaling.

## Local development and emulators

Install a Java runtime supported by the installed Firebase CLI, then:

```sh
npm ci
npm run emulators
```

Use a disposable `demo-splitxl` project. Set the commented emulator variables in `.env.local`, with fake public web values (`demo-key`, `localhost`, `demo-splitxl`, `demo-app`) and `FIREBASE_PROJECT_ID=demo-splitxl`. Run the API separately:

```sh
npm run dev:api
npm run dev
```

Vite proxies `/api` to `127.0.0.1:8788`; `SPLITXL_CLOUD_DEV_API` can override it. The API needs server variables in its process environment (Vite does not load them for `tsx`). For example:

```sh
FIREBASE_PROJECT_ID=demo-splitxl \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
CONTACT_INDEX_SECRET=local-emulator-only npm run dev:api
```

Run checks:

```sh
npm test
npm run lint
npm run build
npm run test:server-runtime
npm run test:cloud
```

`test:server-runtime` emits the API dependency graph and loads it using native Node without Vite/tsx resolution. It checks configuration and unauthenticated JSON responses without contacting Firebase, with CommonJS-to-ESM `require()` disabled to match the deployed host. Firebase Admin is pinned to 13.10.0 because the 14.x JWKS dependency requires that runtime feature. Production builds run this check automatically. `api/tsconfig.json` supplies Vercel’s function compiler with strict NodeNext resolution and ES2023 libraries; `src/lib/domain-types.ts` contains shared contracts without a Dexie/browser dependency. The build checks both the app and function configurations. Server runtime imports must use explicit `.js` extensions, including shared financial helpers.

`test:cloud` starts disposable Auth/Firestore emulators and tests real ID tokens, rules and concurrent Firestore transactions. Java must be on PATH. The regular suite skips emulator-only tests when hosts are unset. To reuse running emulators, run the emulator test directly with both host variables set.

For offline checks, build with the emulator web configuration and use `npm run preview`; development Vite is not a service-worker test. Use separate browser origins/profiles with synthetic records. Never clear an actual user's browser database to test an upgrade.

## Existing users and guest mode

An update keeps the current local session. The dismissible introduction offers Continue offline or account setup. Guests keep named friends/members and all existing offline features, without cloud ledger activity, registered-account discovery or invitations.

Registration and first cloud sign-in need connectivity. Email registration sends verification; cloud APIs require verified accounts. Google sign-in uses Google's verified email status. Password reset is available from the sign-in dialog. A cached local account still opens offline after sign-in; an expired/revoked Firebase session pauses synchronization and asks for reconnection without deleting drafts.

After verification, Account & Sync shows the profile QR and exact-email discovery switch. New QRs contain only the public profile ID. Older profile URLs are parsed for that ID without visiting their host, so preview/production links remain portable. Email lookup returns public name/ID, never the email or financial records. Phone numbers stay local contact information.

## Migration and recovery

**Sync now checks selected spaces only; it never selects the whole device.** Choose data in **Settings → Account & Sync → Choose data to sync**. Subsequent changes to selected spaces synchronize automatically online. Preview each owned space, logical byte estimate and entry count; optionally limit older personal history by date. A recovery snapshot is saved before uploads, and Data Export offers clearly labeled whole-device and account-scoped JSON backups. Automatic recovery copies are in Data Import. No other local account's private records are uploaded. Split members and referenced categories are dependencies; linked local accounts are not uploaded as private profiles.

Uploads are bounded and resumable. If interrupted, use Resume migration. The same operation IDs make retries idempotent. The original financial/member IDs and allocated paise remain unchanged. Browser-specific account references map back to the selected workspace on another device.

Local financial differences are never silently overwritten. Needs attention displays your draft and current server record. Submit my correction validates against the latest revision; Use server version saves a local recovery snapshot first and discards related drafts to those records. Other independent entries remain.

Imported backups never restore sessions, invitations or privileged operations. While cloud workspaces exist, import creates a separate offline copy with remapped domain IDs. To upload it later, explicitly set up/select sync. Restore recovery copies only after removing enabled cloud copies for that account, to avoid replaying old records into a shared ledger. Restoring saved versions keeps records created afterward.

## Friends and collaboration

Local contact, Account found, Request sent and Connected are distinct states. Lookup is manual, by exact verified email, public ID or QR. A matched email never merges records. Confirm the profile before sending a request; acceptance can link an existing local contact without replacing notes/history. Request cancellation, decline and unfriend are available. The scanner requests the rear camera on HTTPS. Denied/unavailable cameras show permission guidance and leave QR-image upload and account-ID entry available. Browser/OS permission denial cannot be overridden by the app.

Adding a connected friend to a split or savings goal publishes it, enables participant editing and sends a separate invitation. The owner can also use Sharing to publish privately and invite an accepted friend into an existing active member slot. The friend must accept the invitation in Friends. They see the existing history after acceptance; past shares remain unchanged. A declined invitation softly removes the member without deleting history, even if the space has become read-only, and notifies the owner. Saved historical shares stay attached to that member. Name-only members remain valid; registered links have a badge.

Accepted participants may view the shared ledger, add expenses/refunds/trip repayments and edit/delete their own ordinary entries. The owner manages membership, settings and final settlement. Payer and recorded-by identity are different. Final payment locks and historical review rules still apply. Disabling collaboration retains read access; removing an active registered member revokes server access. Their historical allocations remain. Removed/locked offline submissions stay as recoverable drafts.

Use separate browser profiles for different people collaborating simultaneously. This release preserves a shared space already cached by a different local account on the same origin rather than implicitly adopting that account's records or pending queue. Private account data and queues remain isolated. Browser-local access is convenience session gating, not an operating-system security boundary.

## Allowance, cleanup and deletion

Each owner can upload **5,000,000 logical data bytes**. Personal expenses, split expenses/refunds/payments and savings entries contribute to logical bytes. The financial-entry count is informational; 5,000 entries is not a cutoff. Shared data charges the owner. Metadata, indexes, receipts, tombstones and provider overhead consume additional provider storage; this is not a disk-size guarantee.

When full, local tracking continues. Uploads pause with Storage full, and space-reducing operations remain allowed. A participant sees that the owner's allowance is full. Provider read/write exhaustion is a different error with slower retries; deleting records does not reset daily provider quotas. Archiving does not free space.

Export first, then confirm Keep device copy, remove cloud copy. Removing a shared cloud space revokes participants' server access; downloaded copies cannot be recalled. Physical records/receipts are purged in bounded batches. Removing a space during final settlement is blocked until settlement finishes or can safely be canceled. Old operations are invalidated by the space epoch.

Cloud account deletion requires typed confirmation. Owned cloud spaces must be removed, friendship/discovery links are deleted, foreign memberships lose server access, and Firebase Authentication is deleted. Local history is retained as an offline workspace. Local workspace deletion remains a separate action. Signing out alone deletes neither cloud history nor pending local work.

## Verification before release

- Verify a configured preview with **two real test accounts/devices**: Google and verified email sign-in, verification/reset emails and password recovery, discovery opt-out and account switching.
- Migrate a disposable version-7 database, interrupt/resume uploads, retry acknowledged requests and test unselected/multiple local accounts. Test a second device with a different local workspace ID.
- Request/accept/cancel/decline/unfriend; confirm that friendship alone grants no split access. Test separate invitations, linking existing members, duplicate linking rejection, removal and owner-only editing.
- Add offline entries on two clients, edit the same expense concurrently, delete/retry, settle while the other is offline, and hit owner allowance. Rejected work must remain recoverable without changing spending, stable allocations or final payment history.
- Check savings backdating, concurrent spending and deletion of an earlier deposit; no negative prefix balance may commit. Recheck advances/refunds/PDF/CSV/JSON results against existing calculations.
- Check light/dark, mobile/desktop, keyboard focus, nested date/calculator Apply/Cancel, empty states, QR fallback and actual denied camera permission on supported phones.
- After caching a production preview, disconnect the origin, reload, write, reload again and verify the saved entry. Reconnect, sync and verify from the other device.
- Run the full suite, emulator suite, lint and production build. Emulator success does not replace production OAuth, physical camera, deployed indexes or real-device verification.

Savings collaboration follows the same invitation/read-access lifecycle as splits. Participants may add savings/spending and edit or delete entries they recorded; the owner manages target, membership, archive and deletion. Server validation checks the entire ledger, including backdated changes, so no client can overdraw shared savings. There are no savings settlement debts or individual ownership allocations.

The notification bell, Friends badge, mobile More dot and Home attention link expose pending requests/invitations and accepted/declined updates. Account & Sync and outer split/savings cards show device-only, synced, pending and error states. Long selection lists are bounded on mobile; Home and savings/friend lists use pagination.

Automatic local recovery is a temporary device safety net before cloud uploads or discarding a conflicted draft. Data Import shows up to five copies per account, each retained for at most five days; cleanup runs when the app opens, while running, and when another copy is created. It restores saved record versions without removing records added later. Downloaded whole-device/account JSON backups are separate files and do not expire automatically. Connected accounts show Connected; Reconnect appears only when sign-in needs renewal.
