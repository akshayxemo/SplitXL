# SplitXL architecture

This document describes the implementation with optional hybrid accounts as of 2026-12-16. [AGENTS.md](../AGENTS.md) contains contributor instructions. [README](../README.md) provides the project introduction and commands.

## Cloud runtime and storage

See [cloud setup](cloud-setup.md) for configuration, user flows and release checks. Schema **8** adds account bindings, sync spaces, per-record revisions, durable outbox operations, migration checkpoints/recovery snapshots and social caches. Backup **5** serializes domain records and actor annotations, never authentication secrets or replayable operations. Imported shared history is a new private workspace.

Shared domain contracts live in `src/lib/domain-types.ts`; `db.ts` re-exports these types for compatibility. Server helpers import the contracts directly to keep the Vercel function compiler independent of the browser database and aliases. `api/tsconfig.json` applies strict NodeNext/ES2023 settings to the function entrypoint.

The existing feature helpers still write Dexie. DBCore middleware adds sync metadata stores to the same IndexedDB transaction and queues changes only for the active cloud account's enabled spaces. Transaction-local suppression prevents imports, rollback and incoming server records from producing an echo. One operation groups one local transaction within one space; migrations upload bounded batches with stable operation IDs/checkpoints.

Cloud spaces are private personal data, one split, or one savings goal. Record IDs and saved participant allocations stay stable. Browser-specific account ownership references map to a canonical space owner ID on upload and back to the selected local account on download. Firebase UIDs alone authorize requests. A split cached by another local account on the same origin is not implicitly adopted; use a separate browser profile for simultaneous collaboration by different people. Existing records and pending queues are preserved.

`CloudRuntime` subscribes to small readable space heads and an inbox notification document. It pulls incremental record revisions, paginates tied revisions, and retries pending work with backoff. Dexie remains the persistent ledger cache. Firestore SDK caching is memory-only. Upload acknowledgements do not advance the pull cursor or silently rebase drafts. Conflicts preserve both versions for explicit resolution; rejected permission/lifecycle drafts remain on the device. Reset snapshots preserve dirty rows. A first download colliding with a divergent device row also requires review.

`api/cloud.ts` verifies Firebase ID tokens (including revocation and verified email). `server/sync-service.ts` accepts idempotent operations inside Firestore transactions, validating revisions, membership, creator permission, saved integer shares, lifecycle, savings prefix balances and logical owner allowance. The server reuses pure settlement and savings calculations. Direct client ledger/profile reads and writes are denied; only authorized head and own inbox reads are permitted by rules. Admin keys stay server-only.

Each owner receives a logical 5,000,000-byte application allowance (financial-entry counts are informational) across spaces. Categories/contacts count toward bytes; repayments/refunds count as financial records but remain excluded from spending/budgets. Shared entries charge the owner. Tombstones, operation receipts and provider/index overhead are additional provider storage; cleanup paginates physical record/receipt deletion. Tombstones and receipts are retained while a space is active to prevent stale retries resurrecting data. Provider quota failures are distinct from the application allowance.

Publishing is private. Registered friends need mutual acceptance, and split access needs a second invitation accepted by its recipient. Member links preserve saved shares. Turning editing off keeps accepted readers; soft removal revokes server readers while retaining history. Offline cached data cannot be remotely recalled. Creator and editor UIDs are recorded separately from the payer, and the timeline resolves them to member names.

## System overview

SplitXL is a local-first React and TypeScript single-page application built with Vite. The shared expense space is called a **split** in the interface. Internally it remains a `Group` for storage and route compatibility. Travel, dining, party, and other are visual split types, not separate calculation workflows.

Dexie manages IndexedDB on the current browser origin. Verified accounts optionally synchronize through authenticated Vercel endpoints backed by Firebase Authentication and Firestore. Guest mode never calls cloud-ledger endpoints. Zustand persists local session identity and theme preferences in localStorage. A production service worker caches the application assets. `UsageAnalytics` explicitly tracks React Router page transitions with `@vercel/analytics/react`. Route labels replace record IDs, and the before-send hook strips query strings/fragments; no ledger values or local device IDs are provided. `/dashboard` can be filtered in Vercel to separate dashboard visitors from landing visitors (see [usage analytics](usage-analytics.md)). The app sends web analytics requests: local financial storage should not be described as a guarantee of zero external requests.

