import { expect, it } from "vitest"
import { buildGroupReport, buildPersonalReport } from "./report-data"
import type { Group, GroupMember, Transaction } from "@/lib/db"
const now = "2024-01-01T12:00:00Z"
const group: Group = { id: "g", name: "Trip", budgetPaise: 500000, status: "active", createdByAccountId: "a", description: "Weekend away", createdAt: now, updatedAt: now }
const members: GroupMember[] = ["a","b"].map(id => ({ id, groupId: "g", displayName: id === "a" ? "Alex" : "Sam", isActive: id === "a", createdAt: now, updatedAt: now }))
const transactions: Transaction[] = [
  { id: "expense", groupId: "g", type: "expense", title: "Hotel", amountPaise: 400000, paidByMemberId: "a", splitData: { method: "percentage", shares: { a: 50, b: 50 } }, allocatedShares: { a: 200000, b: 200000 }, notes: "Booking reference ABC", transactionDateTime: now, createdAt: now, updatedAt: now },
  { id: "repayment", groupId: "g", type: "settlement_payment", title: "Member repayment", amountPaise: 100000, paidByMemberId: "b", settlementFromMemberId: "b", settlementToMemberId: "a", notes: "UPI 123", transactionDateTime: "2024-01-02T12:00:00Z", createdAt: now, updatedAt: now },
  { id: "refund", groupId: "g", type: "refund", title: "Hotel refund", amountPaise: 20000, paidByMemberId: "a", allocatedShares: { a: 10000, b: 10000 }, splitData: { method: "equal_all" }, refundOfTransactionId: "expense", transactionDateTime: "2024-01-03T12:00:00Z", createdAt: now, updatedAt: now },
]
it("includes every saved split record, former member, allocation, note, payment and remaining balance", () => {
  const report = buildGroupReport(group,members,[...transactions].reverse(),{})
  expect(report.total).toBe("₹4,000.00")
  expect(report.budget).toBe("₹5,000.00")
  expect(report.records.map(r => r.title)).toEqual(["Hotel","Member repayment","Hotel refund"])
  expect(report.settlements).toEqual([{ from: "Sam", to: "Alex", amount: "₹900.00" }])
  expect(report.members[1]).toMatchObject({ name: "Sam (former member)", share: "₹1,900.00", sent: "₹1,000.00", balance: "Owes ₹900.00" })
  expect(report.records[0].details).toContainEqual({ label: "Allocated shares", value: "Alex: ₹2,000.00; Sam: ₹2,000.00" })
  expect(report.records[0].details).toContainEqual({ label: "Percentages", value: "Alex: 50%; Sam: 50%" })
  expect(report.records[0].details).toContainEqual({ label: "Notes", value: "Booking reference ABC" })
  expect(report.records[1].details).toContainEqual({ label: "From / to", value: "Sam to Alex" })
  expect(report.records[1].details).toContainEqual({ label: "Notes", value: "UPI 123" })
  expect(report.records[2].details).toContainEqual({ label: "Refund of", value: "Hotel" })
  expect(report.records.every(r => r.date && !r.details.some(d => ["Record ID", "Recorded", "Last updated"].includes(d.label)))).toBe(true)
})
it("does not present uncertain saved allocations as final balances", () => {
  const report = buildGroupReport(group,members,[{ ...transactions[0], needsSplitReview: true }],{})
  expect(report.needsReview).toBe(true)
  expect(report.members.every(m => m.balance === "Needs review" && m.share === "Needs review")).toBe(true)
  expect(report.records[0].details.find(d => d.label === "Allocated shares")?.value).toContain("Needs review")
})
it("keeps personal reports separate with notes, per-expense budgets and timestamps", () => {
  const report = buildPersonalReport([{ id: "p", ownerAccountId: "a", title: "Groceries", amountPaise: 12345, categoryId: "", date: "2024-01-01", transactionDateTime: now, notes: "Weekly shop", budgetPaise: 20000, createdAt: now, updatedAt: now }],{},"All history")
  expect(report.title).toContain("All history")
  expect(report.total).toBe("₹123.45")
  expect(report.records[0].details).toContainEqual({ label: "Notes", value: "Weekly shop" })
  expect(report.records[0].details).toContainEqual({ label: "Expense budget", value: "₹200.00" })
  expect(report).not.toHaveProperty("members")
})

it("excludes internal IDs from personal and shared report data, including missing-member and refund fallbacks", () => {
  const privateId = "internal-transaction-428715"
  const unknownMember = "internal-member-763285"
  const report = buildGroupReport(group,members,[
    { ...transactions[0], id: privateId, paidByMemberId: unknownMember, allocatedShares: { [unknownMember]: 400000 } },
    { ...transactions[2], refundOfTransactionId: privateId },
    { ...transactions[1], settlementToMemberId: unknownMember },
  ],{})
  const output = JSON.stringify(report)
  expect(output).not.toContain(privateId)
  expect(output).not.toContain(unknownMember)
  expect(output).not.toContain("Record ID")
  expect(output).toContain("Unknown member")
  const personal = buildPersonalReport([{ id: privateId, ownerAccountId: unknownMember, title: "Lunch", amountPaise: 100, categoryId: "internal-category-83627", date: "2024-01-01", transactionDateTime: now, createdAt: now, updatedAt: now }],{},"All history")
  expect(JSON.stringify(personal)).not.toContain("internal-")
})

