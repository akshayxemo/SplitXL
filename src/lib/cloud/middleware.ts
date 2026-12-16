import { toWire, wireId } from "./wire"
import Dexie, { type DBCoreTransaction, type DBCoreMutateRequest } from "dexie"
import {
  CLOUD_TABLES,
  cleanRecord,
  recordKey,
  type CloudTable,
  type CloudRecord,
  type SyncSpace,
  type OutboxOperation,
  type SyncRecord
} from "./protocol"
import { getCloudActor } from "./context"

type SyncTransaction = DBCoreTransaction & {
  splitxlOrigin?: "remote" | "import"
  splitxlId?: string
}
const syncTables = ["syncSpaces", "syncRecords", "syncOutbox", "categories"]
/** Set on the actual IDB transaction, never a global flag shared by concurrent work. */
export function suppressTransactionSync(origin: "remote" | "import" = "remote") {
  const transaction = Dexie.currentTransaction
  if (!transaction) throw new Error("Sync suppression requires a database transaction.")
  ;(transaction.idbtrans as SyncTransaction).splitxlOrigin = origin
}
export function installSyncMiddleware(db: Dexie) {
  db.use({
    stack: "dbcore",
    name: "splitxl-durable-outbox",
    level: 10,
    create(down) {
      return {
        ...down,
        transaction(stores, mode, options) {
          const available = down.schema.tables.map((t) => t.name)
          return down.transaction(
            mode === "readwrite" && syncTables.every((name) => available.includes(name))
              ? [...new Set([...stores, ...syncTables])]
              : stores,
            mode,
            options
          )
        },
        table(name) {
          const table = down.table(name)
          if (!(CLOUD_TABLES as readonly string[]).includes(name)) return table
          return {
            ...table,
            async mutate(request: DBCoreMutateRequest) {
              const trans = request.trans as SyncTransaction
              const actor = getCloudActor()
              if (
                !actor ||
                trans.splitxlOrigin ||
                !down.schema.tables.some((t) => t.name === "syncOutbox")
              )
                return table.mutate(request)
              const spaces = (
                await down.table("syncSpaces").query({
                  trans,
                  values: true,
                  query: {
                    index: down.table("syncSpaces").schema.primaryKey,
                    range: { type: 3, lower: undefined, upper: undefined }
                  }
                })
              ).result as SyncSpace[]
              const enabled = spaces.filter(
                (s) => s.accountId === actor.accountId && s.uid === actor.uid && s.enabled
              )
              if (!enabled.length) return table.mutate(request)
              let before: (CloudRecord | undefined)[],
                values: (CloudRecord | null)[],
                keys: string[]
              if (request.type === "deleteRange") {
                before = (
                  await table.query({
                    trans,
                    values: true,
                    query: { index: table.schema.primaryKey, range: request.range }
                  })
                ).result
                keys = before.map((r) => r!.id)
                values = keys.map(() => null)
              } else {
                keys =
                  request.type === "delete"
                    ? request.keys
                    : request.values.map((r: CloudRecord, i) => r.id ?? request.keys?.[i])
                before = await table.getMany({ trans, keys })
                values =
                  request.type === "delete"
                    ? keys.map(() => null)
                    : request.values.map((r) => r as CloudRecord)
              }
              const pending: {
                space: SyncSpace
                index: number
                old?: CloudRecord
                data: CloudRecord | null
              }[] = []
              for (let i = 0; i < keys.length; i++) {
                const row = values[i] ?? before[i]
                if (!row) continue
                let space = enabled.find((s) =>
                  s.kind === "group"
                    ? name === "groups"
                      ? row.id === s.entityId
                      : row.groupId === s.entityId
                    : s.kind === "savings"
                      ? name === "vaults"
                        ? row.id === s.entityId
                        : row.vaultId === s.entityId
                      : ["accounts", "friends", "categories", "personalExpenses"].includes(name) &&
                        (name === "accounts"
                          ? row.id === actor.accountId
                          : row.ownerAccountId === actor.accountId && !row.groupId)
                )
                if (!space && name === "categories")
                  space = enabled.find((s) => s.kind === "group" && row.groupId === s.entityId)
                if (!space) continue
                const old = before[i]
                // Recency is derived from the ledger. Do not make independent entries conflict
                // merely because their helpers touched the root's updatedAt timestamp.
                if (old && values[i] && ["groups","vaults"].includes(name)) {
                  const fields=new Set([...Object.keys(old),...Object.keys(values[i]!)])
                  if ([...fields].every(key=>key==="updatedAt"||JSON.stringify(old[key])===JSON.stringify(values[i]![key]))) continue
                }
                if (space.role !== "owner") {
                  if (
                    !space.collaborative ||
                    !["transactions", "vaultEntries"].includes(name) ||
                    (old && old.createdByUid !== actor.uid)
                  )
                    throw new Error(
                      "Only the owner can make this change. Participants may correct their own entries while collaboration is on."
                    )
                }
                if (values[i] && ["transactions", "vaultEntries"].includes(name)) {
                  values[i]!.createdByUid = old?.createdByUid ?? actor.uid
                  values[i]!.updatedByUid = actor.uid
                }
                pending.push({
                  space,
                  index: i,
                  old,
                  data: values[i] ? cleanRecord(values[i]) : null
                })
              }
              const response = await table.mutate(request)
              const outbox = down.table("syncOutbox"),
                metadata = down.table("syncRecords"),
                spaceTable = down.table("syncSpaces")
              trans.splitxlId ??= crypto.randomUUID()
              for (const item of pending) {
                if (response.failures[item.index]) continue
                const { space, index, data } = item,
                  key = recordKey(name, keys[index])
                const metaKey = `${space.id}/${key}`
                const saved = (await metadata.get({ trans, key: metaKey })) as
                  SyncRecord | undefined
                const id = `${trans.splitxlId}:${space.id}`
                const queued = (
                  await outbox.query({
                    trans,
                    values: true,
                    query: {
                      index: outbox.schema.primaryKey,
                      range: { type: 3, lower: undefined, upper: undefined }
                    }
                  })
                ).result as OutboxOperation[]
                const ahead = queued
                  .filter((op) => op.id !== id && op.spaceId === space.id && op.uid === actor.uid)
                  .flatMap((op) => op.changes)
                  .filter(
                    (c) =>
                      c.table === name && c.id === wireId(space, name as CloudTable, keys[index])
                  ).length
                const existing = (await outbox.get({ trans, key: id })) as
                  OutboxOperation | undefined
                const remoteId = wireId(space, name as CloudTable, keys[index])
                const change = {
                  table: name as CloudTable,
                  id: remoteId,
                  baseVersion: (saved?.version ?? 0) + ahead,
                  data: data ? toWire(space, name as CloudTable, data) : null
                }
                const operation: OutboxOperation = existing
                  ? {
                      ...existing,
                      changes: [
                        ...existing.changes.filter(
                          (c) => recordKey(c.table, c.id) !== recordKey(name, remoteId)
                        ),
                        change
                      ]
                    }
                  : {
                      id,
                      spaceId: space.id,
                      epoch: space.epoch,
                      generation: space.generation,
                      changes: [change],
                      sequence: Math.max(0, ...queued.map((op) => op.sequence ?? 0)) + 1,
                      accountId: actor.accountId,
                      uid: actor.uid,
                      createdAt: new Date().toISOString(),
                      status: "pending"
                    }
                if (data?.categoryId && (name === "transactions" || name === "personalExpenses")) {
                  const categoryId = String(data.categoryId),
                    category = (await down.table("categories").get({ trans, key: categoryId })) as
                      CloudRecord | undefined
                  const categoryMeta = (await metadata.get({
                    trans,
                    key: `${space.id}/${recordKey("categories", categoryId)}`
                  })) as SyncRecord | undefined
                  const alreadyQueued =
                    queued.some(
                      (op) =>
                        op.spaceId === space.id &&
                        op.changes.some((c) => c.table === "categories" && c.id === categoryId)
                    ) ||
                    operation.changes.some((c) => c.table === "categories" && c.id === categoryId)
                  if (
                    category &&
                    !alreadyQueued &&
                    (!categoryMeta ||
                      (space.role === "owner" &&
                        ["name", "emoji", "icon", "color", "isArchived"].some(
                          (field) => categoryMeta.serverData?.[field] !== category[field]
                        )))
                  ) {
                    const dep = { ...category }
                    if (
                      space.kind === "group" &&
                      space.role === "participant" &&
                      dep.scope === "personal"
                    ) {
                      dep.scope = "group"
                      dep.groupId = space.entityId
                      delete dep.ownerAccountId
                    }
                    operation.changes.unshift({
                      table: "categories",
                      id: categoryId,
                      baseVersion: categoryMeta?.version ?? 0,
                      data: toWire(space, "categories", dep)
                    })
                  }
                }
                await outbox.mutate({ type: "put", trans, values: [operation] })
                await spaceTable.mutate({
                  type: "put",
                  trans,
                  values: [{ ...space, status: "pending", error: undefined }]
                })
              }
              return response
            }
          }
        }
      }
    }
  })
}
