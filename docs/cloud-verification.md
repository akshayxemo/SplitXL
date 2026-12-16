# Hybrid accounts verification

## Automated checks

The 2026-12-16 run passed **226 regular tests across 38 files**, with the four emulator-only tests skipped in that run. All **4 Auth/Firestore emulator tests** passed separately, including shared Savings consent and participant authorship. ESLint, both server type configurations, native server startup, and the production build passed. The build still reports large vendor chunks and an outdated Browserslist dataset.

Coverage includes guest writes without outbox activity; atomic local writes/queue rollback; separate account queues; browser-local identity mapping; first-download collisions; acknowledgement/cursor races; resumable uploads after a lost acknowledgement; account-scoped migration; schema-seven upgrades; backup authority stripping and internal rollback; integer shares and advances; final payment protections; concurrent savings spending and historical corrections; quotas and cleanup; friend consent, separate split invitations, participant edit ownership and removal; actual Firebase tokens, direct-client rules and real Firestore transaction conflicts. Existing financial, export and savings tests remain in the full suite.

An earlier run concurrent with another full test process hit the existing category dialog test's fixed-delay timing assertion. The final full run passed. The category dialog test now waits for its asynchronous state rather than relying on a fixed delay.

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

Follow [cloud setup](cloud-setup.md). A configured Firebase/Vercel preview was available in the later verification phase: Google sign-in, selected migration, independent Chrome restoration and bidirectional personal-expense sync were verified. A synthetic expense was changed to INR 67.89 in Chrome, received by the original browser, changed back to INR 56.78 there, and received again by Chrome; reload retained one record and Synced status on both. The new social/Savings fixes described below were checked locally against emulators, not against two real production identities. Verification/reset email delivery and physical mobile camera capture remain release checks. Main was not merged or deployed by this task.

A shared split cached for another local account on the same browser origin is deliberately not adopted. Use separate browser profiles for different people; Account & Sync explains this restriction. Private account queues remain isolated. This is a limitation relative to seamless same-browser switching for collaborators.

`npm audit --omit=dev` is not clean. It includes pre-existing tool dependencies classified under production (notably shadcn's MCP/Express tree) and a moderate advisory through Firebase's unused Crashlytics module. The application/server Zod dependency was updated to a patched release; a separate nested tool copy is still reported. Do not treat successful functional checks as a clean dependency-security audit. Review the dependency tree before production rollout; no broad forced dependency upgrade was applied.

## Social, Savings and layout fixes — 2026-12-16

Regression coverage includes sender-side contact creation, repeat/concurrent refreshes without duplicates, preserved notes, accepted/declined notifications, savings invitations, owner-only settings, participant author checks, reinstated-member fresh consent, declined invitations in archived splits and savings goals, preserved historical shares, no 5,000-entry cutoff below 5 MB, and offline-copy backup authority stripping.

Using disposable Auth/Firestore accounts on independent localhost/127.0.0.1 origins, browser checks verified:

- Verified email/name populated in Settings, with sign-in email read-only and local profile fields distinguished.
- Notification bell, Friends badge, and mobile More indication for an incoming request; acceptance created selectable contacts on recipient and sender.
- Mobile upload-selection sheet at 390px had no horizontal overflow; both action buttons fit. Scope text explains selection and automatic sync.
- Adding a connected member to a previously device-only savings goal published it, enabled collaboration and delivered a separate invitation. Before acceptance, the peer had no space access.
- Peer accepted, saw the goal in Savings, recorded INR 12.34 under their member, and the owner received it automatically. Participant screens hid owner membership/settings/deletion controls.
- Mobile dark-theme guest Savings, card status details and nested date Apply preserved the parent entry draft. A cached production preview reloaded with the origin server stopped; a new INR 1.23 deposit persisted through another reload (balance INR 58.01).

Camera startup now uses explicit rear-camera constraints, autoplay/muted/inline video, stream cleanup and permission-specific guidance. QR-image upload and account-ID fallback are implemented. The browser automation file-chooser attempt stalled before an image could be selected, so image decoding and physical-phone capture are **not claimed as verified**. No live user data was cleared for these checks.

## Settings, QR and navigation follow-up — 2026-12-16

The regular suite now passes 234 tests (four emulator-only tests skipped), with lint and the production build passing. New coverage checks five-copy/five-day account-scoped retention, expired-copy rejection, connected/missing/rejected auth presentation, portable QR upload parsing and distinct decode errors, camera denial handling, and direct split upload selecting only that space without invitations. Branded QR pixel data for both public IDs and legacy preview URLs was decoded with the installed ZXing reader successfully. Actual physical-phone camera permission remains a device check.

A fresh production preview verified desktop and 390px dark-mode Settings with recovery placed once under Data Import and no horizontal overflow. Recovery cleanup affects only temporary device copies; downloaded JSON backups and financial records are untouched. Recovery restores saved versions and keeps records added later.

The follow-up also verifies interrupted cloud purge detaching queues/checkpoints, explicit purge retry, legacy disabled metadata cleanup, stale download rejection, and a migration batch completing after cloud removal without resurrecting its checkpoint. More was checked at 390px with a long account name: the first account card opened Settings and closed the sheet, while Log out remained a separate action. Friend connection buttons were moved to the card action section. The acknowledgement regression test now orders queued operations by durable sequence, avoiding timestamp ties.

Final follow-up verification passed **237 regular tests across 44 files**, with four emulator-only tests skipped (server authorization was unchanged in this follow-up). Lint and production build passed. One earlier run hit host temporary-disk exhaustion; only task-created package cache/archive files were removed before the successful rerun. No application/user data was cleared.

## Release-candidate verification — 2026-12-16

Hybrid `v0.2.0-hybrid-rc.1`: **245 regular tests across 48 files passed**, with the four emulator-only tests skipped in that run; all **4 Firebase Auth/Firestore emulator integration tests passed separately**. Lint, server type/runtime checks and production build passed. The emulator journey now covers simultaneous independent owner/participant entries and decline → restore the same member slot → re-invite → accept. Full-page notification tests exercise both response actions without opening a dialog or routing to Friends. Server tests verify 15-message retention, complete space-root/subcollection cleanup and rejection of an old generation's offline operation after re-publication. Queue/rollback tests cover redundant root timestamps, unused duplicate member drafts, and capturing edits made by the offline release before cloud downloads.

Offline `v0.1.2-offline-stable`: **185 tests across 32 files, lint and production build passed**. A version-eight database fixture retained its expense, exact paise and pending metadata when opened by the offline build; local editing persisted through reopening and the resume marker was set. The offline release is based on pre-hybrid commit `d4c1f6d`, because remote main already contained an earlier hybrid merge when fetched. Neither release preparation nor tagging changes the production deployment.

Production Google OAuth and physical-device camera/install checks were not repeated in this follow-up. No real user database was cleared for verification. Both release tags and the Vercel promotion/rollback process are documented in `docs/releases-and-rollback.md`.
