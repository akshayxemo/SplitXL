import { beforeEach, expect, it } from "vitest"
import { db } from "@/lib/db"
import { startSettlement, cancelSettlement, addGroupExpense, removeGroupMember } from "@/features/groups/groups.db"
import { deleteTripRepayment, markSettlementPaid } from "@/features/settlements/settlements.db"
import { computeNetBalances, computeSettlementProgress } from "@/lib/settlement"
import { sumGroupExpenses } from "@/features/transactions/transactions.db"
import { addRefund } from "@/features/transactions/transactions.db"
import { exportAllData, importAllData, parseImportFile } from "@/lib/export-import"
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

async function tripExpense() {
  await addGroupExpense({ groupId: "g", title: "Hotel", amountPaise: 400000, paidByMemberId: "a", splitData: { method: "equal_all" }, transactionDateTime: now })
}
async function ledger() { return { members: await db.groupMembers.toArray(), transactions: await db.transactions.toArray() } }
it("records ₹1,000 during an active trip, leaves ₹1,000 owed, and keeps expenses and budgets unchanged", async () => {
  await db.groups.update("g", { budgetPaise: 500000 })
  await tripExpense()
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 100000, transactionDateTime: "2024-01-02T12:30:00Z", note: "UPI during the trip" })
  expect(payment.transactionDateTime).toBe("2024-01-02T12:30:00.000Z")
  let data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: 100000, b: -100000 })
  expect(sumGroupExpenses(data.transactions)).toBe(400000)
  expect((await db.groups.get("g"))?.budgetPaise).toBe(500000)
  expect((await db.groups.get("g"))?.status).toBe("active")
  // The trip can continue normally after repayment.
  await addGroupExpense({ groupId: "g", title: "Taxi", amountPaise: 20000, paidByMemberId: "b", splitData: { method: "equal_all" }, transactionDateTime: "2024-01-03T12:00:00Z" })
  data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: 90000, b: -90000 })
  await startSettlement("g")
  await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 90000 })
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
it("keeps a fully repaid trip active and computes new debt accurately when expenses reverse balances", async () => {
  await tripExpense()
  await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 200000 })
  expect((await db.groups.get("g"))?.status).toBe("active")
  await addGroupExpense({ groupId: "g", title: "Next hotel", amountPaise: 400000, paidByMemberId: "b", splitData: { method: "equal_all" }, transactionDateTime: now })
  const data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: -200000, b: 200000 })
  expect(computeSettlementProgress(data.transactions,data.members)).toMatchObject({ remainingAmount: 200000, settledAmount: 200000, completionPct: 50 })
})
it("validates active repayments atomically and retains former members and backup history", async () => {
  await db.accounts.add({ id: "a", displayName: "A", createdAt: now, updatedAt: now })
  await tripExpense()
  for (const input of [
    { fromMemberId: "missing", toMemberId: "a", amountPaise: 100 },
    { fromMemberId: "b", toMemberId: "b", amountPaise: 100 },
    { fromMemberId: "b", toMemberId: "a", amountPaise: 1.5 },
    { fromMemberId: "b", toMemberId: "a", amountPaise: -1 },
    { fromMemberId: "b", toMemberId: "a", amountPaise: 0 },
    { fromMemberId: "b", toMemberId: "a", amountPaise: 100, transactionDateTime: "invalid" },
    { fromMemberId: "b", toMemberId: "a", amountPaise: 100, transactionDateTime: "2100-01-01T00:00:00Z" },
  ]) await expect(markSettlementPaid({ groupId: "g", ...input })).rejects.toThrow()
  await removeGroupMember("b")
  const input = { groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 150000, note: "Cash" }
  const results = await Promise.allSettled([markSettlementPaid(input),markSettlementPaid(input)])
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(2)
  const backup = parseImportFile(JSON.stringify(await exportAllData()))
  await importAllData(backup,{ mode: "replace" })
  const data = await ledger()
  expect(data.transactions.find(t => t.type === "settlement_payment")?.notes).toBe("Cash")
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: -100000, b: 100000 })
  await db.groups.update("g",{ status: "archived" })
  await expect(markSettlementPaid({ ...input, amountPaise: 100 })).rejects.toThrow()
})
it("includes refunds in advance credit, blocks unresolved history and caps final settlement", async () => {
  await tripExpense()
  const expense = (await db.transactions.toArray())[0]
  await addRefund({ groupId: "g", refundOfTransactionId: expense.id, title: "Room discount", amountPaise: 100000, paidByMemberId: "a", splitData: { method: "equal_all" }, transactionDateTime: now })
  await db.transactions.update(expense.id,{ needsSplitReview: true })
  await expect(markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 100000 })).rejects.toThrow("Review")
  await db.transactions.update(expense.id,{ needsSplitReview: false })
  await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 200000 })
  const data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: -50000, b: 50000 })
  expect(sumGroupExpenses(data.transactions)).toBe(400000)
  expect((await db.groups.get("g"))?.status).toBe("active")
  await startSettlement("g")
  await expect(markSettlementPaid({groupId:"g",fromMemberId:"a",toMemberId:"b",amountPaise:50001})).rejects.toThrow("exceeds")
  await markSettlementPaid({groupId:"g",fromMemberId:"a",toMemberId:"b",amountPaise:50000})
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
it("accepts the actual debtor-creditor pair even when simplification suggests a different route", async () => {
  await db.groupMembers.bulkAdd(["c","d"].map(id => ({ id, groupId: "g", displayName: id, isActive: true, createdAt: now, updatedAt: now })))
  await addGroupExpense({ groupId: "g", title: "Booking A", amountPaise: 20000, paidByMemberId: "a", splitData: { method: "manual", shares: { c: 20000 } }, transactionDateTime: now })
  await addGroupExpense({ groupId: "g", title: "Booking B", amountPaise: 10000, paidByMemberId: "b", splitData: { method: "manual", shares: { d: 10000 } }, transactionDateTime: now })
  await markSettlementPaid({ groupId: "g", fromMemberId: "c", toMemberId: "b", amountPaise: 5000 })
  const data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: 20000, b: 5000, c: -15000, d: -10000 })
})
it("allows cancelling final settlement when only earlier trip repayments exist", async () => {
  await tripExpense()
  const repayment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 100000 })
  await db.transactions.update(repayment.id,{ createdAt: "2024-01-02T00:00:00Z" })
  await startSettlement("g")
  await cancelSettlement("g")
  expect((await db.groups.get("g"))?.status).toBe("active")
  expect(await db.transactions.get(repayment.id)).toBeDefined()
  await startSettlement("g")
  await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 50000 })
  await expect(cancelSettlement("g")).rejects.toThrow("new payments")
  expect((await db.groups.get("g"))?.status).toBe("settlement_in_progress")
})

