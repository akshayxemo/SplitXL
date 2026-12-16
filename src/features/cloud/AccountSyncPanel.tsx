import { pruneDetachedSyncMetadata } from "@/lib/cloud/cleanup"
import { firebaseConfigured, observeCloudAuth } from "@/lib/cloud/firebase"
import { needsCloudSignIn } from "@/lib/cloud/auth-state"
import { ConflictDetails } from "./ConflictDetails"
import { useEffect, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { useNavigate } from "react-router-dom"
import {
  Cloud,
  Download,
  RefreshCw,
  QrCode,
  Upload,
  Trash2,
  ShieldCheck,
  Check,
  HardDrive,
  LogIn
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FocusDialog } from "@/components/FocusDialog"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import {
  beginMigration,
  availableMigrationChoices,
  resumeMigration,
  type MigrationChoice
} from "@/lib/cloud/migration"
import { retryCloudSync, removeCloudSpace, resolveOperation } from "@/lib/cloud/sync"
import { cloudRequest } from "@/lib/cloud/transport"
import { CLOUD_BYTES, type Usage, type SyncSpace } from "@/lib/cloud/protocol"
import { downloadExport, exportAccountData } from "@/lib/export-import"
import { CloudLoginDialog } from "./CloudLoginDialog"
import { AccountQRDialog } from "./IdentityDialog"
import { SpaceSyncBadge } from "./SyncStatus"
import { disconnectCloudSession } from "@/lib/cloud/accounts"

export function AccountSyncPanel({ dangerZone = false }: { dangerZone?: boolean }) {
  const user = useAuthStore((s) => s.user)!,
    navigate = useNavigate()
  const binding = useLiveQuery(() => db.accountBindings.get(user.accountId), [user.accountId])
  const spaces = useLiveQuery(
    () => db.syncSpaces.where("accountId").equals(user.accountId).filter(s=>s.enabled||!!s.cleanupPending).toArray(),
    [user.accountId]
  )
  const outbox = useLiveQuery(
    () => db.syncOutbox.where("accountId").equals(user.accountId).toArray(),
    [user.accountId]
  )
  const checkpoints = useLiveQuery(async()=>{
    const enabled=await db.syncSpaces.where("accountId").equals(user.accountId).filter(s=>s.enabled).toArray()
    const ids=new Set(enabled.map(s=>s.id))
    return db.migrationCheckpoints.where("accountId").equals(user.accountId).filter(c=>!c.complete&&ids.has(c.spaceId)).toArray()
  },[user.accountId])
  const [login, setLogin] = useState(false),
    [qr, setQR] = useState(() =>
      Boolean(!dangerZone && user.remoteUid && !localStorage.getItem(`splitxl-qr-welcome:${user.remoteUid}`))
    ),
    [choices, setChoices] = useState<MigrationChoice[] | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [personalFrom, setPersonalFrom] = useState("")
  const [connection, setConnection] = useState<"checking" | "connected" | "reconnect">("checking")
  const [authRejected, setAuthRejected] = useState(false)
  const [usage, setUsage] = useState<Usage | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("")
  const [remove, setRemove] = useState<SyncSpace | null>(null),
    [discard, setDiscard] = useState<string | null>(null),
    [deleteAccount, setDeleteAccount] = useState(false),
    [deleteText, setDeleteText] = useState("")
  useEffect(()=>{void pruneDetachedSyncMetadata(user.accountId).catch(()=>{})},[user.accountId])
  useEffect(() => {
    if (dangerZone || user.mode !== "cloud" || !firebaseConfigured) return
    return observeCloudAuth(remote => {
      setConnection(remote?.uid === user.remoteUid && remote?.emailVerified ? "connected" : "reconnect")
    })
  }, [dangerZone, user.mode, user.remoteUid])
  async function refreshUsage() {
    const result = await cloudRequest<Usage>("storage.usage")
    setUsage(result)
    setAuthRejected(false)
  }
  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      await action()
      if (success) setMessage(success)
    } catch (e) {
      if (needsCloudSignIn(e)) setAuthRejected(true)
      setError(
        e instanceof Error
          ? e.message
          : "Could not finish this action. Your local data is retained."
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let active = true
    if (!dangerZone && user.mode === "cloud" && navigator.onLine)
      void cloudRequest<Usage>("storage.usage")
        .then((value) => {
          if (active) {setUsage(value);setAuthRejected(false)}
        })
        .catch(e => {if(active && needsCloudSignIn(e))setAuthRejected(true)})
    return () => {
      active = false
    }
  }, [user.mode, user.accountId, user.remoteUid, dangerZone])
  const chosen = choices?.filter((c) => selected.includes(c.id)) ?? [],
    bytes = chosen.reduce((n, c) => n + c.bytes, 0),
    entries = chosen.reduce((n, c) => n + c.entries, 0)
  async function preview() {
    const rows = await availableMigrationChoices(user.accountId, personalFrom)
    setChoices(rows)
    setSelected([])
  }
  async function backup() {
    downloadExport(await exportAccountData(user.accountId))
  }
  if (dangerZone && user.mode !== "cloud") return null
  return (
    <Card id={dangerZone ? "cloud-recovery" : "account-sync"} className={dangerZone ? "border-0 bg-transparent shadow-none ring-0" : undefined}>
      {!dangerZone && <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Cloud className="size-5" />
          Account & Sync
        </CardTitle>
      </CardHeader>}
      <CardContent className="space-y-5">
        {!dangerZone && (user.mode !== "cloud" ? (
          <>
            <p className="text-sm text-muted-foreground">
              You are using a device-only workspace. Everything stays available offline. Create an
              account to choose cloud data, connect with friends and share splits.
            </p>
            <Button onClick={() => setLogin(true)}>
              <LogIn />
              Set up account and sync
            </Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{user.displayName}</p>
                <p className="text-sm text-muted-foreground">{binding?.email ?? user.email}</p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="size-3.5" />
                  {!firebaseConfigured ? "Cloud unavailable · local access retained" : connection === "checking" ? "Checking sign-in…" : connection === "reconnect" || authRejected ? "Sign-in needs renewal · local data retained" : "Connected · offline access retained"}
                </p>
              </div>
              {(connection === "reconnect" || authRejected) && <Button variant="outline" onClick={() => setLogin(true)}>
                <LogIn />
                Reconnect account
              </Button>}
            </div>
            {binding?.syncWarning && (
              <p
                role="status"
                className="rounded-xl border border-amber-500/30 p-3 text-sm text-amber-800 dark:text-amber-200"
              >
                {binding.syncWarning}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  label: "Cloud data",
                  value: usage
                    ? `${(usage.bytes / 1_000_000).toFixed(2)} / 5 MB`
                    : "Connect to check usage",
                  pct: usage ? usage.bytes / CLOUD_BYTES : 0
                },
                {
                  label: "Financial entries",
                  value: usage ? `${usage.entries.toLocaleString()} · no entry cap` : "—",
                  pct: 0
                }
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border p-4">
                  <p className="text-xs font-semibold text-muted-foreground">{stat.label}</p>
                  <p className="my-2 text-lg font-bold">{stat.value}</p>
                  <div
                    role="progressbar"
                    aria-label={stat.label}
                    aria-valuenow={Math.round(stat.pct * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className={`h-full rounded-full ${stat.pct >= 1 ? "bg-amber-500" : "bg-primary"}`}
                      style={{ width: `${Math.min(stat.pct * 100, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              The allowance covers your owned records. Shared split entries use the owner's
              allowance. Archiving does not free cloud storage. Device-only records and generated
              reports do not consume it.
            </p>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm"><p className="font-semibold">Choose once, sync automatically</p><p className="mt-1 text-muted-foreground">Sync now checks only spaces you have selected. It does not upload all device data. Choose data to sync first; future changes to selected spaces sync automatically when online. Adding a connected member also selects and shares that split or savings goal after invitation acceptance.</p></div>
            <div className="flex flex-wrap gap-2 [&>button]:max-w-full [&>button]:whitespace-normal [&>button]:h-auto [&>button]:min-h-10">
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await retryCloudSync(user.accountId)
                    await refreshUsage()
                  }, "Sync checked. Pending or blocked changes are listed below.")
                }
              >
                <RefreshCw />
                Sync now
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => run(preview)}>
                <Upload />
                Choose data to sync
              </Button>
              {binding && (
                <Button variant="outline" onClick={() => setQR(true)}>
                  <QrCode />
                  My QR
                </Button>
              )}

            </div>
            <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-primary"
                checked={binding?.discoverable ?? true}
                disabled={busy || !binding}
                onChange={(e) => {
                  const discoverable = e.target.checked
                  void run(async () => {
                    const profile = await cloudRequest<{ discoverable: boolean }>(
                      "profile.update",
                      { discoverable }
                    )
                    await db.accountBindings.update(user.accountId, {
                      discoverable: profile.discoverable
                    })
                  })
                }}
              />
              <span>
                <span className="font-semibold">Find me by verified email</span>
                <span className="mt-1 block text-muted-foreground">
                  People who know your exact email can find your public name and request friendship.
                  Your email is not listed publicly.
                </span>
              </span>
            </label>
            <p className="text-sm text-muted-foreground">
              {outbox?.length ?? 0} pending local changes. Offline changes stay on this device until
              the server confirms them.
            </p>
            <div className="max-h-96 space-y-3 overflow-y-auto" aria-label="Selected cloud spaces">
              {spaces?.map((space) => (
                <div key={space.id} className="space-y-2 rounded-xl border p-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <p className="min-w-0 break-words font-semibold">{space.name}</p>
                    <span className="shrink-0">{space.cleanupPending?<span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Cleanup paused</span>:<SpaceSyncBadge space={space} />}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {space.role === "owner" ? "Owned by you" : "Shared with you"}
                    {space.lastSyncedAt
                      ? ` · Last synced ${new Date(space.lastSyncedAt).toLocaleString()}`
                      : ""}
                  </p>
                  {space.error && (
                    <p className="text-sm text-amber-800 dark:text-amber-200">{space.error}</p>
                  )}
                  {(space.enabled || space.cleanupPending) && space.role === "owner" && (
                    <Button variant="outline" size="sm" className="h-auto min-h-10 max-w-full whitespace-normal text-left" onClick={() => setRemove(space)}>
                      <HardDrive />
                      {space.cleanupPending?"Finish server cleanup":"Remove cloud copy"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {checkpoints?.map((c) => (
              <div key={c.id} className="rounded-xl border border-amber-500/30 p-3 text-sm">
                <p>
                  Migration paused: {c.next} of {c.snapshot.length} records uploaded. Your original
                  device data is retained.
                </p>
                <Button
                  className="mt-2"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await resumeMigration(c.id)
                      await refreshUsage()
                    }, "Migration complete.")
                  }
                >
                  <RefreshCw />
                  Resume migration
                </Button>
              </div>
            ))}
            {outbox
              ?.filter((op) => op.status === "attention")
              .map((op) => (
                <div
                  key={op.id}
                  className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"
                >
                  <p className="text-sm font-semibold">A local draft needs review</p>
                  <p className="text-sm">{op.error}</p>
                  {op.conflict && (
                    <div className="grid gap-2 text-xs sm:grid-cols-2">
                      <div>
                        <p className="font-semibold">Your draft</p>
                        <ConflictDetails
                          data={op.changes.find((c) => c.id === op.conflict?.id)?.data}
                        />
                      </div>
                      <div>
                        <p className="font-semibold">Current server record</p>
                        <ConflictDetails data={op.conflict.data} />
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {op.conflict && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => run(() => resolveOperation(op.id, "local"))}
                      >
                        <Upload />
                        Submit my correction
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setDiscard(op.id)}>
                      <RefreshCw />
                      Use server version
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => run(backup, "Draft backup downloaded.")}
                    >
                      <Download />
                      Back up first
                    </Button>
                  </div>
                </div>
              ))}
          </>
        ))}
        {dangerZone && <>
            {user.mode === "cloud" && <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
              <p className="font-semibold text-destructive">Delete cloud account</p>
              <p className="my-2 text-sm text-muted-foreground">
                Deleting your cloud account removes its private cloud copies and owned shared splits and savings goals
                for every participant. Device copies are kept until separately removed.
              </p>
              <Button variant="destructive" disabled={busy} onClick={() => setDeleteAccount(true)}>
                <Trash2 />
                Delete cloud account
              </Button>
            </div>}
        </>}
        {message && (
          <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <CloudLoginDialog
          open={login}
          onClose={() => setLogin(false)}
          localId={user.accountId}
          onSuccess={() => {
            setLogin(false)
            setAuthRejected(false)
            setQR(true)
            navigate("/settings#account-sync")
          }}
        />
        {binding && (
          <AccountQRDialog
            open={qr}
            onClose={() => {
              setQR(false)
              if (binding) localStorage.setItem(`splitxl-qr-welcome:${binding.uid}`, "1")
            }}
            publicId={binding.publicId}
            displayName={binding.displayName}
          />
        )}
        <FocusDialog
          open={choices !== null}
          onOpenChange={(value) => {
            if (!value && !busy) setChoices(null)
          }}
          title="Choose cloud data"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Only your owned data is listed. A recovery snapshot is created before upload. Splits
              are uploaded privately; invitations are a separate action.
            </p>
            <div className="space-y-2">
              <label htmlFor="migration-since" className="text-sm font-semibold">
                Personal expense history from (optional)
              </label>
              <Input
                id="migration-since"
                type="date"
                value={personalFrom}
                onChange={(e) => setPersonalFrom(e.target.value)}
              />
              <Button variant="outline" size="sm" onClick={() => run(preview)}>
                <RefreshCw />
                Refresh selection
              </Button>
            </div>
            <div className="max-h-[38vh] space-y-2 overflow-y-auto pr-1" aria-label="Available cloud spaces">{choices?.map((choice) => (
              <label
                key={choice.id}
                className="flex items-start gap-3 rounded-xl border p-3 text-sm"
              >
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary"
                  checked={selected.includes(choice.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, choice.id]
                        : selected.filter((id) => id !== choice.id)
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <span className="font-semibold">{choice.name}</span>
                  <span className="mt-1 block text-muted-foreground">
                    {choice.entries} financial entries · {(choice.bytes / 1_000_000).toFixed(2)} MB
                    estimated
                  </span>
                </span>
              </label>
            ))}
            </div><p className="text-sm">
              Selected: {entries} entries · {(bytes / 1_000_000).toFixed(2)} MB estimated. Existing
              cloud use is additional.
            </p>
            {bytes + (usage?.bytes ?? 0) > CLOUD_BYTES ? (
              <p className="text-sm text-destructive">
                Select less data or free cloud space. Nothing will be truncated.
              </p>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2 [&>button]:h-auto [&>button]:min-h-11 [&>button]:whitespace-normal">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => run(backup, "Backup downloaded.")}
              >
                <Download />
                Back up this account
              </Button>
              <Button
                disabled={
                  busy ||
                  !chosen.length ||
                  bytes + (usage?.bytes ?? 0) > CLOUD_BYTES
                }
                onClick={() =>
                  run(async () => {
                    await beginMigration(user.accountId, chosen)
                    setChoices(null)
                    await refreshUsage()
                  }, "Selected data synced privately.")
                }
              >
                <Check />
                {busy ? "Uploading…" : "Sync selected data"}
              </Button>
            </div>
          </div>
        </FocusDialog>
        <ConfirmationModal
          open={!!remove}
          onOpenChange={(value) => {
            if (!value) setRemove(null)
          }}
          title={remove?.cleanupPending?"Finish server cleanup?":"Remove this cloud copy?"}
          description={
            remove?.cleanupPending
              ? "Cloud access is already removed. This retries deletion of remaining server records. Your device history stays intact."
              : remove?.collaborative
              ? "This removes the shared split from the server for all participants. Existing device copies cannot be recalled. Export first. Your device copy remains available offline."
              : "Your device copy stays available offline. Other devices will no longer receive this cloud history. Export first if needed."
          }
          confirmLabel={remove?.cleanupPending?"Finish cleanup":"Remove cloud copy"}
          variant="destructive"
          onConfirm={async () => {
            if (remove) await removeCloudSpace(remove)
            setRemove(null)
            await refreshUsage()
          }}
        />
        <ConfirmationModal
          open={!!discard}
          onOpenChange={(value) => {
            if (!value) setDiscard(null)
          }}
          title="Use the server version?"
          description="Discard this pending draft and related queued edits to the same records. A local recovery snapshot is saved first. Other entries stay intact."
          confirmLabel="Use server version"
          onConfirm={async () => {
            if (discard) await resolveOperation(discard, "server")
            setDiscard(null)
          }}
        />
        <FocusDialog
          open={deleteAccount}
          onOpenChange={(value) => {
            if (!busy) setDeleteAccount(value)
          }}
          title="Delete cloud account"
        >
          <div className="space-y-4 rounded-xl border border-destructive/30 p-4">
            <p className="text-sm">
              All your owned cloud data, shared splits and savings goals will be removed. Participants lose server
              access. Your local records remain as an offline workspace. Export a backup before
              continuing.
            </p>
            <Button variant="outline" onClick={() => run(backup, "Backup downloaded.")}>
              <Download />
              Export backup
            </Button>
            <label className="block space-y-2 text-sm font-semibold">
              Type DELETE to confirm
              <Input
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                autoComplete="off"
              />
            </label>
            <Button
              variant="destructive"
              disabled={busy || deleteText !== "DELETE"}
              onClick={() =>
                run(async () => {
                  for (const space of spaces ?? [])
                    if (space.enabled && space.role === "owner") await removeCloudSpace(space)
                  await cloudRequest("account.delete")
                  await disconnectCloudSession()
                  await db.transaction(
                    "rw",
                    [
                      db.accountBindings,
                      db.syncSpaces,
                      db.syncOutbox,
                      db.friendConnections,
                      db.splitInvitations
                    ],
                    async () => {
                      await db.accountBindings.delete(user.accountId)
                      await db.syncSpaces
                        .where("accountId")
                        .equals(user.accountId)
                        .modify({ enabled: false, collaborative: false })
                      await db.syncOutbox.where("accountId").equals(user.accountId).delete()
                      await db.friendConnections.where("accountId").equals(user.accountId).delete()
                      await db.splitInvitations.where("accountId").equals(user.accountId).delete()
                    }
                  )
                  useAuthStore
                    .getState()
                    .setUser({ ...user, mode: "guest", remoteUid: undefined, email: undefined })
                  setDeleteAccount(false)
                }, "Cloud account removed. Device records retained.")
              }
            >
              <Trash2 />
              Delete cloud account
            </Button>
          </div>
        </FocusDialog>
      </CardContent>
    </Card>
  )
}