it("reports advances and remaining net credit without adding transfers to spending or categories", () => {
  const expense = { ...transactions[0], amountPaise: 40000, allocatedShares: { a: 20000, b: 20000 } }
  const advance = { ...transactions[1], amountPaise: 200000 }
  const laterExpense = { ...expense, id: "later", title: "Later purchase", amountPaise: 240000, allocatedShares: { a: 120000, b: 120000 }, transactionDateTime: "2024-01-03T12:00:00Z" }
  const report = buildGroupReport(group,members,[laterExpense,advance,expense],{})
  expect(report.total).toBe("₹2,800.00")
  expect(report.expenseCount).toBe(2)
  expect(report.categoryBreakdown).toEqual([{ name: "Uncategorized", amount: "₹2,800.00" }])
  expect(report.paymentTotal).toBe("₹2,000.00")
  expect(report.remainingCredit).toEqual({ total: "₹600.00", members: [{ name: "Sam (former member)", amount: "₹600.00" }] })
  expect(report.settlements).toEqual([{ from: "Alex", to: "Sam", amount: "₹600.00" }])
  expect(report.records[1].details).toContainEqual({ label: "Type", value: "Repayment / advance" })
  expect(report.records[1].details).toContainEqual({ label: "Spending impact", value: "None - balance transfer only" })
  expect(report.settlementHistory[0]).toMatchObject({ from: "Sam", to: "Alex", amount: "₹2,000.00", notes: "UPI 123" })
})
it("shows credit before expenses, after a refund, after it is used up and after money is returned", () => {
  const advance = { ...transactions[1], amountPaise: 200000 }
  expect(buildGroupReport(group,members,[advance],{})).toMatchObject({ total: "₹0.00", expenseCount: 0, categoryBreakdown: [], remainingCredit: { total: "₹2,000.00", members: [{ name: "Sam (former member)", amount: "₹2,000.00" }] } })
  const expense = { ...transactions[0], allocatedShares: { a: 200000, b: 200000 } }
  expect(buildGroupReport(group,members,[advance,expense],{}).remainingCredit).toEqual({ total: "₹0.00", members: [] })
  const refunded = buildGroupReport(group,members,[advance,expense,transactions[2]],{})
  expect(refunded.remainingCredit.total).toBe("₹100.00")
  const returnPayment = { ...advance, id: "return", paidByMemberId: "a", settlementFromMemberId: "a", settlementToMemberId: "b", amountPaise: 10000, transactionDateTime: "2024-01-04T12:00:00Z" }
  const settled = buildGroupReport({ ...group, status: "settled" },members,[advance,expense,transactions[2],returnPayment],{})
  expect(settled.remainingCredit).toEqual({ total: "₹0.00", members: [] })
  expect(settled.settlements).toEqual([])
  expect(settled.total).toBe("₹4,000.00")
  expect(settled.paymentTotal).toBe("₹2,100.00")
  const beyond = { ...expense, amountPaise: 440002, allocatedShares: { a: 220001, b: 220001 } }
  expect(buildGroupReport(group,members,[advance,beyond],{}).remainingCredit).toEqual({ total: "₹200.01", members: [{ name: "Alex", amount: "₹200.01" }] })
})
it("does not invent an advance-only balance or confirm credit for flagged allocations", () => {
  const ordinaryCredit = buildGroupReport(group,members,[transactions[0]],{})
  expect(ordinaryCredit.remainingCredit.members).toEqual([{ name: "Alex", amount: "₹2,000.00" }])
  const review = buildGroupReport(group,members,[{ ...transactions[0], needsSplitReview: true },transactions[1]],{})
  expect(review.remainingCredit).toEqual({ total: "Needs review", members: [] })
})

it("keeps a one-to-one advance separate from the other members' gift shares despite simplified payment routes", () => {
  const fourMembers = ["Alex","Sam","Riley","Taylor"].map((displayName,i) => ({ ...members[0], id: `m${i}`, displayName }))
  const gift: Transaction = { ...transactions[0], title: "Gift", amountPaise: 40400, paidByMemberId: "m0", splitData: { method: "equal_selected", memberIds: ["m0","m1","m2"] }, allocatedShares: { m0: 13466, m1: 13467, m2: 13467 } }
  const advance: Transaction = { ...transactions[1], amountPaise: 20000, paidByMemberId: "m1", settlementFromMemberId: "m1", settlementToMemberId: "m0" }
  const before = buildGroupReport(group,fourMembers,[gift],{})
  const after = buildGroupReport(group,fourMembers,[gift,advance],{})
  expect(after.members[2]).toEqual(before.members[2])
  expect(after.members[3]).toEqual(before.members[3])
  expect(after.members.map(m => m.share)).toEqual(["₹134.66","₹134.67","₹134.67","₹0.00"])
  expect(after.members[0].balance).toBe("Owed ₹69.34")
  expect(after.members[1].balance).toBe("Owed ₹65.33")
  expect(after.settlements).toEqual([{ from: "Riley", to: "Alex", amount: "₹69.34" },{ from: "Riley", to: "Sam", amount: "₹65.33" }])
  expect(after.settlementHistory).toHaveLength(1)
  expect(after.settlementHistory[0]).toMatchObject({ from: "Sam", to: "Alex", amount: "₹200.00" })
  expect(after.total).toBe("₹404.00")
  expect(after.members[1].calculation).toBe("Expenses paid ₹0.00\n- Own net share ₹134.67\n+ Payments sent ₹200.00")
  expect(after.paymentChecks).toEqual([{ name: "Riley", calculation: "₹69.34 + ₹65.33 = ₹134.67 total to pay" }])
})
