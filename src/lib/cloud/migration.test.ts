import Dexie from "dexie"
import { beforeEach, expect, it } from "vitest"
import { AppDatabase, db } from "../db"
import { setCloudActor } from "./context"
import { migrationChoices, createMigrationBackup } from "./migration"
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
