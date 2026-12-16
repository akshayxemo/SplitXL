import { notificationFeed } from "./notification-feed"
import { useLiveQuery } from "dexie-react-hooks"
import { db } from "../db"
import { useAuthStore } from "@/stores/auth.store"
import type { CloudNotification } from "./protocol"
export function useNotifications() {
  const user = useAuthStore(s => s.user)
  return useLiveQuery(async () => {
    if (user?.mode !== "cloud") return { count: 0, requests: 0, invites: 0, events: [] as CloudNotification[] }
    const [friends, invitations, binding] = await Promise.all([
      db.friendConnections.where("accountId").equals(user.accountId).toArray(),
      db.splitInvitations.where("accountId").equals(user.accountId).toArray(),
      db.accountBindings.get(user.accountId)
    ])
    const requests = friends.filter(f => f.uid === user.remoteUid && f.status === "incoming").length
    const invites = invitations.filter(i => i.uid === user.remoteUid && i.status === "pending").length
    const events = binding?.uid === user.remoteUid ? binding?.notifications ?? [] : []
    return { count: notificationFeed(events,invitations.filter(i=>i.uid===user.remoteUid),friends.filter(f=>f.uid===user.remoteUid)).filter(e=>!e.read).length, requests, invites, events }
  }, [user?.accountId, user?.mode, user?.remoteUid])
}
