import { format } from "date-fns"
import type { Category, GroupMember, Transaction } from "@/lib/db"
import { computeShares } from "@/lib/settlement"

export const CHART_COLORS = ["#8b5cf6", "#0ea5e9", "#f59e0b", "#ec4899", "#14b8a6", "#f97316", "#6366f1", "#84cc16", "#d946ef", "#06b6d4"]
export function chartColor(id: string): string {
  let hash = 2166136261
  for (const char of id) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619) >>> 0 }
  return CHART_COLORS[hash % CHART_COLORS.length]
}
export function localMonth(date: string) {
  const parsed = new Date(date)
  return Number.isNaN(parsed.getTime()) ? "Unknown date" : format(parsed, "yyyy-MM")
}
export function splitAnalytics(transactions: Transaction[], members: GroupMember[], categories: Category[], since?: string) {
  const cutoff = since ? new Date(since).getTime() : -Infinity
  const inPeriod = transactions.filter(t => !since || new Date(t.transactionDateTime).getTime() >= cutoff)
  const expenses = inPeriod.filter(t => t.type === "expense")
  const byCategory = new Map<string, number>()
  const byMonth = new Map<string, number>()
  const paid = new Map<string, number>()
  const shares = new Map<string, number>()
  for (const tx of expenses) {
    const category = tx.categoryId || "uncategorized"
    byCategory.set(category, (byCategory.get(category) ?? 0) + tx.amountPaise)
    const month = localMonth(tx.transactionDateTime)
    byMonth.set(month, (byMonth.get(month) ?? 0) + tx.amountPaise)
    paid.set(tx.paidByMemberId, (paid.get(tx.paidByMemberId) ?? 0) + tx.amountPaise)
    if (!tx.needsSplitReview) for (const [id, value] of Object.entries(computeShares(tx, members))) shares.set(id, (shares.get(id) ?? 0) + value)
  }
  const memberName = (id: string) => { const m = members.find(m => m.id === id); return m ? `${m.displayName}${m.isActive ? "" : " (former)"}` : "Unknown member" }
  return {
    expenses,
    total: expenses.reduce((sum, t) => sum + t.amountPaise, 0),
    refunds: inPeriod.filter(t => t.type === "refund").reduce((sum, t) => sum + t.amountPaise, 0),
    needsReview: expenses.some(t => t.needsSplitReview),
    categories: [...byCategory].map(([id, value]) => ({ id, name: categories.find(c => c.id === id)?.name ?? "Uncategorized", value })).sort((a,b) => b.value - a.value),
    months: [...byMonth].sort(([a],[b]) => a.localeCompare(b)).map(([id,value]) => ({ id, name: id === "Unknown date" ? id : format(new Date(`${id}-01T12:00:00`), "MMM yyyy"), value })),
    paid: [...paid].map(([id,value]) => ({ id, name: memberName(id), value })).sort((a,b) => b.value - a.value),
    shares: [...shares].filter(([,value]) => value > 0).map(([id,value]) => ({ id, name: memberName(id), value })).sort((a,b) => b.value - a.value),
  }
}
