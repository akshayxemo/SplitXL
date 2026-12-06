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
  expect(report.records[2].details).toContainEqual({ label: "Refund of", value: "Hotel (expense)" })
  expect(report.records.every(r => r.details.some(d => d.label === "Record ID") && r.details.some(d => d.label === "Recorded") && r.details.some(d => d.label === "Last updated"))).toBe(true)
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
