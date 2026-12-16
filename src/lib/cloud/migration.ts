import { pruneRecoveryCopies } from "./recovery-retention"
import { toWire, localId } from "./wire"
import { db } from "../db"
import {
  cleanRecord,
  dataBytes,
  recordKey,
  type CloudChange,
  type CloudRecord,
  type CloudTable,
  type SyncSpace,
  type CloudHead,
  type MigrationCheckpoint
} from "./protocol"
import { cloudRequest } from "./transport"
import { suppressTransactionSync } from "./middleware"
import { applyRemoteRecords } from "./sync"
import { getCloudActor } from "./context"

export interface MigrationChoice {
  id: string
  kind: SyncSpace["kind"]
  entityId: string
  name: string
  records: CloudChange[]
  bytes: number
  entries: number
}
const change = (table: CloudTable, row: unknown): CloudChange => ({
  table,
  id: (row as CloudRecord).id,
  baseVersion: 0,
  data: cleanRecord(row) as Record<string, unknown>
})
export async function migrationChoices(
  accountId: string,
  personalFrom = ""
): Promise<MigrationChoice[]> {
  const [account, friends, categories, personal, groups, vaults] = await Promise.all([
    db.accounts.get(accountId),
    db.friends.where("ownerAccountId").equals(accountId).toArray(),
    db.categories.toArray(),
    db.personalExpenses
      .where("ownerAccountId")
      .equals(accountId)
      .filter((e) => !personalFrom || e.date >= personalFrom)
      .toArray(),
    db.groups.where("createdByAccountId").equals(accountId).toArray(),
    db.vaults.where("ownerAccountId").equals(accountId).toArray()
  ])
  const choices: MigrationChoice[] = []
  const add = (kind: SyncSpace["kind"], entityId: string, name: string, records: CloudChange[]) =>
    choices.push({
      id: `${kind}-${entityId}`,
      kind,
      entityId,
      name,
      records,
      bytes: records.reduce((n, r) => n + dataBytes(r.data), 0),
      entries: records.filter((r) =>
        ["transactions", "personalExpenses", "vaultEntries"].includes(r.table)
      ).length
    })
  add("personal", accountId, "Personal expenses, contacts and categories", [
    ...(account ? [change("accounts", account)] : []),
    ...categories
      .filter(
        (c) => c.scope === "global" || (c.scope === "personal" && c.ownerAccountId === accountId)
      )
      .map((c) => change("categories", c)),
    ...friends.map((f) => change("friends", f)),
    ...personal.map((e) => change("personalExpenses", e))
  ])
  for (const group of groups) {
    const [members, transactions] = await Promise.all([
      db.groupMembers.where("groupId").equals(group.id).toArray(),
      db.transactions.where("groupId").equals(group.id).toArray()
    ])
    const usedCategories = new Set(transactions.map((t) => t.categoryId))
    const actor = getCloudActor()
    add("group", group.id, group.name, [
      change("groups", group),
      ...members.map((m) =>
        change(
          "groupMembers",
          m.linkedAccountId === accountId && actor ? { ...m, linkedRemoteUid: actor.uid } : m
        )
      ),
      ...categories
        .filter((c) => usedCategories.has(c.id) || (c.scope === "group" && c.groupId === group.id))
        .map((c) => change("categories", c)),
      ...transactions.map((t) => change("transactions", t))
    ])
  }
  for (const vault of vaults) {
    const [members, entries] = await Promise.all([
      db.vaultMembers.where("vaultId").equals(vault.id).toArray(),
      db.vaultEntries.where("vaultId").equals(vault.id).toArray()
    ])
    add("savings", vault.id, vault.name, [
      change("vaults", vault),
      ...members.map((m) => change("vaultMembers", m.isCreator && getCloudActor() ? { ...m, linkedRemoteUid: getCloudActor()!.uid } : m)),
      ...entries.map((e) => change("vaultEntries", e))
    ])
  }
  return choices
}
/** A local recovery snapshot is account-scoped and never contains auth tokens or replayable sync operations. */
export async function createMigrationBackup(accountId: string) {
  const choices = await migrationChoices(accountId)
  const snapshot = {
    schemaVersion: 8,
    accountId,
    spaces: choices.map(({ kind, entityId, name, records }) => ({ kind, entityId, name, records }))
  }
  const id = crypto.randomUUID()
  await db.transaction("rw", db.migrationBackups, async () => {
    await db.migrationBackups.put({id,accountId,createdAt:new Date().toISOString(),payload:snapshot})
    await pruneRecoveryCopies(accountId)
  })
  return id
}
export async function beginMigration(accountId: string, choices: MigrationChoice[]) {
  const binding = await db.accountBindings.get(accountId)
  if (!binding) throw new Error("Set up your verified account first.")
  await createMigrationBackup(accountId)
  for (const choice of choices) {
    const existing = await db.syncSpaces.get(choice.id)
    if (existing?.migrationId)
      throw new Error("Resume the existing migration before starting another upload.")
    const head = await cloudRequest<CloudHead>("spaces.create", {
      id: choice.id,
      ownerAccountId: accountId,
      kind: choice.kind,
      entityId: choice.entityId,
      name: choice.name
    })
    const localSpace: SyncSpace = {
      id: head.id,
      accountId,
      uid: binding.uid,
      ownerUid: head.ownerUid,
      ownerAccountId: head.ownerAccountId,
      kind: head.kind,
      entityId: head.kind === "personal" ? accountId : head.entityId,
      name: head.name,
      enabled: true,
      collaborative: head.collaborative,
      role: "owner",
      revision: existing?.revision ?? 0,
      epoch: head.epoch,
      generation: head.generation,
      status: "pending"
    }
    const changes = choice.records.map((change) => ({
      ...change,
      id: change.data ? toWire(localSpace, change.table, change.data as CloudRecord).id : change.id,
      data: change.data ? toWire(localSpace, change.table, change.data as CloudRecord) : null
    }))
    if (head.ready) {
      await db.transaction("rw", db.syncSpaces, db.syncOutbox, db.syncRecords, async () => {
        await db.syncSpaces.put(localSpace)
        let sequence = Math.max(0, ...(await db.syncOutbox.toArray()).map((op) => op.sequence ?? 0))
        for (let index = 0; index < changes.length; index += 80) {
          const batch = changes.slice(index, index + 80)
          for (const change of batch)
            change.baseVersion =
              (
                await db.syncRecords.get(
                  `${head.id}/${recordKey(change.table, localId(localSpace, change.table, change.id))}`
                )
              )?.version ?? 0
          await db.syncOutbox.put({
            id: crypto.randomUUID(),
            spaceId: head.id,
            epoch: head.epoch,
      generation: head.generation,
            changes: batch,
            sequence: ++sequence,
            accountId,
            uid: binding.uid,
            createdAt: new Date().toISOString(),
            status: "pending"
          })
        }
      })
      await (await import("./sync")).synchronize()
      continue
    }
    const checkpoint: MigrationCheckpoint = {
      id: crypto.randomUUID(),
      accountId,
      uid: binding.uid,
      spaceId: head.id,
      snapshot: changes,
      next: 0,
      complete: false,
      createdAt: new Date().toISOString()
    }
    await db.transaction("rw", db.syncSpaces, db.migrationCheckpoints, () => {
      void db.syncSpaces.put({ ...localSpace, status: "syncing", migrationId: checkpoint.id })
      return db.migrationCheckpoints.put(checkpoint)
    })
    await resumeMigration(checkpoint.id)
  }
}
export async function resumeMigration(id: string) {
  const checkpoint = await db.migrationCheckpoints.get(id)
  if (!checkpoint || checkpoint.complete) return
  const actor = getCloudActor()
  if (!actor || actor.uid !== checkpoint.uid || actor.accountId !== checkpoint.accountId)
    throw new Error("Sign into the account that started this migration.")
  let space = await db.syncSpaces.get(checkpoint.spaceId)
  if (!space) throw new Error("Migration space not found.")
  while (checkpoint.next < checkpoint.snapshot.length) {
    const changes: CloudChange[] = []
    let bytes = 0
    for (const candidate of checkpoint.snapshot.slice(checkpoint.next, checkpoint.next + 80)) {
      const size = dataBytes(candidate)
      if (changes.length && bytes + size > 500_000) break
      changes.push(candidate)
      bytes += size
    }
    const result = await cloudRequest<{
      head: CloudHead
      records: import("./protocol").StoredRecord[]
    }>("sync.push", {
      operation: {
        id: `${checkpoint.id}-${checkpoint.next}`,
        spaceId: space.id,
        epoch: space.epoch,
        generation: space.generation,
        changes,
        bootstrap: true
      }
    })
    if (
      getCloudActor()?.uid !== checkpoint.uid ||
      getCloudActor()?.accountId !== checkpoint.accountId
    )
      throw new Error("Sign back into the migration account to resume.")
    await db.transaction("rw", db.tables, async()=>{
      if(!(await db.migrationCheckpoints.get(id))||!(await db.syncSpaces.get(checkpoint.spaceId))?.enabled)
        throw new Error("This upload was cancelled because its cloud copy was removed.")
      await applyRemoteRecords(space!, result.records, result.head, false)
      checkpoint.next += changes.length
      await db.migrationCheckpoints.put(checkpoint)
    })
  }
  const head = await cloudRequest<CloudHead>("spaces.finish", { spaceId: space.id })
  await db.transaction(
    "rw",
    db.syncSpaces,
    db.syncOutbox,
    db.syncRecords,
    db.migrationCheckpoints,
    async () => {
      suppressTransactionSync()
      if(!(await db.migrationCheckpoints.get(id))||!(await db.syncSpaces.get(checkpoint.spaceId))?.enabled)
        throw new Error("This upload was cancelled because its cloud copy was removed.")
      const pending = await db.syncOutbox.where("spaceId").equals(space!.id).sortBy("createdAt")
      const versions = new Map<string, number>()
      for (const operation of pending) {
        for (const c of operation.changes) {
          const key = recordKey(c.table, c.id)
          const version =
            versions.get(key) ??
            (
              await db.syncRecords.get(
                `${space!.id}/${recordKey(c.table, localId(space!, c.table, c.id))}`
              )
            )?.version ??
            0
          c.baseVersion = version
          versions.set(key, version + 1)
        }
        await db.syncOutbox.put(operation)
      }
      checkpoint.complete = true
      await db.migrationCheckpoints.put(checkpoint)
      space = {
        ...space!,
        migrationId: undefined,
        revision: head.revision,
        status: pending.length ? "pending" : "synced",
        lastSyncedAt: new Date().toISOString()
      }
      await db.syncSpaces.put(space)
    }
  )
}
export async function restoreMigrationBackup(id: string) {
  const selected = await db.migrationBackups.get(id)
  if (selected) await pruneRecoveryCopies(selected.accountId)
  const backup = await db.migrationBackups.get(id)
  if (!backup) throw new Error("Recovery snapshot not found.")
  const payload = backup.payload as { spaces: { records: CloudChange[] }[] }
  await db.transaction("rw", db.tables, async () => {
    suppressTransactionSync("import")
    for (const space of payload.spaces)
      for (const row of space.records) if (row.data) await db.table(row.table).put(row.data)
  })
}