it("carries ₹2,000 paid against ₹200 owed through future expenses and final settlement",async()=>{
  await addGroupExpense({groupId:"g",title:"First purchase",amountPaise:40000,paidByMemberId:"a",splitData:{method:"equal_all"},transactionDateTime:now})
  await markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:200000})
  async function balances(){const d=await ledger();return computeNetBalances(d.transactions,d.members)}
  expect(await balances()).toEqual({a:-180000,b:180000})
  await addGroupExpense({groupId:"g",title:"Further spending",amountPaise:240000,paidByMemberId:"a",splitData:{method:"equal_all"},transactionDateTime:now})
  expect(await balances()).toEqual({a:-60000,b:60000})
  await addGroupExpense({groupId:"g",title:"Credit exhausted",amountPaise:120000,paidByMemberId:"a",splitData:{method:"equal_all"},transactionDateTime:now})
  expect(await balances()).toEqual({a:0,b:0})
  expect((await db.groups.get("g"))?.status).toBe("active")
  await addGroupExpense({groupId:"g",title:"Beyond credit",amountPaise:40000,paidByMemberId:"a",splitData:{method:"equal_all"},transactionDateTime:now})
  expect(await balances()).toEqual({a:20000,b:-20000})
  expect(sumGroupExpenses((await ledger()).transactions)).toBe(440000)
  await startSettlement("g")
  await expect(markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:20001})).rejects.toThrow("exceeds")
  await markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:20000})
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
it("allows advances before expenses and calculates the money to return if credit remains",async()=>{
  await markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:200000})
  await addGroupExpense({groupId:"g",title:"Trip spending",amountPaise:280000,paidByMemberId:"a",splitData:{method:"equal_all"},transactionDateTime:now})
  const d=await ledger()
  expect(computeNetBalances(d.transactions,d.members)).toEqual({a:-60000,b:60000})
  await startSettlement("g")
  await markSettlementPaid({groupId:"g",fromMemberId:"a",toMemberId:"b",amountPaise:60000})
  expect((await db.groups.get("g"))?.status).toBe("settled")
})
it("rejects advance amounts that would overflow integer-paise balances",async()=>{
  await markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:Number.MAX_SAFE_INTEGER})
  await expect(markSettlementPaid({groupId:"g",fromMemberId:"b",toMemberId:"a",amountPaise:1})).rejects.toThrow("too large")
  expect(await db.transactions.count()).toBe(1)
})

