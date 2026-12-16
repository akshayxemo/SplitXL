import { db } from "../db"
import { getCloudActor } from "./context"
import { cloudRequest } from "./transport"
import type { FriendConnection, RemoteProfile, SplitInvitation } from "./protocol"

function actor() {
  const value = getCloudActor()
  if (!value) throw new Error("Create or sign into an account to connect with registered users.")
  return value
}
export async function refreshConnections() {
  const current = actor()
  const rows = await cloudRequest<Omit<FriendConnection, "accountId" | "uid">[]>("friends.list")
  if (getCloudActor()?.uid !== current.uid || getCloudActor()?.accountId !== current.accountId) return
  const old = await db.friendConnections.where("accountId").equals(current.accountId).toArray()
  await db.transaction("rw", db.friendConnections, async () => {
    await db.friendConnections.where("accountId").equals(current.accountId).delete()
    await db.friendConnections.bulkPut(
      rows.map((row) => ({
        ...row,
        accountId: current.accountId,
        uid: current.uid,
        friendId: old.find((o) => o.id === row.id)?.friendId
      }))
    )
  })
  const friends = await db.friends.where("ownerAccountId").equals(current.accountId).toArray()
  const accepted = rows.filter((row) => row.status === "accepted")
  for (const friend of friends) {
    const connected = accepted.find(
      (row) => row.peerUid === friend.linkedRemoteUid || row.publicId === friend.publicId
    )
    if (connected && friend.linkedRemoteUid !== connected.peerUid)
      await linkContact(connected, friend.id)
    else if (friend.linkedRemoteUid && !connected)
      await db.friends.update(friend.id, {
        linkedRemoteUid: undefined,
        updatedAt: new Date().toISOString()
      })
  }
  // Acceptance must create a selectable contact on both devices, including QR requests.
  for (const connection of accepted) {
    if (getCloudActor()?.uid !== current.uid || getCloudActor()?.accountId !== current.accountId) return
    await linkContact(connection)
  }
  return rows
}
export async function linkContact(
  connection: Pick<FriendConnection, "peerUid" | "publicId" | "displayName">,
  friendId?: string
) {
  const current = actor(),
    now = new Date().toISOString()
  return db.transaction("rw", db.friends, async () => {
    const existing = friendId
      ? await db.friends.get(friendId)
      : await db.friends
          .where("ownerAccountId")
          .equals(current.accountId)
          .filter(
            (f) => f.linkedRemoteUid === connection.peerUid || f.publicId === connection.publicId
          )
          .first()
    if (existing?.linkedRemoteUid && existing.linkedRemoteUid !== connection.peerUid) throw new Error("This contact is already connected to another account.")
    if (existing && existing.ownerAccountId !== current.accountId)
      throw new Error("Choose a contact from your own list.")
    const duplicate = await db.friends
      .where("ownerAccountId")
      .equals(current.accountId)
      .filter((f) => f.linkedRemoteUid === connection.peerUid && f.id !== existing?.id)
      .first()
    if (duplicate) return duplicate
    if (existing?.linkedRemoteUid === connection.peerUid && existing.publicId === connection.publicId) return existing
    const friend = {
      ...existing,
      id: existing?.id ?? crypto.randomUUID(),
      ownerAccountId: current.accountId,
      displayName: existing?.displayName ?? connection.displayName,
      linkedRemoteUid: connection.peerUid,
      publicId: connection.publicId,
      isArchived: false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
    if (getCloudActor()?.uid !== current.uid || getCloudActor()?.accountId !== current.accountId) throw new Error("Account changed. Retry from the active workspace.")
    await db.friends.put(friend)
    return friend
  })
}
export async function findProfile(input: { email?: string; publicId?: string }) {
  actor()
  return cloudRequest<RemoteProfile | null>("people.lookup", input)
}
export async function requestFriend(profile: RemoteProfile, friendId?: string) {
  const current = actor()
  await cloudRequest("friends.request", { publicId: profile.publicId })
  if (friendId) {
    const friend = await db.friends.get(friendId)
    if (friend?.ownerAccountId !== current.accountId) throw new Error("Choose your own contact.")
    await db.friends.update(friendId, {
      publicId: profile.publicId,
      updatedAt: new Date().toISOString()
    })
  }
  await refreshConnections()
}
export async function respondFriend(
  connection: FriendConnection,
  action: "accept" | "decline" | "cancel" | "unfriend",
  friendId?: string
) {
  actor()
  await cloudRequest("friends.respond", { id: connection.id, action })
  if (action === "accept") await linkContact(connection, friendId)
  await refreshConnections()
}
export async function listInvitations() {
  const current = actor()
  const rows = await cloudRequest<SplitInvitation[]>("invitations.list")
  if (getCloudActor()?.uid === current.uid && getCloudActor()?.accountId === current.accountId)
    await db.transaction("rw", db.splitInvitations, async () => {
      await db.splitInvitations.where("accountId").equals(current.accountId).delete()
      await db.splitInvitations.bulkPut(
        rows.map((row) => ({ ...row, accountId: current.accountId, uid: current.uid }))
      )
    })
  return rows
}

export async function refreshNotifications() {
  const current = actor()
  const events = await cloudRequest<import("./protocol").CloudNotification[]>("notifications.list")
  if (getCloudActor()?.uid === current.uid && getCloudActor()?.accountId === current.accountId)
    await db.accountBindings.update(current.accountId, { notifications: events })
}
