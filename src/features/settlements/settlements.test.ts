import { beforeEach, expect, it } from "vitest"
import { db } from "@/lib/db"
import { startSettlement } from "@/features/groups/groups.db"
import { markSettlementPaid } from "@/features/settlements/settlements.db"
const now = "2024-01-01T00:00:00.000Z"
beforeEach(async () => {
  await db.delete(); await db.open()
  await db.groups.add({ id: "g", name: "Dinner", createdByAccountId: "a", status: "active", createdAt: now, updatedAt: now })
  await db.groupMembers.bulkAdd(["a", "b"].map(id => ({ id, groupId: "g", displayName: id, isActive: true, createdAt: now, updatedAt: now })))
})
it("completes settlement immediately when everyone is square", async () => {
  await startSettlement("g")
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
it("serializes competing payments and preserves the remaining balance", async () => {
  await db.transactions.add({ id: "t", groupId: "g", type: "expense", title: "Food", amountPaise: 10000, paidByMemberId: "a", allocatedShares: { a: 5000, b: 5000 }, splitData: { method: "equal_all" }, transactionDateTime: now, createdAt: now, updatedAt: now })
  await startSettlement("g")
  const payment = { groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 5000 }
  const results = await Promise.allSettled([markSettlementPaid(payment), markSettlementPaid(payment)])
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1)
  expect(await db.transactions.where("type").equals("settlement_payment").count()).toBe(1)
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
