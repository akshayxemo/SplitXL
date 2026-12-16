import { createHash, randomUUID } from "node:crypto"
import {
  CLOUD_BYTES,
  CloudError,
  dataBytes,
  financialTable,
  operationSchema,
  recordKey,
  type CloudHead,
  type CloudChange,
  type CloudRecord,
  type CloudOperation,
  type StoredRecord,
  type Usage,
  type PullResult,
  type CloudNotification,
  type SpaceKind
} from "../src/lib/cloud/protocol.js"
import type { CloudStore, StoreTransaction } from "./store.js"
import {
  validateRecord,
  assertRecordScope,
  validateSplitRecord,
  transactionDelta
} from "./validation.js"
import { isTripRepayment } from "../src/lib/member-payments.js"
import { validateVaultLedger } from "../src/features/vaults/vault-ledger.js"
import type { Vault, VaultMember, VaultEntry, Transaction } from "../src/lib/domain-types.js"

function validateSavings(vault: Vault, members: VaultMember[], entries: VaultEntry[]) {
  try {
    return validateVaultLedger(vault, members, entries)
  } catch (error) {
    throw new CloudError(
      "invalid",
      error instanceof Error ? error.message : "The savings history is invalid."
    )
  }
}
export const spacePath = (id: string) => `spaces/${id}`
export const entryPath = (spaceId: string, table: string, id: string) =>
  `${spacePath(spaceId)}/records/${recordKey(table, id)}`
const zeroUsage = (): Usage => ({
  bytes: 0,
  entries: 0,
  byteLimit: CLOUD_BYTES,
  entryLimit: null
})
const requireOwner = (head: CloudHead, uid: string) => {
  if (head.ownerUid !== uid) throw new CloudError("forbidden", "Only the split owner can do this.")
}
export function readable(head: CloudHead | undefined, uid: string): asserts head is CloudHead {
  if (!head || head.deleted || !head.readers.includes(uid))
    throw new CloudError("forbidden", "This cloud space is unavailable or your access was removed.")
}
export function pairKey(a: string, b: string) {
  return [a, b].sort().join(":")
}
async function connected(tx: StoreTransaction, uid: string, peer: string) {
  if (uid === peer) return
  const relation = await tx.get<{ status: string }>(`relationships/${pairKey(uid, peer)}`)
  if (relation?.status !== "accepted")
    throw new CloudError("forbidden", "Accept a friend request before linking this account.")
}
const assertSafeBalances = (balances: Record<string, number>) => {
  if (Object.values(balances).some((n) => !Number.isSafeInteger(n)))
    throw new CloudError("invalid", "Balances must remain safe integer-paise amounts.")
}

