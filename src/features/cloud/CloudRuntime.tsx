import { pruneRecoveryCopies } from "@/lib/cloud/recovery-retention"
import { useEffect } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { useAuthStore } from "@/stores/auth.store"
import { db } from "@/lib/db"
import { synchronize, notifiedHeads } from "@/lib/cloud/sync"
import { firebaseConfigured } from "@/lib/cloud/firebase"
import { refreshConnections, listInvitations, refreshNotifications } from "@/lib/cloud/social"

export function CloudRuntime() {
  const user = useAuthStore((s) => s.user)
  useEffect(() => {
    if (!user?.accountId) return
    const clean = () => { void pruneRecoveryCopies(user.accountId).catch(() => {}) }
    clean()
    const timer = setInterval(clean, 60 * 60 * 1000)
    return () => clearInterval(timer)
  }, [user?.accountId])
  const pending = useLiveQuery(
    () =>
      user?.mode === "cloud" ? db.syncOutbox.where("accountId").equals(user.accountId).count() : 0,
    [user?.accountId, user?.mode]
  )
  useEffect(() => {
    if (user?.mode !== "cloud" || !user.remoteUid || !firebaseConfigured) return
    let closed = false,
      timer: ReturnType<typeof setTimeout> | undefined
    let stopHeads: (() => void) | undefined, stopInbox: (() => void) | undefined
    const run = () => {
      if (closed || !navigator.onLine) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        void synchronize().catch(() => {
          /* Detailed statuses remain visible in Account & Sync. */
        })
      }, 250)
    }
    const online = () => {
      run()
      void refreshConnections().catch(() => {})
    }
    window.addEventListener("online", online)
    window.addEventListener("focus", run)
    const interval = setInterval(() => {
      if (document.visibilityState === "visible")
        void db.syncOutbox
          .where("accountId")
          .equals(user.accountId)
          .count()
          .then((count) => {
            if (count) run()
          })
    }, 60_000)
    void (async () => {
      const [{ cloudDatabase, restoredCloudUser }, { collection, query, where, onSnapshot, doc }] =
        await Promise.all([import("@/lib/cloud/firebase"), import("firebase/firestore")])
      const remote = await restoredCloudUser()
      if (closed) return
      if (remote?.uid !== user.remoteUid) {
        await db.syncSpaces
          .where("accountId")
          .equals(user.accountId)
          .filter((space) => space.enabled)
          .modify({
            status: "attention",
            error: "Reconnect your cloud account to sync. Cached records remain available offline."
          })
        return
      }
      stopHeads = onSnapshot(
        query(
          collection(cloudDatabase(), "spaces"),
          where("readers", "array-contains", user.remoteUid)
        ),
        (snapshot) => {
          notifiedHeads(
            user.remoteUid!,
            snapshot.docs.map((doc) => doc.data() as import("@/lib/cloud/protocol").CloudHead)
          )
          void Promise.all(
            snapshot.docs.map(async (doc) => {
              const local = await db.syncSpaces.get(doc.id)
              return !local || local.revision !== doc.data().revision
            })
          ).then((changed) => {
            if (
              changed.some(Boolean) ||
              snapshot.docChanges().some((change) => change.type === "removed")
            )
              run()
          })
        },
        () => {}
      )
      stopInbox = onSnapshot(
        doc(cloudDatabase(), "notifications", user.remoteUid!),
        () => {
          void Promise.all([refreshConnections(), listInvitations(), refreshNotifications()]).catch(() => {})
        },
        () => {}
      )
      run()
      void Promise.all([refreshConnections(), listInvitations(), refreshNotifications()]).catch(() => {})
    })().catch(() => {})
    return () => {
      closed = true
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener("online", online)
      window.removeEventListener("focus", run)
      stopHeads?.()
      stopInbox?.()
    }
  }, [user?.accountId, user?.mode, user?.remoteUid])
  useEffect(() => {
    if (user?.mode === "cloud" && pending && navigator.onLine) void synchronize().catch(() => {})
  }, [pending, user?.mode])
  return null
}
