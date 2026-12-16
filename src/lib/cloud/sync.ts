import { captureOfflineReleaseEdits } from "./offline-resume"
import { repairBenignQueuedChanges } from "./repair-queue"
import { detachCloudMetadata } from "./cleanup"
import { fromWire, localId, toWire, wireId } from "./wire"
import { db } from "../db"
import { getCloudActor } from "./context"
import { cloudRequest } from "./transport"
import {
  CloudError,
  recordKey,
  type SyncSpace,
  type StoredRecord,
  type CloudHead,
  type PullResult,
  type OutboxOperation,
  type CloudRecord
} from "./protocol"
import { suppressTransactionSync } from "./middleware"

function comparable(data: CloudRecord) {
  const ignored = new Set([
    "createdByUid",
    "updatedByUid",
    "linkedAccountId",
    "linkedRemoteUid",
    "linkedFriendId",
    "email",
    "phone"
  ])
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(data)
        .filter(([key, value]) => !ignored.has(key) && value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
    )
  )
}
function localRow(record: StoredRecord, space: SyncSpace): CloudRecord | null {
  return record.data ? fromWire(space, record.table, record.data) : null
}
export async function applyRemoteRecords(
  space: SyncSpace,
  records: StoredRecord[],
  head: CloudHead,
  reset: boolean,
  ackId?: string
) {
  await db.transaction("rw", db.tables, async () => {
    suppressTransactionSync()
    const currentSpace = await db.syncSpaces.get(space.id)
    if (currentSpace && (!currentSpace.enabled || currentSpace.epoch !== space.epoch || currentSpace.generation !== space.generation)) return
    const pending = await db.syncOutbox.where("spaceId").equals(space.id).toArray()
    const dirty = new Set(
      pending
        .filter((op) => op.id !== ackId)
        .flatMap((op) => op.changes.map((c) => recordKey(c.table, c.id)))
    )
    if (head.kind !== "personal" && !(await db.accounts.get(head.ownerAccountId)))
      await db.accounts.put({
        id: head.ownerAccountId,
        displayName: String(
          Object.values(head.members).find((m) => m.linkedAccountId === head.ownerAccountId || m.linkedRemoteUid === head.ownerUid)
            ?.displayName ?? "Space owner"
        ),
        createdAt: head.updatedAt,
        updatedAt: head.updatedAt
      })
    if (reset) {
      const previous = await db.syncRecords.where("spaceId").equals(space.id).toArray(),
        received = new Set(
          records.map((r) => recordKey(r.table, localId(space, r.table, r.recordId)))
        )
      for (const old of previous)
        if (
          !received.has(recordKey(old.table, old.recordId)) &&
          !dirty.has(recordKey(old.table, wireId(space, old.table, old.recordId)))
        ) {
          await db.table(old.table).delete(old.recordId)
          await db.syncRecords.delete(old.id)
        }
    }
    for (const record of records) {
      const key = recordKey(record.table, record.recordId),
        data = localRow(record, space)
      const metadataId = `${space.id}/${recordKey(record.table, localId(space, record.table, record.recordId))}`
      const previous = await db.syncRecords.get(metadataId)
      const local = (await db
        .table(record.table)
        .get(localId(space, record.table, record.recordId))) as CloudRecord | undefined
      const keepPrivateCategory =
        record.table === "categories" &&
        local?.scope === "personal" &&
        local.ownerAccountId === space.accountId &&
        data?.scope === "group"
      if (
        !ackId &&
        !previous &&
        !dirty.has(key) &&
        local &&
        record.table !== "accounts" &&
        !keepPrivateCategory &&
        (!data || comparable(local) !== comparable(data))
      ) {
        await db.syncOutbox.put({
          id: crypto.randomUUID(),
          spaceId: space.id,
          epoch: head.epoch,
      generation: head.generation,
          accountId: space.accountId,
          uid: space.uid,
          createdAt: new Date().toISOString(),
          status: "attention",
          error: "This device already has a different copy. Review both versions before syncing.",
          changes: [
            {
              table: record.table,
              id: record.recordId,
              baseVersion: record.version,
              data: toWire(space, record.table, local)
            }
          ],
          conflict: {
            table: record.table,
            id: record.recordId,
            version: record.version,
            data: record.data
          }
        })
        dirty.add(key)
      }
      await db.syncRecords.put({
        id: `${space.id}/${recordKey(record.table, localId(space, record.table, record.recordId))}`,
        spaceId: space.id,
        table: record.table,
        recordId: localId(space, record.table, record.recordId),
        version: record.version,
        serverData: data ?? undefined,
        deleted: !data
      })
      if (!dirty.has(key)) {
        if (data) {
          const current =
            record.table === "categories" ? await db.categories.get(data.id) : undefined
          if (!(
            current?.scope === "personal" &&
            current.ownerAccountId === space.accountId &&
            data.scope === "group"
          ))
            await db.table(record.table).put(data)
        } else await db.table(record.table).delete(localId(space, record.table, record.recordId))
      }
    }
    // A fresh browser seeds its own defaults before sign-in. Drop only unused
    // duplicates of downloaded global categories; keep every historical reference.
    const receivedGlobal = records.filter(
      (r) => r.table === "categories" && r.data?.scope === "global"
    )
    if (receivedGlobal.length) {
      const categories = await db.categories.filter((c) => c.scope === "global").toArray()
      const used = new Set([
        ...(await db.personalExpenses.toArray()).map((e) => e.categoryId),
        ...(await db.transactions.toArray()).map((e) => e.categoryId)
      ])
      const downloaded = new Set(receivedGlobal.map((r) => r.recordId))
      for (const category of categories)
        if (
          !downloaded.has(category.id) &&
          !used.has(category.id) &&
          receivedGlobal.some(
            (r) => r.data?.name === category.name && r.data?.emoji === category.emoji
          )
        )
          await db.categories.delete(category.id)
    }
    if (ackId) await db.syncOutbox.delete(ackId)
    const remaining = await db.syncOutbox.where("spaceId").equals(space.id).toArray()
    // Queued versions were assigned with the local write. Never rebase automatically:
    // a lost acknowledgement may be retried after another device has edited that record.
    const status = remaining.some((op) => op.status === "attention")
      ? "attention"
      : remaining.some((op) => op.status === "full")
        ? "full"
        : remaining.length
          ? "pending"
          : "synced"
    await db.syncSpaces.put({
      ...space,
      revision: ackId ? space.revision : head.revision,
      epoch: head.epoch,
      generation: head.generation,
      collaborative: head.collaborative,
      status: ackId && !remaining.length ? "syncing" : status,
      lastSyncedAt: ackId ? space.lastSyncedAt : new Date().toISOString(),
      error: remaining.find((op) => op.error)?.error
    })
  })
}
let running: Promise<void> | null = null
let rerunRequested = false
let serviceRetryAt = 0
let notified: { uid: string; heads: CloudHead[] } | null = null
export function notifiedHeads(uid: string, heads: CloudHead[]) {
  notified = { uid, heads }
}
export function synchronize() {
  if (running) {rerunRequested=true;return running}
  running = (async()=>{
    do {rerunRequested=false;await runSync()} while(rerunRequested)
  })().finally(() => { running = null })
  return running
}
async function runSync() {
  const actor = getCloudActor()
  if (!actor || !navigator.onLine || Date.now() < serviceRetryAt) return
  await captureOfflineReleaseEdits(actor.accountId,actor.uid)
  let resumed=false
  const uploads=await db.migrationCheckpoints.where("accountId").equals(actor.accountId).filter(c=>c.uid===actor.uid&&!c.complete).toArray()
  for(const upload of uploads){
    const space=await db.syncSpaces.get(upload.spaceId)
    if(!space?.enabled)continue
    try {await (await import("./migration")).resumeMigration(upload.id);resumed=true}
    catch(error){await db.syncSpaces.update(upload.spaceId,{status:error instanceof CloudError&&error.code==="full"?"full":"pending",error:error instanceof Error?error.message:"Upload will retry when online."})}
  }
  let heads: CloudHead[]
  try {
    heads =
      !resumed && notified?.uid === actor.uid
        ? notified.heads.filter(
            (head) => !head.deleted && (head.ready || head.ownerUid === actor.uid)
          )
        : await cloudRequest<CloudHead[]>("spaces.list")
  } catch (error) {
    const code = error instanceof CloudError ? error.code : "network",
      message = error instanceof Error ? error.message : "Cloud connection unavailable."
    serviceRetryAt =
      Date.now() + (code === "provider-quota" ? 3_600_000 : code === "auth" ? 300_000 : 30_000)
    await db.syncSpaces
      .where("accountId")
      .equals(actor.accountId)
      .filter((space) => space.uid === actor.uid && space.enabled)
      .modify({ status: code === "auth" ? "attention" : "pending", error: message })
    throw error
  }
  await db.accountBindings.update(actor.accountId, { syncWarning: undefined })
  for (const head of heads) {
    if (getCloudActor()?.uid !== actor.uid || getCloudActor()?.accountId !== actor.accountId) return
    let space = await db.syncSpaces.get(head.id)
    if (space && space.accountId !== actor.accountId) {
      await db.accountBindings.update(actor.accountId, {
        syncWarning:
          "A shared split is already cached by another local account in this browser. Open your account in a separate browser profile to keep each person’s pending work isolated."
      })
      continue
    }
    if (!space) {
      space = {
        id: head.id,
        accountId: actor.accountId,
        uid: actor.uid,
        ownerUid: head.ownerUid,
        ownerAccountId: head.ownerAccountId,
        kind: head.kind,
        entityId:
          head.kind === "personal" && head.ownerUid === actor.uid ? actor.accountId : head.entityId,
        name: head.name,
        enabled: true,
        collaborative: head.collaborative,
        role: head.ownerUid === actor.uid ? "owner" : "participant",
        revision: 0,
        epoch: 0,
        status: "pending"
      }
      await db.syncSpaces.put(space)
    }
    if (!space.enabled || space.migrationId || space.offlineReleasePaused) continue
    try {
      await repairBenignQueuedChanges(space)
      const pending = (
        await db.syncOutbox.where("spaceId").equals(space.id).sortBy("createdAt")
      ).sort(
        (a, b) => (a.sequence ?? 0) - (b.sequence ?? 0) || a.createdAt.localeCompare(b.createdAt)
      )
      if (!pending.length && head.revision === space.revision && head.epoch === space.epoch)
        continue
      const blockedKeys = new Set<string>()
      for (const operation of pending) {
        const keys = operation.changes.map((c) => recordKey(c.table, c.id))
        if (
          operation.status === "attention" ||
          (operation.retryAt ?? 0) > Date.now() ||
          keys.some((key) => blockedKeys.has(key))
        ) {
          keys.forEach((key) => blockedKeys.add(key))
          continue
        }
        if (getCloudActor()?.uid !== actor.uid || getCloudActor()?.accountId !== actor.accountId)
          return
        try {
          await db.syncSpaces.update(space.id, { status: "syncing" })
          const result = await cloudRequest<{ head: CloudHead; records: StoredRecord[] }>(
            "sync.push",
            { operation }
          )
          if (getCloudActor()?.uid !== actor.uid || getCloudActor()?.accountId !== actor.accountId)
            return
          await applyRemoteRecords(space, result.records, result.head, false, operation.id)
          space = (await db.syncSpaces.get(space.id))!
        } catch (error) {
          const code = error instanceof CloudError ? error.code : "network"
          const status =
            code === "full"
              ? "full"
              : [
                    "conflict",
                    "forbidden",
                    "locked",
                    "protected",
                    "review",
                    "invalid",
                    "reset",
                    "deleted"
                  ].includes(code)
                ? "attention"
                : "pending"
          const message = error instanceof Error ? error.message : "Cloud sync is unavailable."
          const attempts = (operation.attempts ?? 0) + 1
          const retryAt =
            Date.now() +
            (code === "full"
              ? 300_000
              : code === "provider-quota"
                ? 3_600_000
                : Math.min(300_000, 5000 * 2 ** Math.min(attempts, 6)))
          await db.syncOutbox.update(operation.id, {
            status,
            error: message,
            attempts,
            retryAt,
            ...(code === "conflict" && error instanceof CloudError
              ? { conflict: error.details as OutboxOperation["conflict"] }
              : {})
          })
          await db.syncSpaces.update(space.id, { status, error: message })
          keys.forEach((key) => blockedKeys.add(key))
          if (code === "provider-quota") {
            serviceRetryAt = retryAt
            return
          }
        }
      }
      let result = await cloudRequest<PullResult>("sync.pull", {
        spaceId: space.id,
        cursor: space.revision,
        epoch: space.epoch,
        generation: space.generation
      })
      const reset = result.reset,
        records = new Map(result.records.map((record) => [record.id, record]))
      while (result.more) {
        result = await cloudRequest<PullResult>("sync.pull", {
          spaceId: space.id,
          cursor: result.cursor,
          after: result.after,
          epoch: result.head.epoch,
          generation: result.head.generation
        })
        for (const record of result.records) records.set(record.id, record)
      }
      if (getCloudActor()?.uid !== actor.uid || getCloudActor()?.accountId !== actor.accountId)
        return
      await applyRemoteRecords(space, [...records.values()], result.head, reset)
    } catch (error) {
      await db.syncSpaces.update(space.id, {
        status: "attention",
        error: error instanceof Error ? error.message : "Could not sync this space."
      })
    }
  }
  const known = await db.syncSpaces
    .where("accountId")
    .equals(actor.accountId)
    .filter((s) => s.uid === actor.uid && s.enabled)
    .toArray()
  const visible = new Set(heads.map((h) => h.id))
  for (const space of known)
    if (!visible.has(space.id))
      await db.syncSpaces.update(space.id, {
        status: "attention",
        collaborative: false,
        error:
          "This space was removed or your access changed. Cached records and pending drafts remain on this device."
      })
}
export async function retryCloudSync(accountId: string) {
  serviceRetryAt = 0
  notified = null
  await db.transaction("rw", db.syncOutbox, async () => {
    await db.syncOutbox
      .where("accountId")
      .equals(accountId)
      .filter((op) => op.status !== "attention")
      .modify({ status: "pending", error: undefined, retryAt: undefined })
  })
  await synchronize()
}
export async function resolveOperation(id: string, choice: "server" | "local") {
  const actor = getCloudActor(),
    operation = await db.syncOutbox.get(id)
  if (
    !actor ||
    !operation ||
    operation.uid !== actor.uid ||
    operation.accountId !== actor.accountId
  )
    throw new Error("Choose a pending change from your own account.")
  if (choice === "local" && !operation.conflict)
    throw new Error(
      "This change needs its permissions or lifecycle issue resolved first. You can keep a backup or discard it."
    )
  if (choice === "server")
    await (await import("./migration")).createMigrationBackup(actor.accountId)
  await db.transaction("rw", db.tables, async () => {
    suppressTransactionSync()
    if (choice === "local") {
      const conflict = operation.conflict!
      const change = operation.changes.find(
        (c) => c.table === conflict.table && c.id === conflict.id
      )
      if (change) change.baseVersion = conflict.version
      await db.syncOutbox.update(id, {
        changes: operation.changes,
        status: "pending",
        error: undefined,
        retryAt: undefined,
        conflict: undefined
      })
    } else {
      const keys = new Set(operation.changes.map((c) => recordKey(c.table, c.id)))
      const dependent = await db.syncOutbox.where("spaceId").equals(operation.spaceId).toArray()
      for (const queued of dependent) {
        const changes = queued.changes.filter((c) => !keys.has(recordKey(c.table, c.id)))
        if (changes.length) await db.syncOutbox.update(queued.id, { changes })
        else await db.syncOutbox.delete(queued.id)
      }
      for (const change of operation.changes) {
        const metadata = await db.syncRecords.get(
          `${operation.spaceId}/${recordKey(change.table, localId((await db.syncSpaces.get(operation.spaceId))!, change.table, change.id))}`
        )
        const space = (await db.syncSpaces.get(operation.spaceId))!
        const data =
          operation.conflict?.table === change.table && operation.conflict.id === change.id
            ? operation.conflict.data
              ? fromWire(space, change.table, operation.conflict.data)
              : null
            : metadata?.serverData
        if (data) await db.table(change.table).put(data)
        else await db.table(change.table).delete(localId(space, change.table, change.id))
      }
    }
  })
  await synchronize()
}
export async function removeCloudSpace(space: SyncSpace) {
  const actor = getCloudActor()
  if (
    !actor ||
    space.uid !== actor.uid ||
    space.accountId !== actor.accountId ||
    space.role !== "owner"
  )
    throw new Error("Only the owner can remove this cloud copy.")
  await cloudRequest("storage.remove", { spaceId: space.id })
  if(getCloudActor()?.uid!==actor.uid||getCloudActor()?.accountId!==actor.accountId)
    throw new Error("Cloud copy removed. Return to its account to finish cleanup.")
  // Detach immediately after the server tombstone; a failed purge must not leave an active upload.
  await detachCloudMetadata(space.id,true)
  try {
    let more=true
    while(more){
      const result=await cloudRequest<{more:boolean}>("storage.purge",{spaceId:space.id})
      more=result.more
    }
    await db.syncSpaces.update(space.id,{cleanupPending:false,error:undefined})
  } catch(error) {
    const message="Cloud copy removed and device records kept. Server cleanup is paused; choose Finish server cleanup to retry."
    await db.syncSpaces.update(space.id,{cleanupPending:true,error:message})
    throw new Error(message,{cause:error})
  }
}