export async function applyChanges(
  tx: StoreTransaction,
  head: CloudHead,
  op: CloudOperation,
  uid: string,
  invitationDeclineMemberId?: string
) {
  readable(head, uid)
  if (head.generation && op.generation !== head.generation) throw new CloudError("reset","This cloud copy was replaced. Refresh before sending older edits.")
  if (op.epoch !== head.epoch)
    throw new CloudError(
      "reset",
      "This space changed. Refresh its snapshot before resolving pending edits."
    )
  const owner = head.ownerUid === uid
  if (op.bootstrap && (!owner || head.ready))
    throw new CloudError(
      "forbidden",
      "Historical upload is only allowed while an owner initializes a private space."
    )
  if (!owner && (!head.collaborative || !head.ready))
    throw new CloudError("forbidden", "Collaboration is off or this split is not ready.")
  const unique = new Set(op.changes.map((c) => recordKey(c.table, c.id)))
  if (unique.size !== op.changes.length)
    throw new CloudError("invalid", "An operation contains duplicate record changes.")
  const existing = new Map<string, StoredRecord | undefined>()
  for (const change of op.changes)
    existing.set(
      recordKey(change.table, change.id),
      await tx.get<StoredRecord>(entryPath(head.id, change.table, change.id))
    )
  const proposed = new Map<string, CloudRecord | null>()
  for (const change of op.changes) {
    const key = recordKey(change.table, change.id),
      old = existing.get(key)
    if (change.baseVersion !== (old?.version ?? 0))
      throw new CloudError(
        "conflict",
        "This entry was changed on another device. Review both versions.",
        { table: change.table, id: change.id, version: old?.version ?? 0, data: old?.data ?? null }
      )
    if (change.data?.id !== change.id && change.data !== null)
      throw new CloudError("invalid", "The record identifier does not match.")
    const data = change.data ? validateRecord(change.table, change.data as CloudRecord) : null
    if (data) assertRecordScope(head, change.table, data)
    else if (old?.data) assertRecordScope(head, change.table, old.data)
    else if (!owner) throw new CloudError("forbidden", "Entry not found.")
    const dependentCategory =
      change.table === "categories" &&
      data &&
      (!old?.data ||
        ["name", "scope", "groupId", "ownerAccountId", "emoji", "icon", "color"].every(
          (field) => old.data?.[field] === data[field]
        )) &&
      op.changes.some((c) => c.table === "transactions" && c.data?.categoryId === change.id)
    if (
      !owner &&
      !dependentCategory &&
      (!["transactions", "vaultEntries"].includes(change.table) || (old?.data && old.data.createdByUid !== uid))
    )
      throw new CloudError("forbidden", "Participants may only correct entries they created.")
    if (old?.data && data && data.createdAt !== old.data.createdAt)
      throw new CloudError("invalid", "Creation time cannot be changed.")
    proposed.set(key, data)
  }
  const projected = async (table: CloudChange["table"], id: string) =>
    proposed.has(recordKey(table, id))
      ? proposed.get(recordKey(table, id))
      : (await tx.get<StoredRecord>(entryPath(head.id, table, id)))?.data
  const rows = [...op.changes].sort((a, b) => {
    const priority = (c: CloudChange) =>
      c.table === "transactions" ? 2 : c.table === "groups" && !op.bootstrap ? 3 : 0
    return priority(a) - priority(b)
  })
  let bytesDelta = 0,
    entriesDelta = 0
  const changed: StoredRecord[] = []
  for (const change of rows) {
    const key = recordKey(change.table, change.id),
      old = existing.get(key),
      before = old?.data ?? null,
      data = proposed.get(key) ?? null
    const group = head.kind === "group" ? await projected("groups", head.entityId) : undefined
    const currentGroup =
      head.kind === "group"
        ? (await tx.get<StoredRecord>(entryPath(head.id, "groups", head.entityId)))?.data
        : undefined
    if (change.table === "accounts" && data) {
      const profile = await tx.get<Record<string, unknown>>(`profiles/${uid}`)
      if (profile) tx.set(`profiles/${uid}`, { ...profile, displayName: data.displayName })
    }
    if (change.table === "accounts" && !data)
      throw new CloudError("invalid", "Remove an account using its account deletion controls.")
    if (["personalExpenses", "transactions"].includes(change.table) && data?.categoryId) {
      const category = await projected("categories", String(data.categoryId))
      if (!category)
        throw new CloudError("invalid", "The selected category is missing from this space.")
    }
    if (change.table === "friends" && data?.linkedRemoteUid)
      await connected(tx, uid, String(data.linkedRemoteUid))
    if (change.table === "groupMembers" || change.table === "vaultMembers") {
      if (!owner) throw new CloudError("forbidden", "Only the owner manages members.")
      if (!op.bootstrap && currentGroup && currentGroup.status !== "active" && change.id !== invitationDeclineMemberId)
        throw new CloudError("locked", "Members cannot change in a locked split.")
      if (!data && before)
        throw new CloudError("invalid", "Remove a member softly to preserve history.")
      if (data?.linkedRemoteUid && data.linkedRemoteUid !== head.ownerUid && data.linkedRemoteUid !== before?.linkedRemoteUid)
        await connected(tx, uid, String(data.linkedRemoteUid))
      if (before?.linkedRemoteUid && data?.linkedRemoteUid !== before.linkedRemoteUid)
        throw new CloudError(
          "invalid",
          "An existing account link cannot be reassigned to another person."
        )
      if (
        data?.linkedRemoteUid &&
        Object.entries(head.memberUids).some(
          ([member, peer]) => member !== change.id && peer === data.linkedRemoteUid
        )
      )
        throw new CloudError(
          "invalid",
          "This account is already linked to another member in this split."
        )
      if (data) {
        head.members[change.id] = {
          id: data.id,
          ...(head.kind === "group" ? {groupId: data.groupId} : {vaultId: data.vaultId}),
          displayName: data.displayName,
          isActive: data.isActive,
          linkedAccountId: data.linkedAccountId,
          linkedRemoteUid: data.linkedRemoteUid
        }
        head.balances[change.id] ??= 0
        if (data.linkedRemoteUid) head.memberUids[change.id] = String(data.linkedRemoteUid)
        if (before?.isActive && !data.isActive && head.memberUids[change.id])
          head.readers = head.readers.filter(
            (peer) => peer !== head.memberUids[change.id] || peer === head.ownerUid
          )
      }
      if (Object.keys(head.members).length > 200)
        throw new CloudError("invalid", "A synced split supports up to 200 historical members.")
    }
    if (change.table === "vaultEntries" && data) {
      data.createdByUid = before?.createdByUid ?? uid
      data.updatedByUid = uid
    }
    if (change.table === "transactions") {
      const effectiveGroup = op.bootstrap ? group : (currentGroup ?? group)
      if (!effectiveGroup) throw new CloudError("invalid", "Split settings are missing.")
      if (
        before?.type === "settlement_payment" &&
        !isTripRepayment(before as unknown as Transaction)
      )
        throw new CloudError("protected", "Final settlement payments cannot be edited or deleted.")
      if (before?.type === "settlement_payment" && effectiveGroup.status !== "active")
        throw new CloudError("locked", "Trip repayments can only be corrected in active splits.")
      if (!data && !op.bootstrap && effectiveGroup.status !== "active")
        throw new CloudError("locked", "This split is read-only.")
      if (data) {
        if (before && before.type !== data.type)
          throw new CloudError("invalid", "An entry's type cannot change.")
        data.createdByUid = before?.createdByUid ?? uid
        data.updatedByUid = uid
        if (data.type === "settlement_payment" && !op.bootstrap && !before) {
          data.paymentPhase =
            effectiveGroup.status === "settlement_in_progress" ? "settlement" : "trip"
          data.title = data.paymentPhase === "trip" ? "Member repayment" : "Settlement payment"
          if (Date.parse(String(data.transactionDateTime)) > Date.now() + 60_000)
            throw new CloudError("invalid", "Payment time cannot be in the future.")
        }
        // Cap final payments against the current balance before applying this entry.
        validateSplitRecord(data, head, before, Boolean(op.bootstrap), effectiveGroup, owner)
        if (
          !op.bootstrap &&
          data.type === "settlement_payment" &&
          data.paymentPhase === "settlement"
        )
          head.settlementPaymentsRecorded = true
        if (data.type === "refund" && data.refundOfTransactionId) {
          const original = await projected("transactions", String(data.refundOfTransactionId))
          if (!original || original.type !== "expense")
            throw new CloudError("invalid", "The original refunded expense is missing.")
        }
      }
      if (before) {
        for (const [member, amount] of Object.entries(transactionDelta(before, head)))
          head.balances[member] = (head.balances[member] ?? 0) - amount
        if (before.needsSplitReview) head.reviewCount--
      }
      if (data) {
        for (const [member, amount] of Object.entries(transactionDelta(data, head)))
          head.balances[member] = (head.balances[member] ?? 0) + amount
        if (data.needsSplitReview) head.reviewCount++
      }
      if (!data && before?.type === "expense") {
        const refunds = await tx.list<StoredRecord>(
          `${spacePath(head.id)}/records`,
          [
            { field: "table", value: "transactions" },
            { field: "data.refundOfTransactionId", value: change.id }
          ],
          2
        )
        if (
          refunds.some(
            (r) => r.data && proposed.get(recordKey("transactions", r.recordId)) !== null
          )
        )
          throw new CloudError("invalid", "Remove this expense's refunds before deleting it.")
      }
      assertSafeBalances(head.balances)
    }
    if (change.table === "groups" && data && !op.bootstrap) {
      requireOwner(head, uid)
      if (
        before?.status !== "active" &&
        ["name", "description", "budgetPaise", "projectType"].some(
          (k) => JSON.stringify(before?.[k]) !== JSON.stringify(data[k])
        )
      )
        throw new CloudError(
          "locked",
          "Restore or cancel settlement before editing split settings."
        )
      if (before?.status !== data.status) {
        const zero = Object.values(head.balances).every((amount) => amount === 0)
        if (
          before?.status === "active" &&
          ["settlement_in_progress", "settled"].includes(String(data.status))
        ) {
          if (head.reviewCount)
            throw new CloudError("review", "Review saved allocations before settlement.")
          head.settlementPaymentsRecorded = false
          if (data.status !== (zero ? "settled" : "settlement_in_progress"))
            throw new CloudError(
              "conflict",
              "Balances changed. Refresh before starting settlement."
            )
        } else if (before?.status === "settlement_in_progress" && data.status === "settled") {
          if (!zero) throw new CloudError("conflict", "Remaining balances must be settled first.")
        } else if (before?.status === "settlement_in_progress" && data.status === "active") {
          if (head.settlementPaymentsRecorded)
            throw new CloudError("protected", "Final payments have already been recorded.")
        } else if (
          before?.status === "settled" &&
          data.status === "settlement_in_progress" &&
          head.reviewCount === 0 &&
          !zero &&
          op.changes.some((c) => existing.get(recordKey(c.table, c.id))?.data?.needsSplitReview)
        ) {
          head.settlementPaymentsRecorded = false
        } else if (
          !(before?.status === "archived" && data.status === "active") &&
          !(data.status === "archived" && before?.status !== "settlement_in_progress")
        )
          throw new CloudError("locked", "This lifecycle change is not allowed.")
      }
    }
    if ((change.table === "groups" || change.table === "vaults") && !data)
      throw new CloudError("cleanup", "Use cloud cleanup to remove an entire space.")
    bytesDelta += (data ? dataBytes(data) : 0) - (before ? dataBytes(before) : 0)
    if (financialTable(change.table)) entriesDelta += (data ? 1 : 0) - (before ? 1 : 0)
    const record: StoredRecord = {
      id: key,
      table: change.table,
      recordId: change.id,
      version: (old?.version ?? 0) + 1,
      revision: head.revision + 1,
      data,
      changedAt: Date.now()
    }
    tx.set(entryPath(head.id, change.table, change.id), record)
    changed.push(record)
  }
  if (head.kind === "savings") {
    const records = await tx.list<StoredRecord>(`${spacePath(head.id)}/records`)
    const vault = records.find((r) => r.table === "vaults")?.data
    const oldVault = existing.get(recordKey("vaults", head.entityId))?.data ?? vault
    for (const change of op.changes)
      if (change.table === "vaultEntries" && change.data && !op.bootstrap) {
        const previous = existing.get(recordKey(change.table, change.id))?.data
        const member = await projected("vaultMembers", String(change.data.memberId))
        if (
          !member ||
          (!member.isActive && (!previous || previous.memberId !== change.data.memberId))
        )
          throw new CloudError("invalid", "Choose an active savings member for a new entry.")
      }
    if (op.changes.some((c) => c.table === "vaultMembers" && c.data === null))
      throw new CloudError("invalid", "Remove savings members softly to preserve history.")
    if (!op.bootstrap && oldVault?.isArchived && op.changes.some((c) => c.table !== "vaults" && c.id !== invitationDeclineMemberId))
      throw new CloudError("locked", "Restore this savings goal before editing its ledger.")
    if (vault && (!op.bootstrap || head.ready))
      validateSavings(
        vault as unknown as Vault,
        records
          .filter((r) => r.table === "vaultMembers" && r.data)
          .map((r) => r.data) as unknown as VaultMember[],
        records
          .filter((r) => r.table === "vaultEntries" && r.data)
          .map((r) => r.data) as unknown as VaultEntry[]
      )
  }
  const usage = (await tx.get<Usage>(`usage/${head.ownerUid}`)) ?? zeroUsage()
  const nextUsage = {
    ...usage,
    bytes: Math.max(0, usage.bytes + bytesDelta),
    entries: Math.max(0, usage.entries + entriesDelta),
    byteLimit: CLOUD_BYTES,
    entryLimit: null
  }
  if (
    nextUsage.bytes > CLOUD_BYTES && bytesDelta > 0
  )
    throw new CloudError(
      "full",
      "The owner's cloud allowance is full. This change stays on this device until space is freed."
    )
  head.bytes += bytesDelta
  head.entries += entriesDelta
  head.revision++
  head.updatedAt = new Date().toISOString()
  tx.set(`usage/${head.ownerUid}`, nextUsage)
  tx.set(spacePath(head.id), head)
  return { head, records: changed, usage: nextUsage }
}
export function syncService(store: CloudStore) {
  return {
    async create(
      uid: string,
      input: { id: string; ownerAccountId: string; kind: SpaceKind; entityId: string; name: string }
    ) {
      return store.transaction(async (tx) => {
        if (input.kind === "personal") {
          const own = await tx.list<CloudHead>("spaces", [{ field: "ownerUid", value: uid }])
          const personal = own.find((head) => head.kind === "personal" && !head.deleted)
          if (personal) return personal
        }
        const previous = await tx.get<CloudHead>(spacePath(input.id))
        if (previous) {
          requireOwner(previous, uid)
          if (!previous.deleted) return previous
          throw new CloudError("cleanup","Finish deleting the old cloud copy before enabling sync again.")
        }
        if (
          !/^[A-Za-z0-9_:.-]{1,150}$/.test(input.id) ||
          !input.ownerAccountId ||
          !input.entityId ||
          !["personal", "group", "savings"].includes(input.kind) ||
          !input.name.trim()
        )
          throw new CloudError("invalid", "Invalid sync space.")
        const head: CloudHead = {
          ...input,
          ownerUid: uid,
          generation: randomUUID(),
          revision: 0,
          epoch: 1,
          minRevision: 0,
          ready: false,
          collaborative: false,
          readers: [uid],
          memberUids: {},
          members: {},
          balances: {},
          reviewCount: 0,
          bytes: 0,
          entries: 0,
          updatedAt: new Date().toISOString()
        }
        tx.set(spacePath(head.id), head)
        return head
      })
    },
    async push(uid: string, input: unknown) {
      const op = operationSchema.parse(input)
      if (dataBytes(op) > 700_000) throw new CloudError("invalid", "Sync batch is too large.")
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(op.spaceId))
        readable(head, uid)
        if (head.generation && op.generation !== head.generation) throw new CloudError("reset","This operation belongs to an earlier cloud copy.")
        const fingerprint = createHash("sha256").update(JSON.stringify(op)).digest("hex")
        const receipt = await tx.get<{
          uid: string
          fingerprint: string
          keys: { table: CloudChange["table"]; id: string }[]
        }>(`${spacePath(head.id)}/receipts/${op.id}`)
        if (receipt) {
          if (receipt.fingerprint !== fingerprint)
            throw new CloudError(
              "conflict",
              "An already accepted operation cannot be reused for different changes."
            )
          if (receipt.uid !== uid)
            throw new CloudError("forbidden", "Operation identity does not match.")
          return {
            head,
            records: (
              await Promise.all(
                receipt.keys.map((key) =>
                  tx.get<StoredRecord>(entryPath(head.id, key.table, key.id))
                )
              )
            ).filter((r): r is StoredRecord => Boolean(r)),
            usage: (await tx.get<Usage>(`usage/${head.ownerUid}`)) ?? zeroUsage()
          }
        }
        const result = await applyChanges(tx, head, op, uid)
        tx.set(`${spacePath(head.id)}/receipts/${op.id}`, {
          uid,
          fingerprint,
          operationId: op.id,
          keys: op.changes.map((c) => ({ table: c.table, id: c.id })),
          at: Date.now()
        })
        return result
      })
    },
    async finish(uid: string, spaceId: string) {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        readable(head, uid)
        requireOwner(head, uid)
        const records = await tx.list<StoredRecord>(`${spacePath(spaceId)}/records`)
        if (head.kind === "group") {
          const group = records.find((r) => r.table === "groups")?.data
          if (group?.status === "settlement_in_progress")
            head.settlementPaymentsRecorded = records.some(
              (r) =>
                r.data?.type === "settlement_payment" &&
                r.data?.paymentPhase !== "trip" &&
                String(r.data?.createdAt) >= String(group.settlementStartedAt ?? "")
            )
          if (
            !records.some((r) => r.table === "groups" && r.data) ||
            !Object.values(head.members).some(
              (m) => m.linkedAccountId === head.ownerAccountId && m.isActive
            )
          )
            throw new CloudError("invalid", "A complete split and its creator are required.")
        } else if (head.kind === "savings") {
          const vault = records.find((r) => r.table === "vaults")?.data
          if (!vault) throw new CloudError("invalid", "Savings goal is missing.")
          validateSavings(
            vault as unknown as Vault,
            records
              .filter((r) => r.table === "vaultMembers" && r.data)
              .map((r) => r.data) as unknown as VaultMember[],
            records
              .filter((r) => r.table === "vaultEntries" && r.data)
              .map((r) => r.data) as unknown as VaultEntry[]
          )
        }
        head.ready = true
        tx.set(spacePath(spaceId), head)
        return head
      })
    },
    async list(uid: string) {
      return store.transaction(async (tx) =>
        (
          await tx.list<CloudHead>("spaces", [
            { field: "readers", value: uid, op: "array-contains" }
          ])
        ).filter((h) => !h.deleted && (h.ready || h.ownerUid === uid))
      )
    },
    async pull(
      uid: string,
      spaceId: string,
      cursor: number,
      epoch: number,
      after?: string,
      generation?: string
    ): Promise<PullResult> {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        readable(head, uid)
        const reset = epoch !== head.epoch || cursor < head.minRevision || (generation !== undefined && generation !== head.generation)
        if (reset) after = undefined
        const records = await tx.list<StoredRecord>(
          `${spacePath(spaceId)}/records`,
          [{ field: "revision", value: reset ? 0 : cursor, op: after ? ">=" : ">" }],
          101,
          { orderBy: ["revision", "id"], ...(after ? { after: [cursor, after] } : {}) }
        )
        const more = records.length > 100
        if (more) records.pop()
        records.sort((a, b) => a.revision - b.revision || a.id.localeCompare(b.id))
        const visibleRecords =
          head.ownerUid === uid
            ? records
            : records.map((record) => {
                if (!record.data) return record
                const data = { ...record.data }
                if (record.table === "groupMembers") {
                  delete data.email
                  delete data.phone
                  delete data.linkedFriendId
                }
                if (record.table === "categories" && data.scope === "personal") {
                  data.scope = "group"
                  data.groupId = head.entityId
                  delete data.ownerAccountId
                }
                return { ...record, data }
              })
        const last = records.at(-1)
        return {
          head,
          records: visibleRecords,
          cursor: more && last ? last.revision : head.revision,
          after: more ? last?.id : undefined,
          more,
          reset
        }
      })
    },
    async purge(uid: string, spaceId: string) {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        if (!head) return {more:false}
        if (head.ownerUid !== uid || !head.deleted)
          throw new CloudError("forbidden", "Only the owner may purge a removed cloud copy.")
        const records = await tx.list<StoredRecord>(`${spacePath(spaceId)}/records`, [], 150)
        const receipts = await tx.list<{ id?: string; operationId?: string }>(
          `${spacePath(spaceId)}/receipts`,
          [],
          150
        )
        for (const record of records) tx.delete(entryPath(spaceId, record.table, record.recordId))
        // Receipt IDs are stored explicitly so cleanup needs no privileged client access.
        for (const receipt of receipts)
          if (receipt.operationId)
            tx.delete(`${spacePath(spaceId)}/receipts/${receipt.operationId}`)
        const invitations = await tx.list<{ id: string; toUid: string }>(
          "invitations",
          [{ field: "spaceId", value: spaceId }],
          150
        )
        for (const invitation of invitations) tx.delete(`invitations/${invitation.id}`)
        const recipients=new Set([head.ownerUid,...head.readers,...Object.values(head.memberUids),...invitations.map(i=>i.toUid)])
        for(const recipient of recipients){
          const inbox=await tx.get<{events?:CloudNotification[]}>(`notifications/${recipient}`)
          if(inbox?.events){
            const events=inbox.events.filter(event=>event.spaceId!==spaceId && !(event.message.includes(`“${head.name}”`) && (event.kind==="invitation" || event.message.includes("invitation to"))))
            if(events.length!==inbox.events.length)tx.set(`notifications/${recipient}`,{updatedAt:new Date().toISOString(),events})
          }
        }
        const more=records.length===150||receipts.length===150||invitations.length===150
        if(!more)tx.delete(spacePath(spaceId))
        return {more}
      })
    },
    async usage(uid: string) {
      return store.transaction(async (tx) => (await tx.get<Usage>(`usage/${uid}`)) ?? zeroUsage())
    },
    async cleanup(uid: string, spaceId: string) {
      return store.transaction(async (tx) => {
        const head = await tx.get<CloudHead>(spacePath(spaceId))
        if (!head || head.deleted) return { removed: true }
        requireOwner(head, uid)
        const group = (await tx.get<StoredRecord>(entryPath(spaceId, "groups", head.entityId)))
          ?.data
        if (group?.status === "settlement_in_progress")
          throw new CloudError("locked", "Finish or cancel settlement before cloud cleanup.")
        const usage = (await tx.get<Usage>(`usage/${uid}`)) ?? zeroUsage()
        tx.set(`usage/${uid}`, {
          ...usage,
          bytes: Math.max(0, usage.bytes - head.bytes),
          entries: Math.max(0, usage.entries - head.entries)
        })
        tx.set(spacePath(spaceId), {
          ...head,
          deleted: true,
          collaborative: false,
          readers: [uid],
          bytes: 0,
          entries: 0,
          epoch: head.epoch + 1,
          revision: head.revision + 1
        })
        return { removed: true }
      })
    }
  }
}
