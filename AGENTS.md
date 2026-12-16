# Working on SplitXL

This guide applies to the repository. It is intended for AI agents and human contributors. Read [the architecture](docs/architecture.md) before changing storage, calculations, or settlement behavior. Use the code as the source of truth when documentation and implementation differ; update both when changing behavior.

## Product direction

- Use **Splits** for shared expense spaces in user-facing text. The persisted `Group` model, `groups` tables, `/groups` routes, and `projectType` field are compatibility names; do not rename them as a cosmetic cleanup.
- Use **Savings goals** in user-facing copy and **Savings** in navigation; retain internal Vault types/stores and `/vaults` routes for compatibility. Savings goals are separate account-owned savings ledgers, not groups or settlement transactions. Validate the full chronological candidate ledger in the same Dexie transaction as every entry write/delete; never allow a negative prefix balance. Keep the creator active and preserve former-member history. Include vault stores in backups, merge remapping, integrity checks, rollback, and account deletion.
- Keep shared splitting central. Personal expenses, friends, categories, reports, and backups remain available.
- Preserve offline operation, existing local records, JSON backup/import, CSV export, and PDF reports.
- The app records settlement payments; it does not transfer money. Verified cloud accounts optionally synchronize selected records across devices.

## Getting started

Use the existing npm toolchain and lockfile. Run commands from the repository root:

```sh
npm ci
npm run dev
npm run build
npm test
npm run lint
```

Install dependencies only when needed. `npm run build` type-checks and creates the production PWA in `dist/`. Use `npm run preview` for production/offline testing. See the architecture guide for the browser verification checklist.

## Implementation map

- `src/app/`: app initialization, route guards, desktop sidebar, mobile bottom navigation.
- `src/features/*/`: feature screens and their `*.db.ts` mutation/query helpers.
- `src/lib/db.ts`: persistent types, Dexie schemas, upgrade registrations, schema/export version constants.
- `src/lib/settlement.ts`: pure share allocation, balance calculation, validation, and debt simplification.
- `src/lib/export-import.ts` and `db-integrity.ts`: backup parsing, compatibility, integrity checks, and rollback snapshots.
- `src/components/`: shared dialogs, action menus, status chips, and transaction timeline; `ui/` contains control primitives.
- `src/index.css`: design tokens and shared light/dark styles. Zustand stores hold session/preferences, not the transaction ledger.

## Data and calculation rules

- Store INR amounts as integer paise. Use the shared money helpers; validate input before saving. `parseINR` returns zero for malformed input, so parsing alone is not validation.
- New and edited expenses/refunds must store `allocatedShares`. Their sum must equal the transaction amount. Membership changes must not redistribute historical expenses.
- Include former members when calculating or displaying historical balances and reports. Use active members for ordinary new expense entry.
- Refunds reverse expense balance effects. Settlement payments change balances without becoming spending.
- Active splits allow member repayments through the existing `settlement_payment` type without locking expenses or marking the split settled. Active splits allow any positive, safe integer-paise payment between distinct members, including advances before expenses or above current debt; extra payments become credit in the existing ledger. Keep final settlement's payment cap and completion behavior intact; cancellation considers payments recorded since that settlement started.
- Trip repayments/advances can be corrected or deleted only in active splits through the dedicated payment helpers. Preserve ID/creation time on edits, exclude the old record when previewing a replacement, and leave expense allocations unchanged. `paymentPhase` preserves trip/final identity in backups; the legacy fixed `Member repayment` title is a conservative fallback. Protect final or ambiguous legacy payment records even after restore.
- Keep payment validation and its write in one Dexie transaction; simultaneous final-settlement submissions must not overpay a balance. Active advance payments remain uncapped by debt, but must not overflow safe integer balances.
- Enforce lifecycle rules in the data helpers, not only through disabled buttons. Do not unlock ordinary editing to repair a flagged record.
- Use `reviewTransactionAllocation` for flagged historical allocations. It supports former members and preserves payment history. `addHistoricalMemberForReview` creates an inactive historical participant only while a review is pending.
- Never clear review flags or invent missing shares to make an import pass. Preserve uncertainty and show a review state.

## Database and backup changes

