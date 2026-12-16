# Releases and rollback

Two independent releases are available:

| Tag | Purpose |
| --- | --- |
| `v0.1.2-offline-stable` | Last pre-hybrid app plus database/backup compatibility. No Firebase sign-in, sync runtime or collaboration endpoints. |
| `v0.2.0-hybrid-rc.1` | Accounts, offline synchronization and collaborative Splits/Savings release candidate, kept on `feat/hybrid-accounts-sync` for review. |

Tags identify immutable commits; creating a tag does not switch the live website. Main already contained an earlier hybrid PR when these releases were prepared. The offline release is therefore on `release/offline-stable`, based on the last offline main commit, rather than reverting current main. Do not move or overwrite published tags; use a new version for fixes.

## Deploy a selected tag in Vercel

1. Save open forms and download a whole-device JSON backup from SplitXL Settings. Device data is tied to its browser and origin; use the existing production domain when switching releases.
2. In your local repository, obtain the exact release commit:

   ```sh
   git fetch origin --tags
   git rev-list -n 1 v0.1.2-offline-stable
   ```

3. In Vercel, open the SplitXL project → Deployments → Create Deployment. Supply that **commit SHA** as the Git reference. You can also select `release/offline-stable`, but verify its commit against the tag. Wait for the build, open the preview and verify the expected offline navigation and saved-record behavior using synthetic data.
4. Promote the verified deployment to Production from its menu. Preview-to-production promotion can rebuild with production environment variables; wait for its successful production build. Record the deployment URL and release SHA.
5. On each installed PWA, open the app online, save drafts, then use Settings → App updates → Check for updates → Update now and confirm reload. Close/reopen other app windows if they are still showing the previous build. Do not clear site data or reinstall to change versions. Browsers discover the service-worker change asynchronously; an app kept offline cannot receive a deployment change immediately.

To return to hybrid, repeat the same steps with the SHA for `v0.2.0-hybrid-rc.1`, or with the later reviewed release tag after merging. Hybrid production also needs the Firebase client/server environment variables and authorized production domain described in [cloud setup in the hybrid release](https://github.com/akshayxemo/SplitXL/blob/v0.2.0-hybrid-rc.1/docs/cloud-setup.md). The offline release needs no Firebase configuration.

If the desired version has already served production, Vercel’s deployment menu/Instant Rollback can restore an existing production deployment without changing Git history. Availability and selectable history depend on the Vercel plan. A matching existing deployment can also be selected using:

```sh
vercel rollback <deployment-url>
# Return to a verified newer deployment:
vercel promote <deployment-url>
```

Use the current [Vercel Git deployment guide](https://vercel.com/docs/git), [promotion guide](https://vercel.com/docs/deployments/promoting-a-deployment), and [rollback guide](https://vercel.com/docs/instant-rollback) for dashboard controls and plan-specific behavior. Checking out a tag locally alone does **not** deploy it. Avoid force-pushing/resetting main to perform a rollback. New pushes to the configured production branch can deploy a newer build again; coordinate them while intentionally serving the offline release.

## Data behavior when switching

- The original pre-hybrid app used IndexedDB version 7. The tagged offline release supports version 8 and backup format 5, so it can open a browser already used by hybrid without downgrading or clearing the database. Historical paise, IDs and allocated shares remain intact.
- The offline app preserves cloud metadata but does not contact Firebase. It marks enabled spaces as having been used offline. Upon return to hybrid and valid sign-in, the hybrid app captures local record differences into its durable queue **before downloading server changes**. Local pending drafts are retained; author/permission, lifecycle and savings-balance checks still apply on upload.
- Different newly added entries can synchronize together. Genuine competing edits to the same financial record still need review; they are never silently overwritten. A space deleted in the offline app stays paused on return until you explicitly remove its cloud copy or restore it. Offline deletion is not remote deletion.
- Rollback changes the deployed application, not Firestore or Firebase accounts. Cloud history and other participants are not automatically deleted. To erase a selected cloud space, use Remove cloud copy in hybrid and complete server cleanup before switching.
- Removing a cloud copy deletes its ledger, members, receipts, invitations, related notification messages and space document. Your device records remain. Account sign-in/profile, friends and other selected spaces are separate; remove those explicitly or delete the cloud account if that is your intent.
- App updates are optional prompts, not a gate on expense entry. Save drafts before accepting a reload. An unreachable update endpoint leaves local tracking available.
