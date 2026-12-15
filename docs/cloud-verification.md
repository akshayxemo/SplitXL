# Hybrid accounts verification

## Automated checks

The final implementation run passed **214 tests across 36 files**, including Auth/Firestore emulator integration, plus ESLint and the production build. The build still reports large vendor chunks and an outdated Browserslist dataset.

Coverage includes guest writes without outbox activity; atomic local writes/queue rollback; separate account queues; browser-local identity mapping; first-download collisions; acknowledgement/cursor races; resumable uploads after a lost acknowledgement; account-scoped migration; schema-seven upgrades; backup authority stripping and internal rollback; integer shares and advances; final payment protections; concurrent savings spending and historical corrections; quotas and cleanup; friend consent, separate split invitations, participant edit ownership and removal; actual Firebase tokens, direct-client rules and real Firestore transaction conflicts. Existing financial, export and savings tests remain in the full suite.

An earlier run concurrent with another full test process hit the existing category dialog test's fixed-delay timing assertion. The final full run passed. No application behavior was changed to accommodate that timing assertion.

## Browser checks performed

Used a production PWA build against disposable local Auth/Firestore emulators, with synthetic accounts and independent localhost/127.0.0.1 browser origins:

- Guest creation, device-only introduction and account setup entry.
- Verified email sign-in, personal QR display, private upload selection and successful migration.
- Expense form date Apply retained the parent draft; direct amount input and category selection saved normally.
- A second local workspace restored a confirmed expense of INR 123.45 after sign-in.
- Stopped both preview and API servers. Cached app reload succeeded, a new INR 67.89 expense saved, and another reload retained both entries with Changes pending.
- Restarted servers, used Sync now, and verified zero pending changes and INR 191.34 on the first workspace.
- Inspected mobile dark-mode presentation, desktop navigation and account lookup dialog. Escape closed the lookup dialog. Camera scanning was unavailable in this browser; manual account-ID entry remained available. Physical QR capture was not verified.

The new-device flow exposed duplicate unused default categories. Sync now removes only matching unused device defaults and preserves referenced category IDs; a regression test covers this behavior.

## Before merging or enabling cloud accounts

Follow [cloud setup](cloud-setup.md). No production Firebase project, credentials, OAuth domain, email-delivery configuration or deployed preview was available during implementation. Production Google sign-in, verification/reset email delivery, deployed indexes and physical mobile scanning remain release checks. Main was not merged or deployed by this implementation task.

A shared split cached for another local account on the same browser origin is deliberately not adopted. Use separate browser profiles for different people; Account & Sync explains this restriction. Private account queues remain isolated. This is a limitation relative to seamless same-browser switching for collaborators.

`npm audit --omit=dev` is not clean. It includes pre-existing tool dependencies classified under production (notably shadcn's MCP/Express tree) and a moderate advisory through Firebase's unused Crashlytics module. The application/server Zod dependency was updated to a patched release; a separate nested tool copy is still reported. Do not treat successful functional checks as a clean dependency-security audit. Review the dependency tree before production rollout; no broad forced dependency upgrade was applied.
