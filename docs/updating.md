# Updating SplitXL

Installed SplitXL apps and browser tabs receive new app versions from the same published website. You do not need to uninstall or reinstall the app.

## Update on your phone or computer

1. Connect to the internet and open SplitXL. When a version has finished downloading, an **A new SplitXL is ready** notice appears. You can also open **Settings → App updates → Check for updates**.
2. Save any unfinished forms in all open SplitXL windows. Choose **Update now**, then **Update and reload**. The app reloads into the new version.
3. Continue using your saved records. Expenses, splits, members, recorded payments, and preferences remain in the same browser storage.

**Later** dismisses the notice. The available update remains accessible in Settings. Updating reloads open app windows; unfinished form drafts are not saved automatically. The installed build date in Settings helps identify the version currently running.

You can use the cached version offline. An internet connection is needed to discover and download a new version. If checking fails, reconnect and try again. Keep using the existing version in the meantime.

## Keeping your records safe

App updates replace application files; they do not clear the local database. Your records belong to the browser and website address where you created them. Switching browsers, devices, or website addresses does not move those records automatically. Use **Settings → Export JSON** and import that backup when moving.

Do not clear site data or uninstall as an update step. Browser storage can be removed separately by device settings, so keeping a JSON backup is still useful. A PDF is a readable report, not a restorable database backup.

Home Screen and launcher icon refreshes are controlled separately by the browser or operating system. The app update notice updates the app code; it does not promise an immediate launcher icon refresh.

## Publishing and verification for contributors

- Build and publish the complete production output to the existing origin. A local commit alone does not release an update.
- `src/lib/app-update.ts` registers the production worker once. VitePWA uses `prompt`, `skipWaiting: false`, and `clientsClaim: true`. A downloaded worker waits for the explicit update action; activation claims clients so they reload successfully.
- Background checks run when the app becomes visible or reconnects, at most once per hour. Settings provides a manual check. Development mode does not install the production worker.
- Keep PDF fonts in the precache so a cached app can export reports offline.
- Verify two different production builds at the same disposable origin. Save a split and expense in build A, publish build B, check that Later does not reload, then apply the update and confirm the same records and preferences remain. Do not reset real user storage.
- This release replaces the previous automatic-update policy. A user still running the old worker may follow that worker's automatic behavior during this first rollout. Subsequent releases use the explicit update notice.

## PDF reports

Reports use SplitXL branding, embedded Noto Sans fonts, generated date/time with timezone, transaction date/time, and page numbers. Decorative emoji are omitted only from the exported text; the saved record remains unchanged. Reports preserve rupee symbols and supported accented text.

Filenames use local time and include a UTC offset:

```text
SplitXL-<personal-or-split>-<report-subject>-YYYY-MM-DD_HH-mm-ss+HHMM.pdf
SplitXL-split-goa-trip-2026-12-05_23-19-14+0530.pdf
```

The report subject identifies the selected split or personal reporting period. The timestamp identifies when the PDF was generated.
