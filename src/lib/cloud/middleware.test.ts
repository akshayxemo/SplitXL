import { beforeEach, expect, it } from "vitest"
import { db } from "../db"
import { setCloudActor } from "./context"
import { applyRemoteRecords } from "./sync"
import type { SyncSpace, CloudHead } from "./protocol"
const now = "2026-12-01T00:00:00.000Z"
const space: SyncSpace = {
  id: "personal-a",
  accountId: "a",
  uid: "u",
  ownerUid: "u",
  ownerAccountId: "a",
  kind: "personal",
  entityId: "a",
  name: "Personal",
  enabled: true,
  collaborative: false,
  role: "owner",
  revision: 0,
  epoch: 1,
  status: "synced"
}
const expense = {
  id: "expense",
  ownerAccountId: "a",
  title: "Lunch",
  amountPaise: 12345,
  categoryId: "",
  date: "2026-12-01",
  transactionDateTime: now,
  createdAt: now,
  updatedAt: now
}
beforeEach(async () => {
  setCloudActor(null)
  await db.delete()
  await db.open()
})
it("leaves guest writes device-only without an outbox or remote identity", async () => {
  await db.personalExpenses.put(expense)
  expect(await db.syncOutbox.count()).toBe(0)
  expect(await db.personalExpenses.get(expense.id)).toEqual(expense)
})
it("atomically queues local writes, including successive edits before an acknowledgement", async () => {
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  await db.personalExpenses.put(expense)
  await db.personalExpenses.update(expense.id, { amountPaise: 20000 })
  const queued = (await db.syncOutbox.toArray()).sort((a,b)=>(a.sequence??0)-(b.sequence??0))
  expect(queued).toHaveLength(2)
  expect(queued.map((op) => op.changes[0].baseVersion)).toEqual([0, 1])
  expect(queued[1].changes[0].data?.amountPaise).toBe(20000)
  await expect(
    db.transaction("rw", db.personalExpenses, async () => {
      await db.personalExpenses.put({ ...expense, id: "rollback" })
      throw new Error("abort")
    })
  ).rejects.toThrow("abort")
  expect(await db.personalExpenses.get("rollback")).toBeUndefined()
  expect(await db.syncOutbox.count()).toBe(2)
})
it("does not queue pulled records or overwrite a newer local draft", async () => {
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  await db.personalExpenses.put(expense)
  const op = (await db.syncOutbox.toArray())[0]
  const head = {
    ...space,
    id: space.id,
    ownerUid: "u",
    ownerAccountId: "a",
    kind: "personal",
    entityId: "a",
    name: "Personal",
    revision: 1,
    epoch: 1,
    minRevision: 0,
    ready: true,
    readers: ["u"],
    members: {},
    memberUids: {},
    balances: {},
    reviewCount: 0,
    bytes: 100,
    entries: 1,
    updatedAt: now
  } as CloudHead
  await applyRemoteRecords(
    space,
    [
      {
        id: "personalExpenses:expense",
        table: "personalExpenses",
        recordId: "expense",
        version: 1,
        revision: 1,
        data: { ...expense, amountPaise: 50000 },
        changedAt: 1
      }
    ],
    head,
    false
  )
  expect((await db.personalExpenses.get(expense.id))?.amountPaise).toBe(12345)
  expect(await db.syncOutbox.count()).toBe(1)
  await applyRemoteRecords(
    space,
    [
      {
        id: "personalExpenses:expense",
        table: "personalExpenses",
        recordId: "expense",
        version: 1,
        revision: 1,
        data: { ...expense },
        changedAt: 1
      }
    ],
    head,
    false,
    op.id
  )
  expect(await db.syncOutbox.count()).toBe(0)
  expect((await db.syncRecords.get("personal-a/personalExpenses:expense"))?.version).toBe(1)
})
it("groups an atomic multi-table mutation and preserves queue rollback", async () => {
  const groupSpace = { ...space, id: "group-g", kind: "group" as const, entityId: "g" }
  await db.syncSpaces.put(groupSpace)
  setCloudActor({ accountId: "a", uid: "u" })
  await db.transaction("rw", db.groups, db.groupMembers, async () => {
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
      isActive: true,
      createdAt: now,
      updatedAt: now
    })
  })
  const queue = await db.syncOutbox.toArray()
  expect(queue).toHaveLength(1)
  expect(queue[0].changes.map((c) => c.table).sort()).toEqual(["groupMembers", "groups"])
})
it("enforces contributor ownership locally before a protected write is committed", async () => {
  await db.transactions.put({
    id: "t",
    groupId: "g",
    type: "expense",
    title: "Hotel",
    amountPaise: 10000,
    paidByMemberId: "m",
    allocatedShares: { m: 10000 },
    createdByUid: "owner",
    transactionDateTime: now,
    createdAt: now,
    updatedAt: now
  })
  await db.syncSpaces.put({
    ...space,
    id: "group-g",
    kind: "group",
    entityId: "g",
    ownerUid: "owner",
    role: "participant",
    collaborative: true
  })
  setCloudActor({ accountId: "a", uid: "u" })
  await expect(db.transactions.update("t", { title: "Changed" })).rejects.toThrow(
    "their own entries"
  )
  expect((await db.transactions.get("t"))?.title).toBe("Hotel")
  expect(await db.syncOutbox.count()).toBe(0)
})
it("maps a second device's workspace identity without changing financial IDs", async () => {
  const { fromWire, toWire } = await import("./wire")
  const second = { ...space, accountId: "second-local", entityId: "second-local" }
  const wire = { ...expense, allocatedShares: { oldMember: 12345 } }
  const local = fromWire(second, "personalExpenses", wire)
  expect(local.ownerAccountId).toBe("second-local")
  expect(local.id).toBe("expense")
  expect(toWire(second, "personalExpenses", local)).toEqual(wire)
  await db.syncSpaces.put(second)
  setCloudActor({ accountId: "second-local", uid: "u" })
  await db.personalExpenses.put({ ...expense, ownerAccountId: "second-local" })
  const op = (await db.syncOutbox.toArray())[0]
  expect(op.changes[0].data?.ownerAccountId).toBe("a")
  expect(op.changes[0].id).toBe("expense")
})
it("preserves a divergent device copy during its first cloud download", async () => {
  await db.personalExpenses.put(expense)
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  const head = {
    ...space,
    revision: 1,
    epoch: 1,
    minRevision: 0,
    ready: true,
    readers: ["u"],
    members: {},
    memberUids: {},
    balances: {},
    reviewCount: 0,
    bytes: 100,
    entries: 1,
    updatedAt: now
  } as CloudHead
  await applyRemoteRecords(
    space,
    [
      {
        id: "personalExpenses:expense",
        table: "personalExpenses",
        recordId: "expense",
        version: 1,
        revision: 1,
        data: { ...expense, amountPaise: 50000 },
        changedAt: 1
      }
    ],
    head,
    true
  )
  expect((await db.personalExpenses.get("expense"))?.amountPaise).toBe(12345)
  const draft = (await db.syncOutbox.toArray())[0]
  expect(draft.status).toBe("attention")
  expect(draft.conflict?.data?.amountPaise).toBe(50000)
  expect((await db.syncSpaces.get(space.id))?.status).toBe("attention")
})
it("does not advance the download cursor when acknowledging an upload", async () => {
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  await db.personalExpenses.put(expense)
  const op = (await db.syncOutbox.toArray())[0]
  const head = {
    ...space,
    revision: 9,
    epoch: 1,
    minRevision: 0,
    ready: true,
    readers: ["u"],
    members: {},
    memberUids: {},
    balances: {},
    reviewCount: 0,
    bytes: 100,
    entries: 1,
    updatedAt: now
  } as CloudHead
  await applyRemoteRecords(
    space,
    [
      {
        id: "personalExpenses:expense",
        table: "personalExpenses",
        recordId: "expense",
        version: 1,
        revision: 9,
        data: expense,
        changedAt: 1
      }
    ],
    head,
    false,
    op.id
  )
  expect((await db.syncSpaces.get(space.id))?.revision).toBe(0)
})
it("does not silently rebase drafts when a retried acknowledgement includes a newer remote edit", async () => {
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  await db.personalExpenses.put(expense)
  await db.personalExpenses.update(expense.id, { title: "My next edit" })
  const queued = (await db.syncOutbox.toArray()).sort((a,b)=>(a.sequence??0)-(b.sequence??0))
  const head = {
    ...space,
    revision: 3,
    epoch: 1,
    minRevision: 0,
    ready: true,
    readers: ["u"],
    members: {},
    memberUids: {},
    balances: {},
    reviewCount: 0,
    bytes: 100,
    entries: 1,
    updatedAt: now
  } as CloudHead
  await applyRemoteRecords(
    space,
    [
      {
        id: "personalExpenses:expense",
        table: "personalExpenses",
        recordId: "expense",
        version: 3,
        revision: 3,
        data: { ...expense, title: "Other device edit" },
        changedAt: 1
      }
    ],
    head,
    false,
    queued[0].id
  )
  const next = (await db.syncOutbox.toArray())[0]
  expect(next.changes[0].baseVersion).toBe(1)
  expect((await db.personalExpenses.get("expense"))?.title).toBe("My next edit")
})
it("isolates durable queues when switching between two local cloud accounts", async () => {
  await db.syncSpaces.bulkPut([
    space,
    {
      ...space,
      id: "personal-b",
      accountId: "b",
      uid: "v",
      ownerUid: "v",
      ownerAccountId: "b",
      entityId: "b"
    }
  ])
  setCloudActor({ accountId: "a", uid: "u" })
  await db.personalExpenses.put(expense)
  setCloudActor({ accountId: "b", uid: "v" })
  await db.personalExpenses.put({ ...expense, id: "b-expense", ownerAccountId: "b" })
  await db.personalExpenses.update("expense", { notes: "must not upload as b" })
  const ops = await db.syncOutbox.toArray()
  expect(ops).toHaveLength(2)
  expect(ops.find((op) => op.uid === "u")?.changes[0].data?.notes).toBeUndefined()
  expect(ops.find((op) => op.uid === "v")?.changes.map((c) => c.id)).toEqual(["b-expense"])
})
it("removes only unused device defaults when downloading cloud categories", async () => {
  const category = {
    name: "Food",
    emoji: "🍔",
    scope: "global" as const,
    isArchived: false,
    createdAt: now,
    updatedAt: now
  }
  await db.categories.bulkPut([
    { ...category, id: "device-default" },
    { ...category, id: "referenced-default" }
  ])
  await db.personalExpenses.put({ ...expense, categoryId: "referenced-default" })
  await db.syncSpaces.put(space)
  setCloudActor({ accountId: "a", uid: "u" })
  const head = {
    ...space,
    revision: 1,
    epoch: 1,
    minRevision: 0,
    ready: true,
    readers: ["u"],
    members: {},
    memberUids: {},
    balances: {},
    reviewCount: 0,
    bytes: 100,
    entries: 0,
    updatedAt: now
  } as CloudHead
  await applyRemoteRecords(
    space,
    [
      {
        id: "categories:cloud-default",
        table: "categories",
        recordId: "cloud-default",
        version: 1,
        revision: 1,
        data: { ...category, id: "cloud-default" },
        changedAt: 1
      }
    ],
    head,
    false
  )
  expect(await db.categories.get("device-default")).toBeUndefined()
  expect(await db.categories.get("referenced-default")).toBeDefined()
  expect(await db.categories.get("cloud-default")).toBeDefined()
  expect(await db.syncOutbox.count()).toBe(0)
})
it("does not queue derived root timestamps alongside independent new expenses",async()=>{
  await db.groups.put({id:"g",name:"Trip",status:"active",createdByAccountId:"a",createdAt:now,updatedAt:now})
  await db.syncSpaces.put({...space,id:"group-g",kind:"group",entityId:"g"})
  setCloudActor({accountId:"a",uid:"u"})
  await db.groups.update("g",{updatedAt:"2026-12-16T00:00:00.000Z"})
  expect(await db.syncOutbox.count()).toBe(0)
  await db.groups.update("g",{name:"Edited settings"})
  expect(await db.syncOutbox.count()).toBe(1)
})
