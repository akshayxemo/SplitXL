import { describe, expect, it } from "vitest"
import Dexie from "dexie"
import { db } from "@/lib/db"

describe("version 6 migration", () => {
  it("freezes reconcilable old splits and flags invalid ones", async () => {
    await db.delete()
    const old = new Dexie("splitxl_db")
    old.version(5).stores({ groups: "id", groupMembers: "id, groupId", transactions: "id, groupId" })
    await old.open()
    const now = "2024-01-01T00:00:00.000Z"
    await old.table("groups").add({ id: "g", name: "Trip", createdByAccountId: "a", status: "active", createdAt: now, updatedAt: now })
    await old.table("groupMembers").bulkAdd(["a", "b"].map(id => ({ id, groupId: "g", displayName: id, isActive: true, createdAt: now, updatedAt: now })))
    const base = { groupId: "g", type: "expense", title: "Dinner", amountPaise: 101, paidByMemberId: "a", transactionDateTime: now, createdAt: now, updatedAt: now }
    await old.table("transactions").bulkAdd([{ ...base, id: "good", splitData: { method: "equal_all" } }, { ...base, id: "bad", splitData: { method: "equal_selected", memberIds: ["missing"] } }])
    old.close()
    await db.open()
    expect((await db.transactions.get("good"))?.allocatedShares).toEqual({ a: 51, b: 50 })
    expect((await db.transactions.get("bad"))?.needsSplitReview).toBe(true)
  })
})