- Add a new Dexie version for persistent upgrades; do not rewrite already-shipped upgrades. Keep schema and export compatibility explicit.
- Update backup Zod schemas, normalization, import paths, and tests whenever adding persisted fields. Test older backups as well as current round trips.
- Keep upgrade work inside its IndexedDB transaction. Version 6 statically imports its allocation helper because an asynchronous module load can outlive the upgrade transaction. Avoid network calls and other unrelated asynchronous work inside upgrades.
- Never clear real browser storage to test a migration. Use fake IndexedDB tests or a disposable browser profile/origin. Exports may contain the whole local database, not just the selected account.

## UI conventions

- Reuse `Button`, `Input`, `Select`, `Textarea`, `FocusDialog`, `ConfirmationModal`, `ActionMenu`, and `StatusBadge`.
- Keep form controls comfortably sized (shared inputs are 48px high), show labels, and use Lucide icons beside action labels. Give icon-only actions accessible names.
- Reuse `AmountInput` for INR entry with its optional calculator. Keep direct typing available, and keep calculation drafts separate from saved form state. Applying/closing a calculator must never submit or dismiss its parent expense dialog; existing amount/share/payment validation still applies.
- Use green bordered active status chips, amber for settling, blue for settled, and neutral for archived. Destructive actions use red treatment and an explicit confirmation.
- Keep split-card management actions in their overflow menu. Do not crowd the title with multiple inline action buttons.
- Mobile navigation uses Home, Splits, Personal, Savings, and **More**. Settings stays at `/settings` under More and in the desktop secondary links. Desktop uses the sidebar.
- Personal expense filters stay behind the compact Filters control. Date modes show only relevant fields; Apply commits the draft and Cancel discards it.
- Reuse `SpendingChart` and `BudgetMeter` for analytics and budgets. Colors follow stable identities; chart amounts are paise. Category charts compare against the overall split budget, not invented per-category limits.
- Usage analytics must remain anonymous route-level measurements. Never send account/device/record IDs, names, amounts, notes, query strings, or fragments to Vercel; keep dashboard visitor counts distinct from landing-page counts.
- Use `public/brand-mark.svg` as the logo source; keep generated PWA and static manifest icon references aligned.
- PWA updates must wait for user confirmation before reloading open forms. Preserve IndexedDB/localStorage; follow [the update guide](docs/updating.md) and verify two production builds at a disposable origin.
- PDF reports share `ReportLayout`; keep embedded fonts precached for offline exports. Strip decorative emoji only in export presentation, retain currency symbols, and render multi-page samples to inspect pagination.
- Keep PDF and printable preview data aligned through `report-data.ts`. Include saved notes, allocations, member/payment summaries and transaction dates; omit internal IDs and per-record audit timestamps from shareable reports; never reconstruct deleted/previous versions or invent per-member budgets. See [repayments and reports](docs/repayments-and-reports.md).
- Check narrow screens, long names, keyboard focus, light and dark themes, and safe-area spacing. Avoid fixed widths that make titles or action groups overflow.

## Verification and handoff

- Run build, lint, and the existing suite for functional changes. Add meaningful regression coverage for changed financial, migration, import, or lifecycle behavior.
- For UI-only changes, use build/lint and focused browser checks; do not add tests that merely duplicate styling classes.
- Use production preview for service-worker/offline checks. Test a reload and a persisted write with the origin unavailable after caching; a dev-server screenshot is not an offline test.
- Inspect `git status` before working. Preserve unrelated changes. Do not reset, clean, overwrite user data, or change dependencies without a task reason.
- Keep commits focused. Do not push, publish, or deploy unless requested. Report changes, actual checks, and remaining limitations without claiming unperformed tests.
- Update this guide or the architecture document when changing the corresponding contracts. Do not store credentials, personal backups, or machine-specific paths in documentation.

## Cloud accounts and collaboration

