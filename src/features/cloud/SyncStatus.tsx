import { FocusDialog } from "@/components/FocusDialog"
import { useSyncExternalStore, useState } from "react"
import { Cloud, CloudOff, CloudCheck, CloudUpload, CircleAlert, WifiOff } from "lucide-react"
import { useLiveQuery } from "dexie-react-hooks"
import { Link } from "react-router-dom"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import type { SyncSpace } from "@/lib/cloud/protocol"
const subscribe = (notify: () => void) => {
  window.addEventListener("online", notify)
  window.addEventListener("offline", notify)
  return () => {
    window.removeEventListener("online", notify)
    window.removeEventListener("offline", notify)
  }
}
const labels = {
  synced: "Synced",
  pending: "Pending",
  syncing: "Syncing",
  attention: "Needs attention",
  full: "Storage full"
}
export function SpaceSyncBadge({ space }: { space?: SyncSpace }) {
  const label = !space?.enabled ? "Device only" : labels[space.status]
  const Icon = !space?.enabled
    ? CloudOff
    : space.status === "synced"
      ? CloudCheck
      : space.status === "attention" || space.status === "full"
        ? CircleAlert
        : CloudUpload
  return (
    <span
      title={space?.error}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${space?.enabled && space.status === "synced" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200" : space?.status === "attention" || space?.status === "full" ? "border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-200" : "border-border text-muted-foreground"}`}
    >
      <Icon className="size-3.5" />
      {label}
    </span>
  )
}
export function AccountSyncStatus() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  )
  const user = useAuthStore((s) => s.user)
  const spaces = useLiveQuery(
    () =>
      user
        ? db.syncSpaces
            .where("accountId")
            .equals(user.accountId)
            .filter((s) => s.enabled && s.uid === user.remoteUid)
            .toArray()
        : [],
    [user?.accountId, user?.remoteUid]
  )
  if (user?.mode !== "cloud")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <CloudOff className="size-3.5" />
        Device only
      </span>
    )
  const attention = spaces?.find((s) => s.status === "attention" || s.status === "full"),
    pending = spaces?.some((s) => s.status === "pending" || s.status === "syncing")
  const Icon = !online ? WifiOff : attention ? CircleAlert : pending ? CloudUpload : Cloud
  return (
    <Link
      to="/settings#account-sync"
      className="inline-flex min-w-0 items-center justify-end gap-1.5 text-xs font-semibold text-muted-foreground"
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{!online
        ? "Offline · saved here"
        : attention
          ? labels[attention.status]
          : pending
            ? "Changes pending"
            : spaces?.some((s) => s.enabled)
              ? "Synced"
              : "Cloud account"}</span>
    </Link>
  )
}

/** Compact card affordance with details available by keyboard and touch. */
export function EntitySyncBadge({ entityId, kind }: { entityId: string; kind: "group" | "savings" }) {
  const user = useAuthStore(s => s.user)
  const space = useLiveQuery(() => user ? db.syncSpaces.where("entityId").equals(entityId).filter(s => s.kind === kind && s.accountId === user.accountId && s.uid === user.remoteUid && s.enabled).first() : undefined, [entityId, kind, user?.accountId, user?.remoteUid])
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="rounded-full text-left focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Sync details: ${!space ? "Device only" : labels[space.status]}`} onClick={() => setOpen(true)}><SpaceSyncBadge space={space} /></button>
    <FocusDialog open={open} onOpenChange={setOpen} title="Cloud status"><div className="space-y-4"><SpaceSyncBadge space={space} /><p className="text-sm text-muted-foreground">{!space ? "This space is stored on this device. Select it in Account & Sync to enable automatic synchronization, or add a connected member to share it by invitation." : space.error ?? "Changes in this selected space synchronize automatically when you are online."}</p>{space?.lastSyncedAt && <p className="text-xs text-muted-foreground">Last synced {new Date(space.lastSyncedAt).toLocaleString()}</p>}<Link to="/settings#account-sync" onClick={() => setOpen(false)} className="inline-flex items-center gap-2 font-semibold text-primary"><Cloud className="size-4" />Account & Sync</Link></div></FocusDialog>
  </>
}
