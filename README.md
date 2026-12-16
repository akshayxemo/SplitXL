# SplitXL

SplitXL keeps shared expenses clear—from a weekend trip to dinner with friends. Create a **split**, add your people, track costs, record repayments during the plan, and settle the remaining balances when you're done.

[Open SplitXL](https://split-xl.vercel.app/) · [Report an issue](https://github.com/akshayxemo/SplitXL/issues)

![SplitXL Home with Savings navigation, multiple savings goals and progress, split balances, and recent activity](docs/images/dashboard-savings-goals.jpg)

*Current Home screen with Savings navigation and two visible savings goals. The third goal is accessible through the compact pagination controls. All names and records shown are fictional demo data.*

## What you can do

- **Shared splits:** organize travel, dining, parties, or other occasions; add members and an optional shared budget.
- **Flexible sharing:** divide expenses equally, among selected people, by exact amounts, or by percentage. Preview each person's share before saving.
- **Optional amount calculator:** calculate beside an amount or each member's exact share, then apply the result. You can always type amounts directly; the record is saved separately.
  Use `%` for discounts or taxes: `1000 − 10%` gives `900`, `1000 + 18%` gives `1180`, and `1000 × 18%` gives `180`.
- **Repayments during a trip:** record repayments or advances—even above current debt or before expenses—while keeping expense entry open. Unused advance credit adjusts future balances automatically. Payments adjust balances without counting as spending. Correct or delete mistaken trip repayments while active; final settlement payments stay protected.
- **Final settlement:** see who owes whom, record partial or full payments, and archive finished splits.
- **Useful analytics:** explore category, member, and monthly spending inside each split, with selectable charts and clear budget-overrun indicators.
- **Savings goals:** save toward a goal alone or with named members, log deposits and spending, view contribution trends, and export branded full-history PDFs or a savings CSV. Savings goals stay separate from expense and settlement totals.
- **Personal expenses:** keep individual purchases separate, with categories, notes, per-expense budgets, and compact filters.
- **Readable reports:** export branded personal or split PDFs with clear report headings, member summaries, repayment/advance credit, balance calculations, chronological records, notes, and saved shares. Internal record IDs are omitted. Filenames include the subject and generation timestamp.
- **Local backups:** export and restore JSON backups; export personal expenses and savings ledgers as CSV. PDF and CSV reports are separate from restorable JSON backups.
- **Optional cloud accounts:** use verified Google or email sign-in, choose private data to sync, and connect with registered friends by email, account ID or QR. Invite accepted friends separately to collaborate on a split; named members still work offline. See [account and sync setup](docs/cloud-setup.md).
- **Offline use:** use the app after its first successful load and caching. Install it as a PWA, choose light/dark/system appearance, and update through an in-app prompt.

## Accounts and offline sync

Existing users keep their offline workspace after updating. Choose **Continue offline**, or open **Settings → Account & Sync** to sign in and select uploads. A local recovery snapshot is created before migration; download the offered JSON backup as well. Selecting private uploads does not share them. Personal expenses stay private. Savings goals stay private until you explicitly share them by adding a connected member or using Sharing.

The owner must publish a split and enable collaboration before inviting a connected friend into an existing member slot. Invitation acceptance grants access. Participants can add expenses, refunds and trip repayments, and correct their own entries; the owner manages members and final settlement. Turning collaboration off retains read access. Removing a participant revokes future server access; downloaded copies cannot be recalled.

Sync status shows pending work, conflicts, storage limits, last success and retry controls. Financial edit conflicts require a choice; rejected offline drafts remain recoverable. The per-owner application allowance is **5 MB of logical data per owner**. When full, keep tracking locally and export/clean up cloud data in Account & Sync. Entry counts are informational: passing 5,000 entries does not stop synchronization while below 5 MB. The allowance does not guarantee unlimited free hosting: Firebase's project-wide request/storage quotas apply separately. Deleting records does not reset daily request quotas.

Firebase project configuration is required before cloud accounts work in a deployment. Guest use works without Firebase settings. Follow [cloud setup and release verification](docs/cloud-setup.md).

## A typical split

1. Create a split and add the participants.
2. Add expenses, choose who paid, and confirm the shares.
3. Use **Repayment / advance** whenever someone returns money. Continue adding expenses normally.
4. Explore **Analytics** or export a full-history report.
5. When the plan is finished, choose **Start settlement**. This locks ordinary expense/member changes while you record remaining payments.

Current member and expense counts appear on Home, split cards, and the detail tabs. Refunds and repayments are tracked separately from expense counts and budget use.

## Saving with Savings goals

Open **Savings → New savings goal**, name your goal, and set a target. You are added as the first member; add other people from Members using just their names, saved contacts or connected accounts. Choosing a connected friend automatically publishes the goal and sends a separate invitation; they must accept to get access. **Add savings** logs money already saved outside the app, and **Spend savings** records purchases from the shared balance. Spending is blocked when it would overdraw the goal, including at an earlier date.

Progress uses the current balance. Reaching the goal does not close the goal; you can keep adding or spending. Member contribution percentages describe deposits, not ownership or debts. Removed members remain in historical activity. Use Savings goal actions to edit, archive/restore, or export CSV/PDF; JSON backups include the full savings history.

Home shows two active savings goals at a time with each saved balance, target and progress. Use Previous/Next to browse more goals without expanding the card, or See all to open Savings. From a goal, **Analytics → Export analytics PDF** downloads the complete branded report with member totals, the six-month trend, notes and full chronological history. Internal IDs are omitted; CSV/PDF filenames identify the savings goal and generation time.

## Install and update

Open the [published app](https://split-xl.vercel.app/) in your browser. Use the browser's install option, or **Share → Add to Home Screen** where supported.

For new versions, save any open forms and choose **Update now → Update and reload** from the notice. You can also use **More → Settings → App updates → Check for updates**. Saved records stay on the device; routine updates do not require reinstallation.

Updates need an internet connection. Offline use needs a previously cached app. See the [update guide](docs/updating.md) for details.

## Data and privacy

Expense records are stored locally in IndexedDB on the current browser and website address. **Guest mode is device-only**. Optional verified accounts can synchronize selected data through Firebase Authentication, authenticated Vercel endpoints and Firestore. No bank is connected and no money is transferred: payment entries record money already exchanged.

Guest records do not move between devices automatically. Cloud accounts restore selected, confirmed cloud records after sign-in; unsynced drafts remain on their original device. Keep a JSON backup before moving or clearing browser storage. Reports contain the currently saved records; deleted records and earlier edited versions cannot be reconstructed. Former members remain part of historical balances, and uncertain legacy allocations are flagged for review.

The app includes Vercel Analytics. To measure actual app use, filter the Vercel Analytics dashboard to `/dashboard` and use the Visitors metric plus the Devices panel. These are anonymous visitor estimates, not identified people or a permanent device census. See [usage analytics](docs/usage-analytics.md) and the [architecture guide](docs/architecture.md).

## Run locally

Requires Node.js 24.12 or newer in the Node 24 line, and npm.

```sh
git clone https://github.com/akshayxemo/SplitXL.git
cd SplitXL
npm ci
npm run dev
```

```sh
npm run build     # Type-check and build the production PWA
npm run preview   # Serve the production build
npm run lint      # Check code quality
npm test          # Run the test suite
```

Use the production preview for service-worker and offline verification. Development mode does not install the production worker. Tests live alongside the source and use Vitest with fake IndexedDB where needed.

## Built with

React, TypeScript, Vite, Tailwind CSS, Base UI/Radix controls, Dexie, Zustand, Firebase Authentication/Firestore, React Router, Recharts, React PDF, Zod, date-fns, Lucide, QRCode/ZXing, and vite-plugin-pwa/Workbox.

Amounts are stored as integer paise. Expenses retain their allocated shares so membership changes do not redistribute history. Debt suggestions use a greedy simplification algorithm; they do not guarantee the globally smallest number of payments.

## Contributor reference

| Guide | Covers |
| --- | --- |
| [Architecture](docs/architecture.md) | Runtime layers, calculations, persistence, migrations, and verification |
| [Agent and contributor guide](AGENTS.md) | Data safety, UI conventions, and development workflow |
| [Updating the app](docs/updating.md) | PWA updates, saved-data behavior, and export filenames |
| [Repayments and reports](docs/repayments-and-reports.md) | Active repayments, final settlement, and report detail coverage |

```text
src/app/          Routes, layout, and initialization
src/features/     Screens, feature queries/mutations, and tests
src/components/   Shared UI, dialogs, charts, and branding
src/lib/          Database, calculations, validation, and backup utilities
src/stores/       Session and appearance state
public/           App icons, favicon, and editable brand mark
docs/             Architecture, user guides, and README screenshots
```

The UI calls shared expense spaces **Splits**. Internal `Group` names and `/groups` routes remain for compatibility. The current database schema is version 8 and JSON export format is version 5.

The editable logo source is `public/brand-mark.svg`. Favicon files use versioned names so browsers can pick up refreshed artwork. The README screenshot is captured from the running app with fictional data; keep it in `docs/images/` when refreshing the UI.

## Contributing and license

Read [AGENTS.md](AGENTS.md), create a feature branch, keep changes focused, and include relevant verification in your pull request. Do not use real financial records or clear real browser storage during testing.

SplitXL is [MIT licensed](LICENSE). Contributions and [issue reports](https://github.com/akshayxemo/SplitXL/issues) are welcome.

### Friends, invitations and sync indicators

Accepted account connections appear as selectable contacts on both devices. Local contacts, discovered accounts, sent requests and connected accounts have separate labels. Email or QR matching never accepts a friendship automatically. Use Disconnect on a contact card to end its account connection while keeping local history.

The notification bell and Friends badge show incoming friend requests, split/savings invitations and response updates. Mobile More shows a dot when attention is needed. Accept or decline invitations in Friends. Declining softly removes the invited member; existing entries and saved expense allocations remain unchanged, and the owner receives an update. Accepted members see existing history, but acceptance does not redistribute earlier expense shares.

**Sync now checks selected spaces only.** Start with Settings → Account & Sync → Choose data to sync; later edits synchronize automatically online. Adding a connected member explicitly enables sharing and sends an invitation. Participants can add entries and correct only entries they recorded while collaboration is enabled. Savings permissions preserve shared-balance and chronological overdraft checks; savings activity never becomes a split debt.

Split and savings cards show touch-accessible cloud status. Home splits, savings goals, and Friends use compact pagination. Data Export clearly separates a whole-device backup from the selected account’s owned data. Automatic local recovery copies are in Data Import; cloud/local deletion controls remain in Settings’ bottom danger section.

For camera scanning, use HTTPS, allow the site’s camera permission and close other camera apps. SplitXL requests the rear camera. If access is blocked, use Upload QR image or an account ID; the app cannot override a browser or operating-system permission denial.

Automatic local recovery is a temporary device safety net before cloud uploads or discarding a conflicted draft. Data Import shows up to five copies per account, each retained for at most five days; cleanup runs when the app opens, while running, and when another copy is created. It restores saved record versions without removing records added later. Downloaded whole-device/account JSON backups are separate files and do not expire automatically. Connected accounts show Connected; Reconnect appears only when sign-in needs renewal.

From any owned split, **Sync this split** uploads only that split privately; subsequent changes sync automatically. Use Sharing for invitations. More starts with your account card (opens Settings), followed by notifications/navigation and a separate Log out action. The mobile header keeps the notification bell on the left and sync status on the right.

New profile QRs contain only the public account ID, so they work across preview/production URLs. Older `/connect/<account-ID>` QRs remain readable: SplitXL extracts the ID without visiting the encoded host, then looks it up in the current backend and asks you to confirm the profile. Image decoding failures and unrelated QR contents have separate messages. Scan requests camera permission directly from the tap; browser and phone permissions must both allow access.

Removing a cloud copy immediately stops uploads and clears its pending queue/checkpoint while keeping device history. If final server cleanup is interrupted, Account & Sync shows **Finish server cleanup** to retry. Device-only tombstones stay internal and are not listed as selected sync spaces. Friend connection actions live with the card’s other action buttons; the contact badge only describes its type.

## Release selection and rollback

Use `v0.1.2-offline-stable` for compatible offline-only tracking and `v0.2.0-hybrid-rc.1` for the reviewed hybrid candidate. Tags do not change production automatically. See the [step-by-step Vercel deployment and rollback guide](docs/releases-and-rollback.md), including installed PWA updates and preservation of local data.

**Release workflow:** `release/offline-stable` is a separate rollback release, not a branch to merge into hybrid main. Deploy its tag directly when switching production to offline mode. See [which branches should have pull requests](docs/releases-and-rollback.md#which-branch-should-have-a-pull-request).
