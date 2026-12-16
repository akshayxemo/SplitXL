import { createHmac, randomBytes } from "node:crypto"
import { z } from "zod"
import { CloudError, NOTIFICATION_LIMIT, type CloudHead, type StoredRecord, type CloudNotification } from "../src/lib/cloud/protocol.js"
import type { CloudStore, StoreTransaction } from "./store.js"
import { applyChanges, pairKey, readable, spacePath, entryPath } from "./sync-service.js"
export interface VerifiedActor {
  uid: string
  email: string
  name?: string
}
interface Profile {
  uid: string
  publicId: string
  email: string
  displayName: string
  discoverable: boolean
}
interface Relationship {
  id: string
  users: string[]
  requestedBy: string
  status: "pending" | "accepted"
  updatedAt: string
}
interface Invitation {
  createdAt?: string
  kind?: "group" | "savings"
  id: string
  spaceId: string
  memberId: string
  name: string
  from: string
  toUid: string
  status: "pending" | "accepted" | "declined"
}
const publicProfile = (p: Profile) => ({ publicId: p.publicId, displayName: p.displayName })
const emailKey = (email: string) =>
  createHmac(
    "sha256",
    process.env.CONTACT_INDEX_SECRET ??
      (process.env.FIRESTORE_EMULATOR_HOST ? "emulator-only" : "missing-secret")
  )
    .update(email.trim().toLowerCase())
    .digest("hex")