it("edits and deletes a mistaken trip repayment without changing expenses or duplicating credit", async () => {
  await tripExpense()
  const originalExpenses = await db.transactions.toArray()
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 300000, note: "Wrong amount" })
  const edited = await markSettlementPaid({ groupId: "g", repaymentId: payment.id, fromMemberId: "b", toMemberId: "a", amountPaise: 250000, note: "Corrected", transactionDateTime: now })
  expect(edited).toMatchObject({ id: payment.id, createdAt: payment.createdAt, paymentPhase: "trip", amountPaise: 250000, notes: "Corrected", transactionDateTime: now })
  let data = await ledger()
  expect(data.transactions).toHaveLength(2)
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: -50000, b: 50000 })
  await markSettlementPaid({ groupId: "g", repaymentId: payment.id, fromMemberId: "a", toMemberId: "b", amountPaise: 10000 })
  data = await ledger()
  expect(computeNetBalances(data.transactions,data.members)).toEqual({ a: 210000, b: -210000 })
  await deleteTripRepayment(payment.id)
  expect(await db.transactions.toArray()).toEqual(originalExpenses)
  expect((await db.groups.get("g"))?.status).toBe("active")
})
it("keeps final settlement payments protected even if a split becomes active again", async () => {
  await tripExpense()
  await startSettlement("g")
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 100000 })
  expect(payment.paymentPhase).toBe("settlement")
  const input = { groupId: "g", repaymentId: payment.id, fromMemberId: "b", toMemberId: "a", amountPaise: 50000 }
  for (const status of ["settlement_in_progress","active","settled","archived"] as const) {
    await db.groups.update("g",{ status })
    await expect(markSettlementPaid(input)).rejects.toThrow()
    await expect(deleteTripRepayment(payment.id)).rejects.toThrow()
  }
  expect((await db.transactions.get(payment.id))?.amountPaise).toBe(100000)
})
it("recognizes legacy trip repayments conservatively and preserves their marker in JSON backups", async () => {
  await db.accounts.add({ id: "a", displayName: "A", createdAt: now, updatedAt: now })
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 200000 })
  await db.transactions.update(payment.id,{ paymentPhase: undefined })
  await markSettlementPaid({ groupId: "g", repaymentId: payment.id, fromMemberId: "b", toMemberId: "a", amountPaise: 150000 })
  const final = { ...payment, id: "protected", title: "Member repayment", paymentPhase: "settlement" as const }
  await db.transactions.add(final)
  await importAllData(parseImportFile(JSON.stringify(await exportAllData())),{ mode: "replace" })
  expect((await db.transactions.get(payment.id))?.paymentPhase).toBe("trip")
  expect((await db.transactions.get(final.id))?.paymentPhase).toBe("settlement")
  await expect(deleteTripRepayment(final.id)).rejects.toThrow("protected")
  await db.transactions.update(final.id,{ paymentPhase: undefined, title: "Settlement payment" })
  await expect(deleteTripRepayment(final.id)).rejects.toThrow("protected")
  await deleteTripRepayment(payment.id)
  expect(await db.transactions.count()).toBe(1)
})
it("rejects invalid corrections atomically and does not edit an expense or another split's payment", async () => {
  await tripExpense()
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 200000 })
  const input = { groupId: "g", repaymentId: payment.id, fromMemberId: "b", toMemberId: "a", amountPaise: 100000 }
  for (const changes of [{ amountPaise: 0 },{ amountPaise: 1.5 },{ fromMemberId: "missing" },{ toMemberId: "b" },{ repaymentId: "missing" },{ transactionDateTime: "2999-01-01T00:00:00Z" }]) {
    await expect(markSettlementPaid({ ...input,...changes })).rejects.toThrow()
    expect(await db.transactions.get(payment.id)).toEqual(payment)
  }
  const expense = (await db.transactions.toArray()).find(t => t.type === "expense")!
  await expect(markSettlementPaid({ ...input,repaymentId: expense.id })).rejects.toThrow("protected")
  await db.groups.add({ id: "other", name: "Other", createdByAccountId: "a", status: "active", createdAt: now, updatedAt: now })
  await expect(markSettlementPaid({ ...input,groupId: "other" })).rejects.toThrow("protected")
  await db.groups.update("g",{ status: "archived" })
  await expect(deleteTripRepayment(payment.id)).rejects.toThrow()
  expect(await db.transactions.get(payment.id)).toEqual(payment)
})
it("serializes competing repayment edit and delete without recreating a removed payment", async () => {
  const payment = await markSettlementPaid({ groupId: "g", fromMemberId: "b", toMemberId: "a", amountPaise: 200000 })
  const results = await Promise.allSettled([
    deleteTripRepayment(payment.id),
    markSettlementPaid({ groupId: "g", repaymentId: payment.id, fromMemberId: "b", toMemberId: "a", amountPaise: 100000 }),
  ])
  expect(results[0].status).toBe("fulfilled")
  expect(await db.transactions.get(payment.id)).toBeUndefined()
})