/** Show whole unpublished spaces and only previously unselected rows in an existing personal space. */
export async function availableMigrationChoices(accountId: string, personalFrom = "") {
  const choices = await migrationChoices(accountId, personalFrom),
    spaces = await db.syncSpaces.where("accountId").equals(accountId).toArray(),
    result: MigrationChoice[] = []
  for (const choice of choices) {
    const existing = spaces.find(
      (space) =>
        space.enabled &&
        space.kind === choice.kind &&
        (space.entityId === choice.entityId || choice.kind === "personal")
    )
    if (!existing) {
      result.push(choice)
      continue
    }
    if (existing.migrationId || existing.role !== "owner") continue
    const metadata = await db.syncRecords.where("spaceId").equals(existing.id).toArray(),
      known = new Set(metadata.map((m) => recordKey(m.table, m.recordId)))
    const pending = await db.syncOutbox.where("spaceId").equals(existing.id).toArray()
    for (const op of pending)
      for (const c of op.changes) known.add(recordKey(c.table, localId(existing, c.table, c.id)))
    const records = choice.records.filter((c) => !known.has(recordKey(c.table, c.id)))
    if (records.length)
      result.push({
        ...choice,
        id: existing.id,
        records,
        bytes: records.reduce((n, c) => n + dataBytes(c.data), 0),
        entries: records.filter((c) =>
          ["transactions", "personalExpenses", "vaultEntries"].includes(c.table)
        ).length
      })
  }
  return result
}
