import Dexie from "dexie"
import { beforeEach, expect, it, vi } from "vitest"
import { AppDatabase, db } from "../db"
import { setCloudActor } from "./context"
import {
  migrationChoices,
  createMigrationBackup,
  beginMigration,
  resumeMigration
} from "./migration"
import { exportAccountData, exportAllData, importPrivateWorkspace } from "../export-import"
import { createDatabaseSnapshot, restoreDatabaseSnapshot } from "../db-integrity"
import { LOCAL_CLOUD_TABLES } from "./protocol"
const now = "2026-12-01T00:00:00.000Z"
beforeEach(async () => {
  setCloudActor(null)
  await db.delete()
  await db.open()
})
it("adds version-eight sync stores to a version-seven database without changing existing shares", async () => {
  const name = `v7-${crypto.randomUUID()}`,
    legacy = new Dexie(name)
  const stores = Object.fromEntries(
    db.tables
      .filter((t) => !(LOCAL_CLOUD_TABLES as readonly string[]).includes(t.name))
      .map((t) => [
        t.name,
        [t.schema.primKey.src, ...t.schema.indexes.map((index) => index.src)].join(",")
      ])
  )
  legacy.version(7).stores(stores)
  await legacy.open()
  const expense = {
    id: "e",
    groupId: "g",
    type: "expense",
    title: "Gift",
    amountPaise: 40400,
    paidByMemberId: "m",
    allocatedShares: { m: 13466, a: 13467, b: 13467 },
    transactionDateTime: now,
    createdAt: now,
    updatedAt: now
  }
  await legacy.table("transactions").put(expense)
  legacy.close()
  const upgraded = new AppDatabase(name)
  await upgraded.open()
  expect(upgraded.verno).toBe(8)
  expect(await upgraded.transactions.get("e")).toEqual(expense)
  expect(await upgraded.syncOutbox.count()).toBe(0)
  upgraded.close()
  await Dexie.delete(name)
})
it("previews and snapshots only the chosen account's owned data", async () => {
  await db.accounts.bulkPut(
    ["a", "b"].map((id) => ({ id, displayName: id, createdAt: now, updatedAt: now }))
  )
  await db.personalExpenses.bulkPut(
    ["a", "b"].map((owner) => ({
      id: `p-${owner}`,
      ownerAccountId: owner,
      title: owner,
      amountPaise: 100,
      categoryId: "",
      date: "2026-12-01",
      transactionDateTime: now,
      createdAt: now,
      updatedAt: now
    }))
  )
  await db.friends.bulkPut(
    ["a", "b"].map((owner) => ({
      id: `f-${owner}`,
      ownerAccountId: owner,
      displayName: owner,
      notes: `private-${owner}`,
      isArchived: false,
      createdAt: now,
      updatedAt: now
    }))
  )
  const choices = await migrationChoices("a")
  expect(JSON.stringify(choices)).not.toContain("private-b")
  expect(choices[0].entries).toBe(1)
  const id = await createMigrationBackup("a")
  expect(JSON.stringify((await db.migrationBackups.get(id))?.payload)).not.toContain("private-b")
  const backup = await exportAccountData("a")
  expect(backup.data.accounts?.map((a) => a.id)).toEqual(["a"])
  expect(backup.data.personalExpenses.map((e) => e.id)).toEqual(["p-a"])
})
it("keeps credentials/queues out of JSON and restores internal sync state on rollback", async () => {
  await db.accounts.put({ id: "a", displayName: "Alex", createdAt: now, updatedAt: now })
  await db.accountBindings.put({
    id: "a",
    accountId: "a",
    uid: "private-auth-id",
    publicId: "SXL-123456ABCDEF",
    email: "a@example.test",
    displayName: "Alex",
    discoverable: true,
    updatedAt: now
  })
  const snapshot = await createDatabaseSnapshot()
  expect(JSON.stringify(await exportAllData())).not.toContain("private-auth-id")
  await db.accountBindings.clear()
  await restoreDatabaseSnapshot(snapshot)
  expect((await db.accountBindings.get("a"))?.uid).toBe("private-auth-id")
})
it("imports a cloud backup as a new private workspace without touching existing IDs or granting membership", async () => {
  await db.accounts.put({ id: "a", displayName: "Alex", createdAt: now, updatedAt: now })
  await db.groups.put({
    id: "g",
    name: "Trip",
    createdByAccountId: "a",
    status: "active",
    createdAt: now,
    updatedAt: now
  })
  await db.groupMembers.put({
    id: "m",
    groupId: "g",
    displayName: "Alex",
    linkedAccountId: "a",
    linkedRemoteUid: "remote-owner",
    isActive: true,
    createdAt: now,
    updatedAt: now
  })
  await db.transactions.put({
    id: "e",
    groupId: "g",
    type: "expense",
    title: "Gift",
    amountPaise: 40400,
    paidByMemberId: "m",
    allocatedShares: { m: 40400 },
    transactionDateTime: now,
    createdAt: now,
    updatedAt: now,
    createdByUid: "remote-owner"
  })
  const backup = await exportAllData(),
    newUser = await importPrivateWorkspace(backup)
  expect(newUser.mode).toBe("guest")
  expect(newUser.accountId).not.toBe("a")
  expect(await db.transactions.count()).toBe(2)
  expect(await db.transactions.get("e")).toMatchObject({
    paidByMemberId: "m",
    allocatedShares: { m: 40400 }
  })
  const copy = (await db.transactions.toArray()).find((e) => e.id !== "e")!
  expect(copy.createdByUid).toBeUndefined()
  expect(Object.values(copy.allocatedShares!)).toEqual([40400])
  expect((await db.groupMembers.get(copy.paidByMemberId))?.linkedRemoteUid).toBeUndefined()
  expect(await db.syncOutbox.count()).toBe(0)
})

