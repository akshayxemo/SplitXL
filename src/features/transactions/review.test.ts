import { beforeEach, describe, expect, it } from "vitest"
import { db, type GroupStatus } from "@/lib/db"
import { addHistoricalMemberForReview, reviewTransactionAllocation, updateTransaction } from "@/features/transactions/transactions.db"

const now = "2024-01-01T00:00:00.000Z"
async function seed(status: GroupStatus) {
  await db.groups.add({ id: "g", name: "Trip", createdByAccountId: "a", status, createdAt: now, updatedAt: now })
  await db.groupMembers.bulkAdd([{ id: "a", groupId: "g", displayName: "A", isActive: true, createdAt: now, updatedAt: now }, { id: "b", groupId: "g", displayName: "B", isActive: false, createdAt: now, updatedAt: now }])
  await db.transactions.add({ id: "t", groupId: "g", type: "expense", title: "Dinner", amountPaise: 10000, paidByMemberId: "a", splitData: { method: "equal_selected", memberIds: ["missing"] }, needsSplitReview: true, transactionDateTime: now, createdAt: now, updatedAt: now })
}
describe("reviewing flagged historical transactions", () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it.each(["active", "settlement_in_progress", "archived"] as const)("repairs a %s split without changing its status or allowing normal edits", async status => {
    await seed(status)
    if (status !== "active") await expect(updateTransaction("t", { title: "Changed" })).rejects.toThrow()
    await reviewTransactionAllocation("t", "a", { a: 5000, b: 5000 })
    expect((await db.transactions.get("t"))?.allocatedShares).toEqual({ a: 5000, b: 5000 })
    expect((await db.groups.get("g"))?.status).toBe(status)
  })
  it("reopens a settled split only after all reviews when balances remain, preserving payments", async () => {
    await seed("settled")
    await db.transactions.add({ id: "payment", groupId: "g", type: "settlement_payment", title: "Payment", amountPaise: 2000, paidByMemberId: "b", settlementFromMemberId: "b", settlementToMemberId: "a", transactionDateTime: now, createdAt: now, updatedAt: now })
    await reviewTransactionAllocation("t", "a", { a: 5000, b: 5000 })
    expect((await db.groups.get("g"))?.status).toBe("settlement_in_progress")
    expect((await db.transactions.get("payment"))?.amountPaise).toBe(2000)
    await expect(reviewTransactionAllocation("t", "a", { a: 5000, b: 5000 })).rejects.toThrow()
  })
  it("keeps a settled split settled when the corrected balances are zero", async () => {
    await seed("settled")
    await reviewTransactionAllocation("t", "a", { a: 10000, b: 0 })
    expect((await db.groups.get("g"))?.status).toBe("settled")
  })
  it("rejects invalid allocations atomically", async () => {
    await seed("archived")
    await expect(reviewTransactionAllocation("t", "a", { a: 3000, b: 5000 })).rejects.toThrow()
    expect((await db.transactions.get("t"))?.needsSplitReview).toBe(true)
    expect((await db.groups.get("g"))?.status).toBe("archived")
  })
  it("can add a missing former participant to a locked history", async () => {
    await seed("archived")
    await addHistoricalMemberForReview("g", "Former guest")
    const former = await db.groupMembers.where("groupId").equals("g").filter(m => m.displayName === "Former guest").first()
    expect(former?.isActive).toBe(false)
    await reviewTransactionAllocation("t", "a", { a: 5000, [former!.id]: 5000 })
    await expect(addHistoricalMemberForReview("g", "Extra")).rejects.toThrow()
  })
  it("can reconcile a zero-value historical expense", async () => {
    await seed("settled")
    await db.transactions.update("t", { amountPaise: 0 })
    await reviewTransactionAllocation("t", "a", { a: 0, b: 0 })
    expect((await db.transactions.get("t"))?.needsSplitReview).toBe(false)
  })

})