async function limited(
  tx: StoreTransaction,
  uid: string,
  kind: "lookup" | "request",
  limit: number
) {
  const id = `rates/${uid}:${kind}`,
    now = Math.floor(Date.now() / 3_600_000)
  const previous = await tx.get<{ hour: number; count: number }>(id)
  const count = previous?.hour === now ? previous.count : 0
  if (count >= limit) throw new CloudError("rate", "Too many requests. Try again later.")
  tx.set(id, { hour: now, count: count + 1 })
}
async function notify(tx: StoreTransaction, uid: string, message: string, kind: CloudNotification["kind"] = "update", details: Pick<CloudNotification,"spaceId"|"referenceId"> = {}) {
  const previous = await tx.get<{ events?: CloudNotification[] }>(`notifications/${uid}`)
  const now = new Date().toISOString()
  tx.set(`notifications/${uid}`, {
    updatedAt: now,
    events: [...(previous?.events ?? []), { id: randomBytes(12).toString("hex"), kind, message, createdAt: now, ...details }].slice(-NOTIFICATION_LIMIT)
  })
}
export function socialService(store: CloudStore) {
  return {
    async notifications(uid: string, markRead = false) {
      return store.transaction(async tx => {
        const document = await tx.get<{ events?: CloudNotification[] }>(`notifications/${uid}`)
        const events = (document?.events ?? []).slice(-NOTIFICATION_LIMIT)
        if (markRead || (document?.events?.length ?? 0) > NOTIFICATION_LIMIT) tx.set(`notifications/${uid}`, { updatedAt: new Date().toISOString(), events: events.map(event => ({ ...event, ...(markRead ? {read:true} : {}) })) })
        return markRead ? events.map(event => ({ ...event, read: true })) : events
      })
    },
    async ensure(actor: VerifiedActor, displayName: string) {
      return store.transaction(async (tx) => {
        const old = await tx.get<Profile>(`profiles/${actor.uid}`)
        const name = z.string().trim().min(2).max(100).parse(displayName)
        const profile: Profile = old
          ? { ...old, email: actor.email.toLowerCase() }
          : {
              uid: actor.uid,
              publicId: `SXL-${randomBytes(6).toString("hex").toUpperCase()}`,
              displayName: name,
              email: actor.email.toLowerCase(),
              discoverable: true
            }
        if (old?.email !== profile.email && old?.email)
          tx.delete(`emailIndex/${emailKey(old.email)}`)
        tx.set(`profiles/${actor.uid}`, profile)
        tx.set(`publicIds/${profile.publicId}`, { uid: actor.uid })
        if (profile.discoverable)
          tx.set(`emailIndex/${emailKey(profile.email)}`, { uid: actor.uid })
        return profile
      })
    },
    async profile(uid: string, changes: { displayName?: string; discoverable?: boolean }) {
      return store.transaction(async (tx) => {
        const profile = await tx.get<Profile>(`profiles/${uid}`)
        if (!profile) throw new CloudError("missing", "Complete your account setup first.")
        if (changes.displayName !== undefined)
          profile.displayName = z.string().trim().min(2).max(100).parse(changes.displayName)
        if (changes.discoverable !== undefined)
          profile.discoverable = z.boolean().parse(changes.discoverable)
        tx.set(`profiles/${uid}`, profile)
        if (profile.discoverable) tx.set(`emailIndex/${emailKey(profile.email)}`, { uid })
        else tx.delete(`emailIndex/${emailKey(profile.email)}`)
        return profile
      })
    },
    async lookup(uid: string, input: { email?: string; publicId?: string }) {
      return store.transaction(async (tx) => {
        await limited(tx, uid, "lookup", 100)
        const link = input.email
          ? await tx.get<{ uid: string }>(
              `emailIndex/${emailKey(z.email().parse(input.email.trim()))}`
            )
          : await tx.get<{ uid: string }>(
              `publicIds/${z
                .string()
                .regex(/^SXL-[A-Z0-9]{12}$/)
                .parse(input.publicId)}`
            )
        const profile = link ? await tx.get<Profile>(`profiles/${link.uid}`) : undefined
        return profile && profile.uid !== uid ? publicProfile(profile) : null
      })
    },
    async request(uid: string, publicId: string) {
      return store.transaction(async (tx) => {
        await limited(tx, uid, "request", 30)
        const target = await tx.get<{ uid: string }>(
          `publicIds/${z
            .string()
            .regex(/^SXL-[A-Z0-9]{12}$/)
            .parse(publicId)}`
        )
        if (!target || target.uid === uid)
          throw new CloudError("invalid", "Choose another registered account.")
        const id = pairKey(uid, target.uid),
          old = await tx.get<Relationship>(`relationships/${id}`)
        if (old) return old
        const relationship: Relationship = {
          id,
          users: [uid, target.uid],
          requestedBy: uid,
          status: "pending",
          updatedAt: new Date().toISOString()
        }
        tx.set(`relationships/${id}`, relationship)
        await notify(tx, target.uid, "You have a new friend request.", "friend-request", {referenceId:id})
        return relationship
      })
    },
    async relationship(
      uid: string,
      id: string,
      action: "accept" | "decline" | "cancel" | "unfriend"
    ) {
      return store.transaction(async (tx) => {
        const row = await tx.get<Relationship>(`relationships/${id}`)
        if (!row || !row.users.includes(uid))
          throw new CloudError("forbidden", "Friend request not found.")
        const incoming = row.requestedBy !== uid
        if (action === "accept") {
          if (!incoming || row.status !== "pending")
            throw new CloudError("forbidden", "Only the recipient can accept this request.")
          row.status = "accepted"
          row.updatedAt = new Date().toISOString()
          tx.set(`relationships/${id}`, row)
        } else {
          if (
            (action === "decline" && (!incoming || row.status !== "pending")) ||
            (action === "cancel" && (incoming || row.status !== "pending")) ||
            (action === "unfriend" && row.status !== "accepted")
          )
            throw new CloudError("forbidden", "This request action is not available.")
          tx.delete(`relationships/${id}`)
        }
        for (const peer of row.users)
          if (peer !== uid) {
            const person = await tx.get<Profile>(`profiles/${uid}`)
            await notify(tx, peer, `${person?.displayName ?? "A contact"} ${action === "accept" ? "accepted your friend request" : action === "decline" ? "declined your friend request" : action === "cancel" ? "cancelled a friend request" : "disconnected your friendship"}.`)
          }
        return { ok: true }
      })
    },
    async friends(uid: string) {
      return store.transaction(async (tx) => {
        const relationships = await tx.list<Relationship>("relationships", [
          { field: "users", value: uid, op: "array-contains" }
        ])
        return Promise.all(
          relationships.map(async (row) => {
            const peerUid = row.users.find((u) => u !== uid)!,
              profile = await tx.get<Profile>(`profiles/${peerUid}`)
            return {
              id: row.id,
              updatedAt: row.updatedAt,
              peerUid,
              ...(profile
                ? publicProfile(profile)
                : { publicId: "", displayName: "Former account" }),
              status:
                row.status === "accepted"
                  ? "accepted"
                  : row.requestedBy === uid
                    ? "outgoing"
                    : "incoming"
            }
          })
        )
      })
    },
    async collaborate(uid: string, spaceId: string, enabled: boolean) {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        readable(head, uid)
        if (head.ownerUid !== uid || head.kind === "personal" || !head.ready)
          throw new CloudError("forbidden", "Publish your own split or savings goal before enabling collaboration.")
        if (head.reviewCount)
          throw new CloudError("review", "Review historical allocations before sharing this split.")
        head.collaborative = z.boolean().parse(enabled)
        head.revision++
        head.updatedAt = new Date().toISOString()
        tx.set(spacePath(spaceId), head)
        return head
      })
    },
    async invite(uid: string, spaceId: string, memberId: string, publicId: string) {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        readable(head, uid)
        if (head.ownerUid !== uid || head.kind === "personal" || !head.ready || !head.collaborative)
          throw new CloudError("forbidden", "Enable collaboration on your published split or savings goal first.")
        const target = await tx.get<{ uid: string }>(`publicIds/${publicId}`)
        const relationship = target
          ? await tx.get<Relationship>(`relationships/${pairKey(uid, target.uid)}`)
          : undefined
        if (!target || target.uid === uid || relationship?.status !== "accepted")
          throw new CloudError("forbidden", "Connect as friends before inviting this account.")
        const memberTable = head.kind === "savings" ? "vaultMembers" : "groupMembers"
        const member = (await tx.get<StoredRecord>(entryPath(spaceId, memberTable, memberId)))
          ?.data
        if (!member?.isActive || member.isCreator || member.linkedRemoteUid === head.ownerUid)
          throw new CloudError(
            "invalid",
            "Choose an existing active member to link. Their historical shares will be preserved."
          )
        if (member.linkedRemoteUid && member.linkedRemoteUid !== target.uid)
          throw new CloudError("invalid", "This member is already linked to another account.")
        const stored = await tx.get<StoredRecord>(entryPath(spaceId, memberTable, memberId))
        const id = `${spaceId}:${head.epoch}:${target.uid}`
        const previous = await tx.get<Invitation>(`invitations/${id}`)
        if (previous?.status === "accepted" && head.readers.includes(target.uid)) return previous
        await applyChanges(
          tx,
          head,
          {
            id: `invite-${randomBytes(12).toString("hex")}`,
            spaceId,
            epoch: head.epoch,
            generation: head.generation,
            changes: [
              {
                table: memberTable,
                id: memberId,
                baseVersion: stored!.version,
                data: { ...member, linkedRemoteUid: target.uid }
              }
            ]
          },
          uid
        )
        const inviter = await tx.get<Profile>(`profiles/${uid}`)
        const invitation: Invitation = {
          id,
          spaceId,
          memberId,
          kind: head.kind as "group" | "savings",
          createdAt: new Date().toISOString(),
          name: head.name,
          from: inviter?.displayName ?? "Split owner",
          toUid: target.uid,
          status: "pending"
        }
        tx.set(`invitations/${id}`, invitation)
        await notify(tx, target.uid, `${invitation.from} invited you to ${invitation.kind === "savings" ? "savings goal" : "split"} “${head.name}”. Review it in Notifications.`, "invitation", {referenceId:id,spaceId})
        return invitation
      })
    },
    async invitations(uid: string) {
      return store.transaction((tx) =>
        tx.list<Invitation>("invitations", [{ field: "toUid", value: uid }])
      )
    },
    async respondInvite(uid: string, id: string, accept: boolean) {
      return store.transaction(async (tx) => {
        const invitation = await tx.get<Invitation>(`invitations/${id}`)
        if (!invitation || invitation.toUid !== uid || invitation.status !== "pending")
          throw new CloudError("forbidden", "This invitation is not awaiting your response.")
        const head = await tx.get<CloudHead>(spacePath(invitation.spaceId))
        if (
          !head ||
          head.deleted ||
          !head.members[invitation.memberId]?.isActive ||
          head.memberUids[invitation.memberId] !== uid
        )
          throw new CloudError("forbidden", "This invitation is no longer available.")
        invitation.status = accept ? "accepted" : "declined"
        tx.set(`invitations/${id}`, invitation)
        if (accept) {
          head.readers = [...new Set([...head.readers, uid])]
          head.revision++
          tx.set(spacePath(head.id), head)
        }
        if (!accept) {
          const table = head.kind === "savings" ? "vaultMembers" : "groupMembers"
          const stored = await tx.get<StoredRecord>(entryPath(head.id, table, invitation.memberId))
          if (stored?.data) await applyChanges(tx, head, {
            id: `decline-${randomBytes(12).toString("hex")}`, spaceId: head.id, epoch: head.epoch, generation: head.generation,
            changes: [{ table, id: invitation.memberId, baseVersion: stored.version, data: { ...stored.data, isActive: false, updatedAt: new Date().toISOString() } }]
          }, head.ownerUid, invitation.memberId)
        }
        const person = await tx.get<Profile>(`profiles/${uid}`)
        await notify(tx, head.ownerUid, `${person?.displayName ?? "A member"} ${accept ? "accepted" : "declined"} the invitation to “${head.name}”.${accept ? "" : " Their member slot was removed; historical entries remain."}`, "update", {spaceId:head.id,referenceId:id})
        return { ok: true }
      })
    },
    async deleteProfile(uid: string) {
      return store.transaction(async (tx) => {
        const owned = await tx.list<CloudHead>("spaces", [{ field: "ownerUid", value: uid }])
        if (owned.some((s) => !s.deleted))
          throw new CloudError(
            "cleanup",
            "Remove your owned cloud spaces before deleting the account."
          )
        const profile = await tx.get<Profile>(`profiles/${uid}`)
        const relationships = await tx.list<Relationship>("relationships", [
          { field: "users", value: uid, op: "array-contains" }
        ])
        const memberships = await tx.list<CloudHead>("spaces", [
          { field: "readers", value: uid, op: "array-contains" }
        ])
        const invitations = await tx.list<Invitation>("invitations", [
          { field: "toUid", value: uid }
        ])
        for (const invitation of invitations) tx.delete(`invitations/${invitation.id}`)
        for (const relationship of relationships) {
          tx.delete(`relationships/${relationship.id}`)
          for (const peer of relationship.users)
            if (peer !== uid)
              tx.set(`notifications/${peer}`, { updatedAt: new Date().toISOString() })
        }
        tx.delete(`notifications/${uid}`)
        tx.delete(`rates/${uid}:lookup`)
        tx.delete(`rates/${uid}:request`)
        for (const head of memberships)
          if (head.ownerUid !== uid) {
            head.readers = head.readers.filter((r) => r !== uid)
            head.revision++
            tx.set(spacePath(head.id), head)
          }
        if (profile) {
          tx.delete(`publicIds/${profile.publicId}`)
          tx.delete(`emailIndex/${emailKey(profile.email)}`)
        }
        tx.delete(`profiles/${uid}`)
        tx.delete(`usage/${uid}`)
        return { ok: true }
      })
    }
  }
}
