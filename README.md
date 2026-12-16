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
- **Offline use:** use the app after its first successful load and caching. Install it as a PWA, choose light/dark/system appearance, and update through an in-app prompt.

## A typical split

1. Create a split and add the participants.
2. Add expenses, choose who paid, and confirm the shares.
3. Use **Repayment / advance** whenever someone returns money. Continue adding expenses normally.
4. Explore **Analytics** or export a full-history report.
5. When the plan is finished, choose **Start settlement**. This locks ordinary expense/member changes while you record remaining payments.

Current member and expense counts appear on Home, split cards, and the detail tabs. Refunds and repayments are tracked separately from expense counts and budget use.

## Saving with Savings goals

Open **Savings → New savings goal**, name your goal, and set a target. You are added as the first member; add other people from Members using just their names. **Add savings** logs money already saved outside the app, and **Spend savings** records purchases from the shared balance. Spending is blocked when it would overdraw the goal, including at an earlier date.

Progress uses the current balance. Reaching the goal does not close the goal; you can keep adding or spending. Member contribution percentages describe deposits, not ownership or debts. Removed members remain in historical activity. Use Savings goal actions to edit, archive/restore, or export CSV/PDF; JSON backups include the full savings history.

Home shows two active savings goals at a time with each saved balance, target and progress. Use Previous/Next to browse more goals without expanding the card, or See all to open Savings. From a goal, **Analytics → Export analytics PDF** downloads the complete branded report with member totals, the six-month trend, notes and full chronological history. Internal IDs are omitted; CSV/PDF filenames identify the savings goal and generation time.

## Install and update

Open the [published app](https://split-xl.vercel.app/) in your browser. Use the browser's install option, or **Share → Add to Home Screen** where supported.

For new versions, save any open forms and choose **Update now → Update and reload** from the notice. You can also use **More → Settings → App updates → Check for updates**. Saved records stay on the device; routine updates do not require reinstallation.

Updates need an internet connection. Offline use needs a previously cached app. See the [update guide](docs/updating.md) for details.

## Data and privacy

Expense records are stored locally in IndexedDB on the current browser and website address. There is no cloud ledger synchronization, server login, or money transfer: payment entries record money already exchanged.

Switching devices, browsers, or website addresses does not move records automatically. Keep a JSON backup before moving or clearing browser storage. Reports contain the currently saved records; deleted records and earlier edited versions cannot be reconstructed. Former members remain part of historical balances, and uncertain legacy allocations are flagged for review.

The app includes Vercel Analytics. To measure actual app use, filter the Vercel Analytics dashboard to `/dashboard` and use the Visitors metric plus the Devices panel. These are anonymous visitor estimates, not identified people or a permanent device census. See [usage analytics](docs/usage-analytics.md) and the [architecture guide](docs/architecture.md).

## Run locally

Requires Node.js supported by the Vite version in `package.json` and npm.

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

React, TypeScript, Vite, Tailwind CSS, Base UI/Radix controls, Dexie, Zustand, React Router, Recharts, React PDF, Zod, date-fns, Lucide, and vite-plugin-pwa/Workbox.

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

The UI calls shared expense spaces **Splits**. Internal `Group` names and `/groups` routes remain for compatibility. The current database schema is version 7 and JSON export format is version 4.

The editable logo source is `public/brand-mark.svg`. Favicon files use versioned names so browsers can pick up refreshed artwork. The README screenshot is captured from the running app with fictional data; keep it in `docs/images/` when refreshing the UI.

## Contributing and license

Read [AGENTS.md](AGENTS.md), create a feature branch, keep changes focused, and include relevant verification in your pull request. Do not use real financial records or clear real browser storage during testing.

SplitXL is [MIT licensed](LICENSE). Contributions and [issue reports](https://github.com/akshayxemo/SplitXL/issues) are welcome.

## Offline stable release

`v0.1.2-offline-stable` retains the pre-hybrid app and adds database version 8 / JSON backup version 5 compatibility. It has no Firebase sign-in, synchronization runtime or collaboration API. Existing hybrid device data opens without a database downgrade. Cloud metadata and pending work are retained; enabled spaces are marked for safe reconciliation when a hybrid release is restored. See [release selection and Vercel rollback](docs/releases-and-rollback.md). Do not clear browser storage to switch versions.