```mermaid
flowchart TD
  UI[React screens and shared components] --> Queries[Dexie queries and useLiveQuery]
  UI --> Mutations[Feature mutation helpers]
  Mutations --> Rules[Validation, lifecycle guards, allocation engine]
  Mutations --> DB[(IndexedDB: splitxl_db)]
  Queries --> DB
  DB --> Queries
  Session[Zustand: local session and UI preferences] --> UI
  Backup[JSON backup and import] --> DB
  DB --> Backup
  Cache[Workbox application cache] --> UI
```

### Main layers

| Location | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/app/App.tsx` | React bootstrap, database seeding, account synchronization, theme application, analytics |
| `src/app/routes.tsx`, `AppLayout.tsx` | Lazy route loading, local-session guards, desktop sidebar, mobile bottom bar and More sheet |
| `src/features/*` | Feature screens, queries, mutation APIs, PDF documents, feature tests |
| `src/lib/db.ts`, `migrations/` | Domain types, database versions, upgrade registrations and migration helpers |
| `src/lib/settlement.ts`, `money.ts` | Share allocation, balance math, debt matching, INR parsing/formatting |
| `src/lib/group-guards.ts`, `settlement-lifecycle.ts` | Mutation restrictions and completion detection |
| `src/lib/export-import.ts`, `db-integrity.ts` | Backup validation, compatibility transforms, integrity checks, snapshots and rollback |
| `src/components/ui`, `src/components` | Controls, dialogs, menus, status presentation, transaction timeline |
| `src/stores` | Persisted local session and theme; transient UI store fields |

`@/` resolves to `src/`. Existing Dexie and Zustand notes are available in [dexie-guide.md](dexie-guide.md) and [zustand-guide.md](zustand-guide.md); inspect current code before applying older examples.

## Navigation and interaction

| Route | Purpose |
| --- | --- |
| `/`, `/login` | Public introduction and local guest/session entry |
| `/dashboard` | Current user's balances, shared activity, split shortcuts, personal spending summary |
| `/groups`, `/groups/:id` | Splits list and expense/member/settlement workflows |
| `/vaults`, `/vaults/:id` | Account-owned savings goals, members, activity, and analytics |
| `/expenses` | Personal expense tracking with draft filters in a focused dialog |
| `/friends`, `/categories` | Reusable contacts and expense categories |
| `/reports`, `/insights` | PDF/print reporting and additional analytical views |
| `/settings` | Profile, appearance, backup/import, clearly marked destructive account controls |

Authenticated routes require a local `AuthUser` in the Zustand store. This is session gating, not server authentication or a security boundary between people sharing a browser. `generateDeviceId` derives a local identifier from browser characteristics; it is not a credential.

On mobile, Home, Splits, Personal, Savings, and More share the bottom navigation. More includes Settings and opens the secondary links and logout in a sheet. Desktop shows the primary and secondary links in a sidebar.

Home and Splits cards, along with split detail tabs, show reactive counts of current members and expense records. The Members toolbar matches the active-member list; former members remain in the historical ledger. Refunds and repayments have separate counts in the expense timeline summary and do not inflate the expense count. Counts are derived from existing records rather than persisted aggregates.

The UI uses Tailwind v4 tokens in `src/index.css`, Base UI buttons/inputs, and Radix dialogs/popovers. `FocusDialog` provides desktop dialogs and mobile sheets. `ConfirmationModal` waits for asynchronous actions, prevents repeat clicks while pending, and displays errors without dismissing the dialog. `ActionMenu` groups card management actions; `StatusBadge` centralizes lifecycle chip colors. Lucide supplies action icons.

`AmountInput` keeps ordinary controlled text entry, offers an inline clear action for nonempty editable amounts, and adds an optional calculator for INR amounts, exact member shares, reviewed shares, shared budgets, and payments. The calculator opens with focus on its Clear control rather than the expression field and requests `inputMode="none"` to suppress mobile soft keyboards. Its keypad remains available; hardware typing/paste accepts only supported arithmetic characters and rejects unsupported text without changing the expression. Ordinary amount fields keep their decimal keyboard. The nested calculator has a fresh draft per opening; Apply updates only its owning field, while Cancel/Escape discard changes and restore focus. Enter in the expression field applies a valid result without submitting the parent form; keypad and action buttons retain their normal keyboard behavior. `lib/calculator.ts` parses four-operation arithmetic and parentheses without executing JavaScript. It uses exact rational arithmetic and rounds once to paise, checking that the resulting text round-trips through the existing money parser. Saving and all financial validation remain in the existing feature handlers. Percentage inputs retain their existing entry behavior.

The calculator also accepts postfix `%`. A standalone percentage on the right of `+` or `-` applies to the current subtotal (`1000 + 18% = 1180`, `1000 - 10% = 900`). Multiplication/division consume percentages as fractions (`1000 * 18% = 180`); compound products are ordinary numeric amounts (`1000 + 18% * 2 = 1000.36`). Parenthesize a combined rate, for example `1000 + (10 + 8)%`. Chained discounts/taxes use the updated subtotal and still round only once at the end. This calculator behavior does not change percentage-based expense splitting.

### Split analytics and budget presentation

The split detail screen includes an Analytics tab. `src/features/insights/SplitAnalytics.tsx` derives category, member-paid, saved-share, and monthly summaries from existing records through `src/lib/analytics.ts`. Date periods apply to all chart series; selecting a chart item narrows the read-only expense list. Former members remain represented, and uncertain saved shares require review before member-share comparisons. No extra analytics records or category budget allocations are stored.

`SpendingChart` is shared with Insights. It supports bars/donuts, keyboard-accessible selection labels, and deterministic colors keyed by identity, independent of display order. Monetary chart values are integer paise; the older Insights adapter converts its rupee summaries before rendering. Expenses, refunds, and transfers retain their existing meanings.

`BudgetMeter` compares gross expense totals with the existing overall split budget. Up to the limit, the bar fills in the primary color. Above the limit, the bar scales to actual spending: the budget portion remains primary, and excess is red with an explicit amount and percentage. Expense entry previews the result of saving, replacing the previous amount when editing instead of adding it twice.

### Savings goals (internal Vault model)

The UI calls this feature **Savings goals** (navigation: **Savings**). Existing `Vault` types, stores, backup fields and `/vaults` routes remain unchanged for compatibility. Goals are independent of shared expenses and settlement calculations. `Vault` holds the owner, target, description and archive state; `VaultMember` holds a vault-local name, creator marker and active state; `VaultEntry` holds a deposit or spend, member, positive paise amount, title, event timestamp, notes and audit timestamps. The creator remains active. Removing another member preserves their entries; historical edits can retain that former member but new entries cannot select them.

`features/vaults/vault-ledger.ts` is the pure source for ordering, validation and totals. Order is event time, creation time, then ID. Every prefix balance must be nonnegative; totals must remain safe integers. The mutation helpers validate ownership, archive state, identity and the complete candidate ledger inside the same Dexie write transaction. Edits and deletions cannot remove funding needed by later spending. Current balance determines target progress; crossing the target through an entry mutation triggers a brief, reduced-motion-aware celebration without closing the vault. No stored balance aggregates or member ownership shares exist.

Schema 7 adds `vaults`, `vaultMembers` and `vaultEntries` without changing previous upgrade steps. Export format 4 includes them in JSON backups, import previews, replace/merge paths, integrity checks, snapshots/rollback and account deletion. Merge collisions remap the incoming vault, member and entry IDs together; old backups omit the collections and import as empty. The vault CSV includes chronological activity and running balances, escapes spreadsheet formulas, and omits IDs. Vault PDFs reuse the branded `ReportLayout` with goal, saved balance, progress, contribution/spending totals, former-member contributions, notes, and chronological records with running balances. They omit IDs and per-record audit timestamps, and use timestamped `SplitXL-savings-goal-…` filenames. PDFs include the same six-month savings/spending analysis as the Analytics tab, whose Export analytics PDF button uses the complete report. PDF generation is read-only, works offline after caching, and remains available for archived vaults. Automated recurring deposits and bank synchronization are not implemented.

On desktop, Recent activity fills the left column below Your splits; mobile keeps Splits, spending/savings, then activity in the existing order. Home shows active savings goals owned by or shared with the current account beneath Your spending, ordered by recent updates. It reuses `VaultProgress` and displays two goals per page with accessible Previous/Next controls and a range/count. Pages clamp when goals are archived/removed. Balances are reactive totals after spending; archived goals are excluded and See all opens Savings.

Vault screens reuse shared dialogs, calculator-enabled inputs and the date picker. Detail tabs use the Splits underline/count-chip presentation; savings/spending actions live in Activity, and expandable cards expose the same outline Edit and destructive Delete controls as split transactions. Dialog state is local to its action; analytics derive all-time member totals and six local calendar months of inflows/outflows, including former members. Contributions mean total deposits, not ownership of the remaining money.

### Brand assets

`public/brand-mark.svg` is the editable source mark. `BrandLogo` reuses it in the app shell, landing page, and login. The PNG variants are raster exports at their named dimensions; Android maskable artwork is full bleed with the symbol inside the central safe area, and Apple uses a 180px image. The ICO contains the 16px and 32px PNG variants. Versioned favicon URLs in `index.html` avoid reusing stale browser icons; the unversioned ICO/PNG fallbacks must contain the same artwork. Keep the PWA asset list in sync when changing those URLs. A local rasterizer such as `sharp-cli` can regenerate PNGs from the SVG without adding a runtime dependency.

The production manifest is generated by VitePWA; `index.html` must not include a second manifest link. `public/site.webmanifest` remains a compatible static copy. Keep both icon lists/colors aligned when changing branding. Fresh install-icon filenames help clients pick up changed artwork, but existing launchers may cache an installed icon until refreshed or reinstalled. Test actual mobile installation when a device is available; a manifest check alone is not a device-installation test.

## Persistence and the financial model

The current database is `splitxl_db`, with **schema version 8** and **export version 5**. Check the constants in `src/lib/db.ts` when changing these values.

| Entity | Key relationships and role |
| --- | --- |
| `Account` | Local identity referenced by owned personal data and linked members |
| `Friend` | Contact owned by an account; can be linked to members in several splits |
| `Category` | Global, personal, or split-specific categorization |
| `PersonalExpense` | Owned expense with integer paise, category, date, optional notes |
| `Group` | Split name, optional `projectType`, budget, creator and lifecycle status |
| `GroupMember` | Split-local person; optional linked account/friend, soft removal through `isActive` |
| `Transaction` | Expense, refund, or settlement payment associated with a split |
| `AppSettings`, `AppMeta` | Stored settings records and database/export metadata |

Legacy `groupExpenses` and `settlements` stores remain for migration compatibility. Current ledger writes use `transactions`. Theme selection currently comes from `ui_prefs` in localStorage; the existence of settings records does not make them the runtime theme source. `auth_user` stores the current and last local account.

### Expense and balance flow

1. A screen collects description, amount, payer, and split choice. Optional date/category/notes remain available.
2. Feature helpers validate the amount, payer, selected members, and allocation method; normal new-entry participants are active members.
3. New or edited expenses/refunds persist both the split instructions (`splitData`) and the resolved integer-paise `allocatedShares`.
4. Live queries refresh the UI after writes. `computeShares` prefers the saved allocation over recalculating from today's membership.
5. `computeNetBalances` includes historical members. Positive balance means the person is owed money; negative means they owe money. A refund reverses the corresponding expense-style balance effect. A recorded payment credits the sender's net balance and debits the receiver's.
6. `simplifyDebts` matches the largest debtors and creditors to suggest payments. It is a greedy simplification, not a guarantee of the globally smallest possible number of payments.

Equal splits distribute remainder paise in member order. New percentage splits use floor allocation plus largest fractional remainders. Exact shares must sum to the amount; percentage inputs must sum to 100 within the validation tolerance. Currency helpers format INR and parse up to two decimal places. `parseINR` returns zero for malformed input, so callers must still validate.

Spending totals and balances are different concepts. `sumGroupExpenses` and `sumExpenseTransactions` currently total expense records only; refunds and payments are not subtracted by these helpers. Check the intended meaning before using a total in a new chart or report. Settlement progress is a separate summary based on pre-payment debt and recorded payment totals; outstanding balances come from the full ledger.

### Lifecycle and historical review

| State | Normal behavior |
| --- | --- |
| `active` | Ordinary expenses and member changes allowed; settlement may start |
| `settlement_in_progress` | Ordinary split/expense/member mutations locked; payment recording allowed |
| `settled` | Ordinary mutations locked; settlement complete |
| `archived` | Hidden from normal lists; ordinary expense/member changes blocked; can be restored |

Starting settlement checks review flags. If no debt remains, it immediately marks the split settled. Payments are validated and written atomically. Active splits accept actual payments between any two distinct split members, including advances with no existing debt or above the current amount owed. The existing payment sign convention credits the sender and debits the recipient, so excess money remains as credit and later allocated expenses consume it automatically. Active payments are not spending or budget use and must preserve safe integer-paise balances. Settling splits retain the simplified suggested-payment cap. Both include former members and block unresolved history. Payments store their actual date/time and optional note using the existing transaction fields, without a schema change. Completion detection only closes a split already in settlement, so a fully repaid active trip stays open. Cancellation checks payment creation timestamps against `settlementStartedAt` inside a transaction: earlier trip repayments do not prevent cancellation, while payments recorded during final settlement do. Archiving or deleting during settlement is blocked. Restoring an archived split sets it active.

`PaymentDialog` is reused for active repayments and final settlement payments. Optional non-indexed `Transaction.paymentPhase` (`trip` or `settlement`) distinguishes correctable trip payments from protected final payments and survives export-format-4 backups; no store/index upgrade is needed. Missing phase is compatible with older backups: only the old fixed `Member repayment` title identifies a trip record, while unknown legacy payments remain protected. Repayment edit uses the original ID/creation timestamp and validates the replacement ledger atomically, excluding the old payment from its preview. `deleteTripRepayment` atomically verifies trip phase and active status; ordinary transaction mutations still reject payment records. Final payments remain protected after restore. Reports include member balance arithmetic and checks summing suggested transfers to each debtor’s net debt. Each action mounts a fresh draft. The expense timeline includes green repayment/refund entries ordered by transaction time and then recording time. Spending and budget calculations still count expenses only. Settlement progress derives remaining debt from the full ledger, with recorded payments reported separately; later expenses can reverse a previously repaid balance.

Version 6 freezes legacy allocations that can be reconciled using available membership. It preserves the older percentage rounding behavior for those legacy records rather than silently changing their present allocations. It cannot reconstruct membership that was never recorded. Irreconcilable records receive `needsSplitReview` and block settlement/payment recording until corrected.

`reviewTransactionAllocation` is the narrow exception to ordinary edit locks: it changes only a flagged expense/refund's payer and exact allocation while retaining its amount, identity, metadata, and payment history. It allows former members. Missing historical people can be added inactive via `addHistoricalMemberForReview` while a review is pending. A zero-value legacy record can be reconciled with zero shares.

After the last review, a previously settled split with a remaining balance returns to settlement. Archived splits remain archived until explicitly restored. Review does not generally unlock arbitrary editing or erase existing payments.

## Migrations, import/export, and offline operation

Database upgrades are registered in the Dexie constructor. Versions 2–5 use helpers in `src/lib/migrations/`; version 6 performs allocation freezing from `db.ts`. The v6 allocation helper is statically imported to keep upgrade work inside the IndexedDB transaction. Initial metadata/category seeding and account synchronization also check and write inside transactions to tolerate repeated initialization.

JSON export includes the local database collections and account metadata; it is a full backup, not an account-only privacy boundary. The importer parses with Zod, normalizes legacy formats, supports replace/merge, freezes older allocations, validates references, and restores a prior database snapshot on failure. Keep both replace and merge paths in sync with new persistent fields. Personal CSV and generated PDF reports are separate outputs, not full restoration formats.

VitePWA generates a Workbox service worker for production with explicit update prompts. `src/lib/app-update.ts` registers it once and exposes transient update state; `AppUpdateNotice` and Settings offer checking, deferral, and confirmed activation. `skipWaiting: false` keeps downloaded updates waiting until requested, while `clientsClaim: true` enables the activated worker to take control and reload app windows. Save open form drafts first. Updating replaces app assets without clearing IndexedDB or localStorage. See [the update guide](updating.md) for rollout and user instructions.

The worker precaches bundled JS, CSS, fonts (including report TTF files), images, and HTML, with `index.html` as the navigation fallback except `/api`. Offline use requires an initial successful load and completed caching. The cache serves app assets; IndexedDB stores the records. Data is tied to the exact origin (scheme, hostname, and port); localhost preview, localhost development, and deployment do not share it. Browser storage removal or eviction can lose data, so backups matter.

PDF documents share `features/reports/ReportLayout.tsx`: branded A4 pages, fixed headers/footers, page numbers, summary cards, and tables. Locally bundled OFL-licensed Noto Sans fonts support INR and accented text without network requests. `report-utils.ts` removes decorative emoji only from exported text and generates subject-specific, timestamped filenames. Pure builders in `report-data.ts` supply both the printable preview and PDF: member summaries, repayment/advance history, and chronological details with saved allocations, notes, dates and human-readable refund references. Split reports show remaining net credit from positive full-ledger balances, including former members; this includes advance credit and expenses paid for others, not a separately attributed advance wallet. Payment transfers never enter spending/category totals, and flagged shares suppress confirmed credit. Personal reports support a month or all history. Reports use existing read-only ledger calculations; JSON backups remain the restoration format. Keep each table heading with its first row and ordinary detail entries together; unusually long notes may wrap across pages. Render multi-page samples when changing PDF layout. See [repayments and reports](repayments-and-reports.md) for user-facing semantics and available history.

## Verification and maintenance

```sh
npm ci                 # when dependencies need installation
npm run dev            # local development
npm run build          # TypeScript checks + production assets/PWA
npm test               # Vitest suite
npm run lint           # ESLint
npm run preview        # serve the production build
```

Vitest uses jsdom and fake IndexedDB through `src/test/setup.ts`. Regression coverage includes allocation math, actual v5-to-v6 upgrading, backup round trips, historical review, simultaneous payment attempts, settlement completion, and feature validation. Test the behavior affected by changes instead of asserting Tailwind class strings.

For UI or workflow changes, verify:

- Narrow mobile (including 320px), tablet, and desktop layouts; long titles, contact details, amounts, and action menus.
- Light/dark/system appearance, input focus, icon-only labels, dialog Escape behavior, and keyboard navigation.
- Split creation, member entry, all split modes, share preview, editing, partial/final payments, archive/restore, and flagged review with former members.
- Personal filter Apply, Cancel, Reset, and clear behavior; filters should not occupy the default page.
- Backup preview and invalid input handling using disposable data; do not replace a real user's database during testing.
- Offline production reload and a saved write that survives another reload with the origin unavailable after caching.

A passing unit suite is not evidence of browser/offline verification. Record which checks were actually performed. PDF bundle-size and outdated Browserslist-data warnings may appear during build; assess separately from build failure. There is no deployment or CI workflow defined in this repository; do not assume a local commit publishes the app.

## Shared savings, social reconciliation and notification updates

Optional `VaultMember.linkedRemoteUid`/`linkedFriendId` and `VaultEntry.createdByUid`/`updatedByUid` fields extend schema 8/backup 5 without changing store keys or shipped migrations. Shared savings use the existing space/head/readers protocol. The owner alone edits members and goal settings. Accepted participants can create deposits/spending and correct their own entries while collaboration is on. All local and server writes still validate the complete chronologically ordered ledger; the participant helper avoids updating owner-only vault metadata. Remote savings adoption creates a minimal owner reference just like split adoption. Offline-copy imports strip cloud links and author authority while preserving financial history.

`cloud/sharing.ts` publishes an owner snapshot before adding a connected member, waits for pending uploads, enables collaboration and sends a separate invitation. Errors retain local history and expose a retry through the member action/Sharing. Named contacts do not trigger cloud publication. Existing member IDs and saved shares survive linking. Accepted invitations expose existing history; they do not allocate earlier expenses to newly added members.

`social.ts` serializes contact creation in Dexie to reconcile accepted requests on both devices without duplicates. Contact IDs, names and notes are preserved; unchanged connections do not produce recurring queued writes. Disconnect retains the local contact; deleting a connected contact disconnects first so the accepted relationship cannot recreate it.

The existing `notifications/{uid}` document now contains up to 30 server-written events. Authenticated list/read endpoints serve only the caller’s inbox. The real-time listener refreshes social caches and account-binding notification metadata. Pending requests/invitations drive navigation badges once each; unread outcome events add response notifications. The bell exposes history and mark-read controls. These caches carry no backup authority and add no new Firestore rules or indexes.

Decline performs a server-authorized soft removal using the current member revision. A narrow internal argument permits this membership-only response in locked/archived spaces; API callers cannot request that bypass. Ledger editing and final payments retain their protections. Removed participants require a fresh accepted invitation before server access is restored.

Automatic local recovery is a temporary device safety net before cloud uploads or discarding a conflicted draft. Data Import shows up to five copies per account, each retained for at most five days; cleanup runs when the app opens, while running, and when another copy is created. It restores saved record versions without removing records added later. Downloaded whole-device/account JSON backups are separate files and do not expire automatically. Connected accounts show Connected; Reconnect appears only when sign-in needs renewal.

Profile QRs now encode the public ID directly. Legacy profile URLs are parsed only for an ID, irrespective of deployment origin; their host is never visited. Lookup still uses the current authenticated backend, followed by profile confirmation. The scanner requests permission in the Scan handler, prepares the video after a stream arrives, and separately handles camera-permission and decoding startup failures. Uploaded images distinguish unreadable pixels from readable but unrelated payloads.

The mobile shell reserves the left area for notifications and the right for a truncating sync label. More begins with an account-to-Settings link, includes its own notification action, and separates Log out. Inbox refresh also runs on focus, reconnect and the existing visible-page minute interval, so a failed realtime subscription does not leave badges stale indefinitely. The direct split sync action publishes only the current owned space privately, including a resume action for interrupted upload.

Cloud copy removal now detaches the local queue, record revisions and migration checkpoint immediately after the server tombstone succeeds, retaining all domain data. Physical purge is resumable through optional `SyncSpace.cleanupPending`; failed cleanup has an explicit Finish server cleanup action. Completed disabled spaces remain internal tombstones but are hidden from Settings. Startup repairs old disabled-space metadata. Incoming records refuse disabled/changed-epoch destinations, and migration batch/final writes check the live checkpoint and enabled state in the same transaction, preventing late responses from restoring cancelled uploads.

## Hybrid release follow-up

Notifications are a routed full-page view at `/notifications`, with a maximum of 15 feed items and 15 stored update messages per account. Pending consent remains workflow state until a response; trimming updates never grants access or silently declines invitations. Group invitation actions are on Notifications, while Friends manages contacts and friend requests.

Declined registered members reuse their historical member ID on re-invitation. New expense writes omit derived root timestamp changes from the outbox. A narrowly scoped queue repair can remove redundant timestamp writes or unused never-uploaded duplicate member slots; it never rewrites financial records or changes an unacknowledged operation fingerprint. Interrupted uploads resume online automatically, and opening a selected space requests synchronization. Overlapping sync triggers request another pass rather than being lost.

Cloud removal physically purges the space root, records, receipts and invitations, and clears related notification messages. A newly created space has a random generation ID required by uploads, so old queued operations cannot resurrect a removed copy even if its domain ID is reused. Legacy spaces continue using epoch checks. The offline stable release keeps schema 8 compatibility and marks cloud spaces on entry; `offline-resume.ts` captures offline-release edits before hybrid downloads resume. See [release and rollback instructions](releases-and-rollback.md).
