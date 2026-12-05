import { expect, it } from "vitest"
import type { Transaction, GroupMember, Category } from "@/lib/db"
import { chartColor, splitAnalytics } from "@/lib/analytics"
const members: GroupMember[] = ["a", "b"].map(id => ({ id, groupId: "g", displayName: id, isActive: id === "a", createdAt: "", updatedAt: "" }))
const categories: Category[] = [{ id: "food", name: "Food", scope: "global", isArchived: false, createdAt: "", updatedAt: "" }]
const expense: Transaction = { id: "t", groupId: "g", type: "expense", title: "Dinner", amountPaise: 101, paidByMemberId: "a", categoryId: "food", allocatedShares: { a: 51, b: 50 }, transactionDateTime: "2026-12-02T12:00:00Z", createdAt: "", updatedAt: "" }
it("keeps expense, refund, transfer and former-member metrics distinct", () => {
  const data = splitAnalytics([expense, { ...expense, id: "r", type: "refund", amountPaise: 20 }, { ...expense, id: "p", type: "settlement_payment", amountPaise: 50 }], members, categories)
  expect(data.total).toBe(101)
  expect(data.refunds).toBe(20)
  expect(data.categories).toEqual([{ id: "food", name: "Food", value: 101 }])
  expect(data.shares.find(m => m.id === "b")).toMatchObject({ name: "b (former)", value: 50 })
  expect(data.paid[0].value).toBe(101)
})
it("filters all series to the same date period and retains uncategorized spending", () => {
  const data = splitAnalytics([expense, { ...expense, id: "old", transactionDateTime: "2020-01-01T12:00:00Z" }, { ...expense, id: "other", categoryId: undefined }], members, categories, "2026-12-01T00:00:00Z")
  expect(data.total).toBe(202)
  expect(data.expenses).toHaveLength(2)
  expect(data.categories.find(c => c.id === "uncategorized")?.value).toBe(101)
  expect(data.months).toHaveLength(1)
})
it("does not present uncertain member shares as verified allocations", () => {
  const data = splitAnalytics([{ ...expense, needsSplitReview: true }], members, categories)
  expect(data.needsReview).toBe(true)
  expect(data.shares).toEqual([])
})
it("assigns repeatable colors by identity instead of display order", () => {
  const original = ["food", "travel", "hotel"].map(id => [id, chartColor(id)])
  const reverse = Object.fromEntries(["hotel", "food", "travel"].map(id => [id, chartColor(id)]))
  for (const [id,color] of original) expect(reverse[id]).toBe(color)
  expect(new Set(original.map(([, color]) => color)).size).toBeGreaterThan(1)
})
