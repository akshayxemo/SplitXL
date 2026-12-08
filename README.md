# SplitXL

SplitXL keeps shared expenses clear—from a weekend trip to dinner with friends. Create a **split**, add your people, track costs, record repayments during the plan, and settle the remaining balances when you're done.

[Open SplitXL](https://split-xl.vercel.app/) · [Report an issue](https://github.com/akshayxemo/SplitXL/issues)

![SplitXL dashboard showing personal balances, split member and expense counts, and recent activity](docs/images/dashboard.jpg)

*Current desktop dashboard, shown with fictional demo data.*

## What you can do

- **Shared splits:** organize travel, dining, parties, or other occasions; add members and an optional shared budget.
- **Flexible sharing:** divide expenses equally, among selected people, by exact amounts, or by percentage. Preview each person's share before saving.
- **Optional amount calculator:** calculate beside an amount or each member's exact share, then apply the result. You can always type amounts directly; the record is saved separately.
  Use `%` for discounts or taxes: `1000 − 10%` gives `900`, `1000 + 18%` gives `1180`, and `1000 × 18%` gives `180`.
- **Repayments during a trip:** record money returned by a member while keeping expense entry open. Payments adjust balances without counting as spending.
- **Final settlement:** see who owes whom, record partial or full payments, and archive finished splits.
- **Useful analytics:** explore category, member, and monthly spending inside each split, with selectable charts and clear budget-overrun indicators.
- **Personal expenses:** keep individual purchases separate, with categories, notes, per-expense budgets, and compact filters.
- **Readable reports:** export branded personal or split PDFs with clear report headings, member summaries, chronological records, notes, and saved shares. Internal record IDs are omitted. Filenames include the subject and generation timestamp.
- **Local backups:** export and restore JSON backups; export personal expenses as CSV. PDF and CSV reports are separate from restorable JSON backups.
- **Offline use:** use the app after its first successful load and caching. Install it as a PWA, choose light/dark/system appearance, and update through an in-app prompt.

## A typical split

1. Create a split and add the participants.
2. Add expenses, choose who paid, and confirm the shares.
3. Use **Record repayment** whenever someone returns money. Continue adding expenses normally.
4. Explore **Analytics** or export a full-history report.
5. When the plan is finished, choose **Start settlement**. This locks ordinary expense/member changes while you record remaining payments.

Current member and expense counts appear on Home, split cards, and the detail tabs. Refunds and repayments are tracked separately from expense counts and budget use.

## Install and update

Open the [published app](https://split-xl.vercel.app/) in your browser. Use the browser's install option, or **Share → Add to Home Screen** where supported.

For new versions, save any open forms and choose **Update now → Update and reload** from the notice. You can also use **Settings → App updates → Check for updates**. Saved records stay on the device; routine updates do not require reinstallation.

Updates need an internet connection. Offline use needs a previously cached app. See the [update guide](docs/updating.md) for details.

## Data and privacy

Expense records are stored locally in IndexedDB on the current browser and website address. There is no cloud ledger synchronization, server login, or money transfer: payment entries record money already exchanged.

Switching devices, browsers, or website addresses does not move records automatically. Keep a JSON backup before moving or clearing browser storage. Reports contain the currently saved records; deleted records and earlier edited versions cannot be reconstructed. Former members remain part of historical balances, and uncertain legacy allocations are flagged for review.

The app includes Vercel Analytics. See the [architecture guide](docs/architecture.md) for the network and storage boundaries.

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

The UI calls shared expense spaces **Splits**. Internal `Group` names and `/groups` routes remain for compatibility. The current database schema is version 6 and JSON export format is version 3.

The editable logo source is `public/brand-mark.svg`. Favicon files use versioned names so browsers can pick up refreshed artwork. The README screenshot is captured from the running app with fictional data; keep it in `docs/images/` when refreshing the UI.

## Contributing and license

Read [AGENTS.md](AGENTS.md), create a feature branch, keep changes focused, and include relevant verification in your pull request. Do not use real financial records or clear real browser storage during testing.

SplitXL is [MIT licensed](LICENSE). Contributions and [issue reports](https://github.com/akshayxemo/SplitXL/issues) are welcome.