- Read [cloud setup](docs/cloud-setup.md) before changing authentication, synchronization or server permissions. `src/lib/cloud/` owns the protocol, durable Dexie outbox, identity mapping and migration. `server/` validates operations; `api/cloud.ts` verifies Firebase ID tokens before dispatch. Client device/local account IDs are never credentials.
- Guest writes must cause zero cloud-ledger activity. Cloud data is opt-in, account-scoped and private until a separate split invitation is accepted. Savings goals remain private until explicitly shared by the owner. Adding a connected member publishes the selected split/goal and sends a separate invitation; acceptance gates access. Never discover by phone, automatically merge members, or treat matching email as consent.
- Keep shipped Dexie migrations unchanged. Schema 8 adds cloud metadata; backup 5 contains domain data, never tokens, bindings, invitations, privileged operations or server access. Imported shared records become private offline copies. Internal rollback snapshots include cloud metadata and must suppress outgoing operations.
- All synchronized writes and queued operations must commit together. Use transaction-local suppression for incoming records. Preserve stable financial/member IDs; map browser-local owner references through `wire.ts`. Do not advance the download cursor on an upload acknowledgement or automatically rebase queued financial edits.
- Author/editor identity is separate from payer. Participants edit only their own ordinary entries while collaboration is enabled. Revalidate permission, revision, lifecycle, integer shares, full savings chronology and owner quota atomically on the server. Final settlement payment protections remain enforced.
- Never put Admin credentials or contact-index secrets in VITE variables, logs, fixtures or backups. Deny direct client ledger writes in Firestore rules. Verify rules and transactions with `npm run test:cloud`, including multi-client conflicts and removal.
- Keep queued work isolated by local account and Firebase UID. Check the active actor again after asynchronous network work before applying data. If one browser already caches a shared space for a different local account, preserve that workspace and queue rather than adopting it implicitly.
- The app allowance is logical data, not total provider storage or a promise of unlimited free use. Surface provider exhaustion separately. Archiving frees no cloud space. Cloud deletion must disclose participant impact and keep/export local recovery data.

- Shared savings reuse the existing sync-space and invitation protocol. Participants may mutate only their own `vaultEntries`; target/settings and membership remain owner-only. Preserve full chronological validation for every candidate savings ledger. Do not enqueue a participant update to the owner’s vault root as a side effect of an entry.
- Friend reconciliation must create a selectable contact for accepted requests on either device, without duplicate contacts on concurrent refreshes or recurring no-op writes. Preserve explicitly linked contact IDs and notes; do not merge by name/email.
- Notification events are bounded to 15 in each user’s existing server-owned notification document. Cache them in account bindings, never in exported backups. Count incoming requests/invitations once; response updates count separately. Keep guest mode cloud-free.
- Invitation decline is a narrowly authorized server soft removal, allowed even after archiving/settlement without unlocking financial editing. Existing member links and financial entries stay historical. Reinviting a removed participant requires fresh consent.
- Only the 5,000,000-byte logical owner allowance blocks uploads. Entry counts are informational. Old usage documents may contain a legacy entry limit; never enforce it. Provider quotas remain separate.

- Temporary recovery copies retain at most five per local account for five days. Prune atomically on creation, on app startup and while open; never prune downloaded JSON files or ledger data. Recovery belongs in Data Import and must explain its saved-record (not full-device replacement) behavior. Reconnect is shown only for missing/mismatched/unverified Firebase sign-in or explicit authentication rejection, not provider/network failures.

- Profile QR payloads should be origin-independent public IDs. Accept legacy HTTP(S) `/connect/<ID>` links by extracting only the ID, with no credentials/query/fragment; never navigate to or fetch an encoded QR host. The active backend lookup and profile confirmation establish identity. Keep image-decoding failures distinct from invalid QR contents.
- Start `getUserMedia` from the Scan user action, cancel pending requests safely and stop tracks on close. A scanner/video failure after camera opening must not be labeled a permission denial. OS/browser permission restrictions cannot be bypassed.
- The direct split sync action selects only that owned split for private upload and does not enable collaboration/invite friends. Preserve existing explicit sharing consent.

- After server cloud removal succeeds, atomically detach local sync metadata (outbox, revisions, migration checkpoint) before physical purge. Retain a disabled space tombstone to reject stale downloads. `cleanupPending` exposes resumable physical cleanup; disabled completed spaces are hidden from selected-space UI. Never delete device ledger data in metadata cleanup. Batch/final migration writes must recheck the checkpoint and enabled state atomically so cancelled uploads cannot resurrect it.

- Keep `/notifications` as the full-page invitation/response surface. Retain at most 15 update messages, and never turn trimming into implicit invitation consent. Re-invites must reuse historical member IDs. Cloud deletion purges the remote root too; upload generations prevent stale operations from reaching a recreated cloud space.
- Before cloud downloads, capture changes marked `offlineReleasePaused` by the offline stable build. Never silently discard edits made during rollback. Tags and deployment steps are in `docs/releases-and-rollback.md`; the offline release is independently based on the pre-hybrid main history, while hybrid fixes stay on the feature branch.

- Never merge `release/offline-stable` into hybrid `main` to resolve release-line conflicts. Offline fixes target the offline release branch; hybrid fixes target main. Select an offline deployment using its immutable tag/commit. See `docs/releases-and-rollback.md`.