it("resumes an interrupted acknowledged upload without duplicates or another account's records", async () => {
  const { MemoryCloudStore } = await import("../../test/cloud/memory-store")
  const { syncService } = await import("../../../server/sync-service")
  const store = new MemoryCloudStore(),
    server = syncService(store)
  await db.accounts.bulkPut(
    ["a", "b"].map((id) => ({ id, displayName: id, createdAt: now, updatedAt: now }))
  )
  await db.accountBindings.put({
    id: "a",
    accountId: "a",
    uid: "u",
    publicId: "SXL-012345ABCDEF",
    email: "a@example.test",
    displayName: "Alex",
    discoverable: true,
    updatedAt: now
  })
  await db.personalExpenses.bulkPut(
    Array.from({ length: 82 }, (_, i) => ({
      id: `expense-${i}`,
      ownerAccountId: i === 81 ? "b" : "a",
      title: "Lunch",
      amountPaise: 101,
      categoryId: "",
      date: "2026-12-01",
      transactionDateTime: now,
      createdAt: now,
      updatedAt: now
    }))
  )
  setCloudActor({ accountId: "a", uid: "u" })
  let loseAck = true
  async function request<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
    if (action === "spaces.create")
      return (await server.create("u", body as Parameters<typeof server.create>[1])) as T
    if (action === "spaces.finish") return (await server.finish("u", String(body.spaceId))) as T
    if (action === "sync.push") {
      const result = await server.push("u", body.operation)
      if (loseAck && (body.operation as { id: string }).id.endsWith("-80")) {
        loseAck = false
        throw new Error("Connection lost after acknowledgement")
      }
      return result as T
    }
    throw new Error("Unexpected request")
  }
  const spy = vi.spyOn(await import("./transport"), "cloudRequest").mockImplementation(request)
  try {
    const choices = await migrationChoices("a")
    await expect(beginMigration("a", choices)).rejects.toThrow("Connection lost")
    const checkpoint = (await db.migrationCheckpoints.toArray())[0]
    expect(checkpoint.next).toBe(80)
    await db.personalExpenses.update("expense-0", { title: "Correction while paused" })
    await resumeMigration(checkpoint.id)
    expect((await db.migrationCheckpoints.get(checkpoint.id))?.complete).toBe(true)
    const pulled = await server.pull("u", checkpoint.spaceId, 0, 0)
    expect(pulled.records.filter((r) => r.table === "personalExpenses")).toHaveLength(81)
    expect(pulled.records.some((r) => r.recordId === "expense-81")).toBe(false)
    expect((await db.personalExpenses.get("expense-0"))?.title).toBe("Correction while paused")
    expect((await db.syncOutbox.toArray())[0].changes[0].baseVersion).toBe(1)
    expect(spy).toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})
